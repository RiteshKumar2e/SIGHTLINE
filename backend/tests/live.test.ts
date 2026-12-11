import { mkdirSync, writeFileSync } from 'node:fs'
import { io, type Socket } from 'socket.io-client'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { EventEngine } from '../src/services/events.js'
import type { LiveResult } from '../src/services/live-session.js'
import { quantity, type FrameResult } from '../src/services/types.js'
import { loadCv } from '../src/vision/cv.js'
import { FakeEyes, scene, start, TestDatabase, video, type Running } from './helpers.js'

let jpeg: Buffer
beforeAll(async () => { await loadCv(); jpeg = await scene() }, 60_000)
let s: Running, sockets: Socket[] = []
afterEach(async () => { sockets.forEach((c) => c.close()); sockets = []; await s?.stop() })

const wait = (ms: number): Promise<void> => new Promise((ok) => setTimeout(ok, ms))
const connect = async (opts: object = {}): Promise<Socket> => {
  const c = io(s.url, { transports: ['websocket'], reconnection: false, ...opts })
  sockets.push(c)
  await new Promise<void>((ok, fail) => { c.on('connect', ok); c.on('connect_error', fail) })
  return c
}
const results = (c: Socket): LiveResult[] => { const out: LiveResult[] = []; c.on('live:result', (r: LiveResult) => out.push(r)); return out }
const begin = (c: Socket, o: object = {}): Promise<{ ok: boolean; code?: string; message?: string }> => c.emitWithAck('live:start', { client: 'a', source: 'device', max_hz: 30, ...o })
let n = 0
/** The server acknowledges with no arguments. */
const push = (c: Socket, data: Buffer = jpeg): Promise<void> => new Promise((ok) => c.emit('live:frame', { seq: n++, captured_at: new Date().toISOString() }, data, () => ok()))

describe('live monitoring', () => {
  it('analyses camera frames and acknowledges each', async () => {
    s = await start(new FakeEyes())
    const c = await connect(), got = results(c)
    expect((await begin(c)).ok).toBe(true)
    for (let i = 0; i < 3; i++) await push(c)
    await wait(50)
    expect(got).toHaveLength(3)
    expect(got[0]).toMatchObject({ frame: { valid: true, speed: { value: null, provenance: 'unavailable' }, risk: 'insufficient' } })
    expect(got[0]!.safe_range!.low).toBeLessThan(got[0]!.safe_range!.high)
    expect(got[2]!.metrics).toMatchObject({ received: 3, analysed: 3, skipped: 0 })
    expect(got[2]!.history).toBe('saving')
    const { saved } = (await c.emitWithAck('live:stop')).data // a summary, without pictures
    const a = await (await fetch(`${s.url}/api/analyses/${saved}`)).json()
    expect(a).toMatchObject({ status: 'done', video_id: null, summary: { frames: 3, worst_seq: null }, request: { live: true, pictures: false } })
    expect(await (await fetch(`${s.url}/api/analyses/${saved}/frames`)).json()).toHaveLength(1)
    expect((await fetch(`${s.url}/api/analyses/${saved}/frames/0/image`)).status).toBe(404)
    expect((await fetch(`${s.url}/api/analyses/${saved}/report.pdf`)).status).toBe(200)
  })

  it('keeps nothing when history is switched off', async () => {
    s = await start(new FakeEyes())
    const c = await connect(), got = results(c)
    await begin(c, { history: false })
    await push(c)
    await wait(50)
    expect(got[0]!.history).toBe('off')
    expect((await c.emitWithAck('live:stop')).data.saved).toBeNull()
    expect(await (await fetch(`${s.url}/api/analyses`)).json()).toEqual([])
  })

  it('goes on without the database and says so', async () => {
    const db = new TestDatabase()
    db.down = new Error('fetch failed')
    s = await start(new FakeEyes(), {}, undefined, db)
    const c = await connect(), got = results(c)
    expect((await begin(c, { record: true })).ok).toBe(true)
    await push(c)
    await wait(50)
    expect(got[0]).toMatchObject({ history: 'off', frame: { valid: true } })
  })

  it('uses a satellite speed only when the position is good enough, and the higher of two sources', async () => {
    s = await start(new FakeEyes())
    const c = await connect(), got = results(c)
    await begin(c, { speed_mode: 'sensor' })
    c.emit('live:sensor', { kmh: 42, accuracy_m: 180 })
    await push(c)
    c.emit('live:sensor', { kmh: 42, accuracy_m: 8 })
    await fetch(`${s.url}/api/sensor/speed`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"speed_kmh": 60}' })
    await push(c)
    await wait(50)
    expect(got[0]!.frame.speed).toMatchObject({ value: null, note: expect.stringContaining('180 m') })
    expect(got[1]!.frame.speed).toMatchObject({ value: 60, note: expect.stringContaining('disagree') })
  })

  it('keeps only the newest frame when the sender is faster', async () => {
    const eyes = new FakeEyes()
    eyes.delay = 150
    s = await start(eyes)
    const c = await connect(), got = results(c)
    await begin(c)
    const first = n
    await Promise.all(Array.from({ length: 12 }, () => push(c)))
    await wait(50)
    expect(got.length).toBeLessThanOrEqual(3)
    expect(got.at(-1)!.seq).toBe(first + 11)
    expect(got.at(-1)!.metrics.skipped).toBe(12 - got.length)
  })

  it('never mixes speed modes and lets a sensor reading expire', { timeout: 15_000 }, async () => {
    s = await start(new FakeEyes())
    const c = await connect(), got = results(c)
    await begin(c, { speed_mode: 'manual', speed_kmh: 90 })
    await push(c)
    await c.emitWithAck('live:speed', { mode: 'sensor', speed_kmh: 90 })
    await push(c)
    c.emit('live:sensor', { kmh: 42, accuracy_m: 8 })
    await push(c)
    await wait(3200)
    await push(c)
    await wait(50)
    expect(got.map((r) => [r.frame.speed.value, r.frame.speed.provenance])).toEqual([[90, 'simulated'], [null, 'unavailable'], [42, 'measured'], [null, 'unavailable']])
    expect((await c.emitWithAck('live:speed', { mode: 'manual', speed_kmh: 999 })).ok).toBe(false)
  })

  it('pauses without analysing and closes open events', async () => {
    const eyes = new FakeEyes(0)
    s = await start(eyes)
    const c = await connect(), got = results(c)
    const events: { title: string; active: boolean }[] = []
    c.on('live:events', (e: typeof events) => events.push(...e))
    await begin(c)
    await push(c); await push(c)
    await c.emitWithAck('live:pause')
    const before = got.length
    await push(c)
    await wait(50)
    expect(got).toHaveLength(before)
    expect(events.at(-1)).toMatchObject({ title: 'Not enough evidence for speed advice', active: false })
    expect(got[0]!.safe_range).toBeNull()
    await c.emitWithAck('live:resume')
    await push(c)
    await wait(50)
    expect(got).toHaveLength(before + 1)
  })

  it('records only when asked', async () => {
    s = await start(new FakeEyes())
    const c = await connect()
    await begin(c, { record: true })
    for (let i = 0; i < 4; i++) await push(c)
    const { data } = await c.emitWithAck('live:stop')
    const a = await (await fetch(`${s.url}/api/analyses/${data.saved}`)).json()
    expect(a).toMatchObject({ status: 'done', summary: { frames: 4 }, request: { live: true } })
    expect((await fetch(`${s.url}/api/analyses/${data.saved}/frames/3/image`)).status).toBe(200)
    expect((await (await fetch(`${s.url}/api/analyses`)).json())).toHaveLength(1)
  })

  it('allows one session, and the same page may take over', async () => {
    s = await start(new FakeEyes())
    const a = await connect(), b = await connect(), again = await connect()
    let taken = ''
    a.on('live:stopped', (x: { reason: string }) => { taken = x.reason })
    await begin(a)
    expect(await begin(b, { client: 'b' })).toMatchObject({ ok: false, code: '409' })
    expect((await begin(again)).ok).toBe(true) // the first socket may be dead without knowing it
    await wait(50)
    expect(taken).toBe('taken')
    again.close()
    await wait(100)
    expect((await begin(b, { client: 'b' })).ok).toBe(true)
  })

  it('survives bad input and a missing model', { timeout: 15_000 }, async () => {
    const eyes = new FakeEyes()
    s = await start(eyes)
    const c = await connect(), got = results(c), problems: { code: string }[] = []
    c.on('live:problem', (p: { code: string }) => problems.push(p))
    expect((await begin(c, { source: 'nonsense' })).ok).toBe(false)
    await push(c) // no session yet: acknowledged and ignored
    await begin(c)
    await push(c, Buffer.from('not a picture'))
    eyes.broken = true
    await push(c)
    eyes.broken = false
    await push(c)
    await wait(50)
    expect(problems.map((p) => p.code)).toEqual(['frame', 'model'])
    expect(got).toHaveLength(1)
  })

  it('plays an installed recording as a labelled test', { timeout: 20_000 }, async () => {
    s = await start(new FakeEyes())
    mkdirSync(`${s.dir}/samples`)
    video(`${s.dir}/samples/a.mp4`, 2)
    writeFileSync(`${s.dir}/samples/samples.json`, JSON.stringify([{ key: 'a', file: 'a.mp4', title: 'A road', settings: {} }]))
    const c = await connect(), pictures: unknown[] = []
    c.on('live:result', (_r: LiveResult, p: unknown) => pictures.push(p))
    const ended = new Promise<string>((ok) => c.on('live:source', (x: { state: string }) => { if (x.state !== 'connected') ok(x.state) }))
    expect((await begin(c, { source: 'recording', sample: 'zzz' })).code).toBe('404')
    expect((await begin(c, { source: 'recording', sample: 'a' })).ok).toBe(true)
    expect(await ended).toBe('ended')
    expect(pictures.length).toBeGreaterThan(5)
    expect(Buffer.from(pictures[0] as ArrayBuffer).subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]))
  })

  it('needs a session and a known origin', async () => {
    s = await start(new FakeEyes(), { SIGHTLINE_ACCESS_KEY: 'river-stone-42' })
    await expect(connect()).rejects.toThrow('signed-out')
    await expect(connect({ extraHeaders: { origin: 'https://evil.example' } })).rejects.toThrow()
  })
})

describe('events', () => {
  const result = (p: Partial<FrameResult> = {}): FrameResult => ({
    valid: true, reasons: [], objects: [], cues: {}, haze: false, light: 'day', risk: 'low', risk_text: 'text', speed: quantity(30, 'km/h', 'simulated'),
    fog_range: quantity(null, 'm', 'estimated'), clear_distance: quantity(40, 'm', 'estimated'), confidence: quantity(0.9, 'share', 'estimated'),
    curve_speed: quantity(35, 'km/h', 'derived'), sight_speed: quantity(45, 'km/h', 'derived'), curve_radius: quantity(900, 'm', 'estimated'), recommended_speed: quantity(32, 'km/h', 'derived'), ...p,
  }) as FrameResult
  const person = { label: 'person', score: 0.8, box: [0, 0, 1, 1], in_path: true, near_path: true, distance_m: 12, track: { id: 4, state: 'tracked' as const, age_s: 1, hits: 5 } }

  it('opens once, updates silently, closes, and respects the cooldown', () => {
    const e = new EventEngine()
    expect(e.update(result({ objects: [person] }), 0)).toEqual([])
    expect(e.update(result({ objects: [person] }), 0.2)).toMatchObject([{ title: 'Person in the vehicle path', severity: 'warning', active: true, state: 'confirmed', confidence: 0.8, evidence: { tracks: [4], distance_m: 12 } }])
    expect(e.update(result({ objects: [person] }), 0.4)).toMatchObject([{ id: 1, state: 'active' }])
    expect(e.update(result({ objects: [person] }), 0.6)).toEqual([])
    expect(e.update(result(), 1)).toEqual([])
    expect(e.update(result(), 2.7)).toMatchObject([{ active: false, state: 'resolved', frames: 3 }])
    e.update(result({ objects: [person] }), 3)
    expect(e.update(result({ objects: [person] }), 3.2)).toEqual([])
    expect(e.update(result({ objects: [person] }), 13)).toHaveLength(1)
  })
  it('raises a critical event from one frame', () => {
    expect(new EventEngine().update(result({ risk: 'critical' }), 0)).toMatchObject([{ key: 'sight', severity: 'critical' }])
  })
  it('does not call a straight road a bend because of the margin', () => {
    const e = new EventEngine()
    e.update(result(), 0)
    expect(e.update(result(), 0.2)).toEqual([])
    const bend = { curve_radius: quantity(60, 'm', 'estimated'), curve_speed: quantity(28, 'km/h', 'derived') }
    e.update(result(bend), 1)
    expect(e.update(result(bend), 1.2)).toMatchObject([{ key: 'curvature', title: 'Sharp bend' }])
  })
})
