import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { loadCv } from '../src/vision/cv.js'
import { SpeedLog } from '../src/services/video.js'
import { FakeEyes, scene, start, video, type Running } from './helpers.js'

beforeAll(loadCv, 60_000)
let s: Running
afterEach(async () => { await s?.stop() })

const tmp = mkdtempSync(path.join(os.tmpdir(), 'sightline-media-'))
const clip = video(path.join(tmp, 'a.mp4'))
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Body = any
const call = async (method: string, p: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; body: Body; headers: Headers }> => {
  const form = body instanceof FormData
  const r = await fetch(`${s.url}/api${p}`, { method, headers: { ...(body && !form ? { 'content-type': 'application/json' } : {}), ...headers }, ...(body ? { body: form ? body : JSON.stringify(body) } : {}) })
  const t = await r.text()
  return { status: r.status, headers: r.headers, body: r.headers.get('content-type')?.includes('json') ? JSON.parse(t) : t }
}
const send = (file: string, name = path.basename(file), log?: string): ReturnType<typeof call> => {
  const f = new FormData()
  f.append('file', new Blob([readFileSync(file)]), name)
  if (log !== undefined) f.append('speed_log', new Blob([log]), 's.csv')
  return call('POST', '/videos', f)
}
const settle = async (id: string): Promise<Body> => {
  for (let i = 0; i < 400; i++) {
    const a = (await call('GET', `/analyses/${id}`)).body
    if (!['queued', 'running', 'paused'].includes(a.status)) return a
    await new Promise((ok) => setTimeout(ok, 50))
  }
  throw new Error('the analysis did not finish')
}
const analyse = async (body: object, log?: string): Promise<Body> => {
  const v = await send(clip, undefined, log)
  expect(v.status).toBe(201)
  const r = await call('POST', '/analyses', { video_id: v.body.id, rate_hz: 5, ...body })
  expect(r.status, JSON.stringify(r.body)).toBe(202)
  return settle(r.body.id)
}

describe('analysis', () => {
  it('runs a video end to end with a hypothetical speed', async () => {
    s = await start(new FakeEyes())
    const a = await analyse({ speed_source: 'simulated', simulated_speed_kmh: 70 })
    expect(a).toMatchObject({ status: 'done', progress: 1, summary: { frames: 15, valid_frames: 15 } })
    const fr = (await call('GET', `/analyses/${a.id}/frames`)).body
    expect(fr.map((f: Body) => f.seq)).toEqual([...Array(15).keys()])
    expect(fr[0].speed).toEqual({ value: 70, unit: 'km/h', lower: null, upper: null, provenance: 'simulated', note: '' })
    expect(fr[3].time_s).toBeCloseTo(0.6, 2)
    expect(fr[0].clear_distance.value).toBeGreaterThan(50)
    expect(fr[0].clear_distance.lower).toBeLessThan(fr[0].clear_distance.value)
    expect((await call('GET', `/analyses/${a.id}/frames?after=12`)).body[0].seq).toBe(13)
    expect((await call('GET', `/analyses/${a.id}/frames/0/image`)).headers.get('content-type')).toBe('image/jpeg')
    expect((await call('GET', `/analyses/${a.id}/frames/99/image`)).status).toBe(404)
  })

  it('keeps gaps in a measured speed log', async () => {
    s = await start(new FakeEyes())
    const a = await analyse({ rate_hz: 2, speed_source: 'log' }, 'time_s,speed_kmh\n0,50\n1,52\n')
    const fr = (await call('GET', `/analyses/${a.id}/frames`)).body
    expect(fr[0].speed.provenance).toBe('measured')
    expect(fr[1].speed.value).toBeCloseTo(51, 1)
    expect(fr.at(-1)).toMatchObject({ speed: { value: null, provenance: 'unavailable' }, risk: 'insufficient' })
  })

  it('writes unknown values as empty cells and produces all report formats', async () => {
    s = await start(new FakeEyes(0)) // no road: everything is unknown
    const a = await analyse({})
    const csv = (await call('GET', `/analyses/${a.id}/report.csv`)).body.split('\n')
    const cell = (k: string): string => csv[1].split(',')[csv[0].split(',').indexOf(k)]
    expect(cell('clear_distance_m')).toBe('')
    expect(cell('speed_kmh')).toBe('')
    expect(cell('recommended_kmh')).toBe('')
    expect(cell('state')).toBe('INSUFFICIENT_DATA')
    const html = (await call('GET', `/analyses/${a.id}/report.html`)).body
    expect(html).toContain('research prototype')
    expect(html).toContain('72 % of frames')
    const pdf = await fetch(`${s.url}/api/analyses/${a.id}/report.pdf`)
    expect(pdf.headers.get('content-type')).toBe('application/pdf')
    expect(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString()).toBe('%PDF-')
    expect((await call('GET', `/analyses/${a.id}/report.json`)).body.frames).toHaveLength(15)
    expect((await call('GET', `/analyses/${a.id}/report.exe`)).status).toBe(404)
  })

  it('pauses, resumes, cancels and deletes', async () => {
    const eyes = new FakeEyes()
    eyes.delay = 60
    s = await start(eyes)
    const v = (await send(clip)).body
    const first = (await call('POST', '/analyses', { video_id: v.id, rate_hz: 10 })).body.id
    const second = (await call('POST', '/analyses', { video_id: v.id })).body.id
    expect((await call('DELETE', `/analyses/${first}`)).status).toBe(409)
    await new Promise((ok) => setTimeout(ok, 600))
    expect((await call('POST', `/analyses/${first}/resume`)).status).toBe(409)
    expect((await call('POST', `/analyses/${first}/pause`)).body.status).toBe('paused')
    await new Promise((ok) => setTimeout(ok, 700)) // the rest is written while paused
    const n = (await call('GET', `/analyses/${first}/frames`)).body.length
    await new Promise((ok) => setTimeout(ok, 300))
    expect((await call('GET', `/analyses/${first}/frames`)).body.length).toBe(n)
    expect((await call('POST', `/analyses/${first}/resume`)).body.status).toBe('running')
    expect((await call('POST', `/analyses/${second}/cancel`)).status).toBe(200) // still waiting
    expect((await call('POST', `/analyses/${first}/cancel`)).status).toBe(200)
    expect((await settle(first)).status).toBe('cancelled')
    expect((await settle(second)).status).toBe('cancelled')
    expect((await call('POST', `/analyses/${first}/cancel`)).status).toBe(409)
    expect((await call('DELETE', `/analyses/${first}`)).status).toBe(204)
    expect((await call('GET', `/analyses/${first}`)).status).toBe(404)
    expect(readdirSync(path.join(s.dir, 'analyses'))).not.toContain(first)
  })

  it('reports a missing model and keeps the queue working', async () => {
    const eyes = new FakeEyes()
    eyes.broken = true
    s = await start(eyes)
    expect(await analyse({})).toMatchObject({ status: 'failed', error: expect.stringContaining('model is unavailable') })
    eyes.broken = false
    expect((await analyse({})).status).toBe('done')
  })

  it('marks unfinished work as failed after a restart', async () => {
    const eyes = new FakeEyes()
    eyes.delay = 100
    const dir = mkdtempSync(path.join(os.tmpdir(), 'sightline-'))
    s = await start(eyes, {}, dir)
    const id = (await call('POST', '/analyses', { video_id: (await send(clip)).body.id, rate_hz: 10 })).body.id
    await new Promise((ok) => setTimeout(ok, 500))
    await s.app.close()
    s = await start(new FakeEyes(), {}, dir, s.db)
    expect((await call('GET', `/analyses/${id}`)).body).toMatchObject({ status: 'failed', error: 'The server stopped during processing.' })
  })
})

describe('validation', () => {
  it('refuses files that are not usable videos', async () => {
    s = await start(new FakeEyes())
    const f = (name: string, d: Buffer | string): string => { const p = path.join(tmp, name); writeFileSync(p, d); return p }
    expect((await send(f('x.txt', 'hello'))).status).toBe(415)
    expect((await send(f('x.mp4', ''))).body.detail).toContain('empty')
    expect((await send(f('y.mp4', 'not a video at all, really'))).status).toBe(422)
    expect((await send(f('z.mp4', Buffer.concat([readFileSync(clip).subarray(0, 64), Buffer.alloc(500)])))).body.detail).toContain('could not be decoded')
    expect((await send(video(path.join(tmp, 'small.mp4'), 1, '160x120'))).body.detail).toContain('200 px')
    expect((await send(f('big.mp4', Buffer.alloc(9e6)))).status).toBe(413)
    expect((await send(clip, 'a.mp4', 'a,b\n1,2'))).toMatchObject({ status: 422 })
    expect(readdirSync(path.join(s.dir, 'videos'))).toEqual([]) // nothing is left behind
  })
  it('never uses the name of the upload as a path', async () => {
    s = await start(new FakeEyes())
    const v = (await send(clip, '..\\..\\<b>evil.mp4')).body
    expect(v.name).not.toMatch(/[<>\\/]/)
    expect(readdirSync(path.join(s.dir, 'videos'))).toEqual([`${v.id}.mp4`])
  })
  it('explains invalid requests', async () => {
    s = await start(new FakeEyes())
    const v = (await send(clip)).body.id
    expect((await call('POST', '/analyses', { video_id: v, speed_source: 'simulated' })).body.detail).toContain('Enter a speed')
    expect((await call('POST', '/analyses', { video_id: v, start_s: 2, end_s: 1 })).status).toBe(422)
    expect((await call('POST', '/analyses', { video_id: v, start_s: 99 })).status).toBe(422)
    expect((await call('POST', '/analyses', { video_id: v, speed_source: 'log' })).body.detail).toContain('no speed log')
    expect((await call('POST', '/analyses', { video_id: 'f'.repeat(32) })).status).toBe(404)
    expect((await call('GET', '/analyses/..%2f..')).status).toBe(404)
    expect((await call('POST', '/safe-speed', { clear_distance_m: 0 })).body.detail).toMatch(/^clear distance m: /)
    expect((await fetch(`${s.url}/api/risk`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{bad' })).status).toBe(422)
    expect((await call('GET', '/nothing')).status).toBe(404)
  })
  it('reads speed logs strictly', () => {
    const l = new SpeedLog('﻿time_s,speed_kmh\r\n0,10\r\n2,20\r\n10,30\r\n')
    expect([l.at(0), l.at(1), l.at(2), l.at(5), l.at(11)]).toEqual([10, 15, 20, null, null])
    expect(() => new SpeedLog('time_s,speed_kmh\n0,-5')).toThrow('outside')
    expect(() => new SpeedLog('time_s,speed_kmh\n0,')).toThrow('numeric')
    expect(() => new SpeedLog('time_s,speed_kmh')).toThrow('no rows')
  })
})

describe('settings, calculator and single frames', () => {
  it('saves settings and refuses impossible ones', async () => {
    s = await start(new FakeEyes())
    const { settings, schema, calibration } = (await call('GET', '/settings')).body
    expect(schema.camera_height_m).toMatchObject({ minimum: 0.5, maximum: 4 })
    expect(calibration.check).toMatchObject({ held: 0.719, target: 0.9 })
    expect((await call('PUT', '/settings', { ...settings, camera_height_m: 1.6 })).body.settings.camera_height_m).toBe(1.6)
    expect((await call('PUT', '/settings', { ...settings, camera_height_m: 99 })).status).toBe(422)
    expect((await call('PUT', '/settings', { ...settings, friction: 'custom' })).body.detail).toContain('custom friction')
    expect((await call('GET', '/settings')).body.settings.camera_height_m).toBe(1.6)
  })
  it('calculates from typed values', async () => {
    s = await start(new FakeEyes())
    const r = (await call('POST', '/safe-speed', { clear_distance_m: 60, speed_kmh: 50 })).body
    expect(r.recommended_kmh).toBeLessThan(r.point_kmh)
    expect(r.reaction_distance_m + r.braking_distance_m).toBeCloseTo(r.stopping_distance_m, 6)
    expect((await call('POST', '/safe-speed', { clear_distance_m: 60 })).body.stopping_distance_m).toBeNull()
    expect((await call('POST', '/risk', { clear_distance_m: 60, speed_kmh: 120 })).body.risk).toBe('critical')
    expect((await call('POST', '/risk', { clear_distance_m: 60 })).body.risk).toBe('insufficient')
  })
  it('analyses one picture', async () => {
    s = await start(new FakeEyes())
    const f = new FormData()
    f.append('file', new Blob([new Uint8Array(await scene())]), 'a.jpg')
    f.append('speed_kmh', '40')
    const r = await call('POST', '/frame', f)
    expect(r.body).toMatchObject({ valid: true, speed: { value: 40, provenance: 'simulated' } })
    const bad = new FormData()
    bad.append('file', new Blob(['nope']), 'a.jpg')
    expect((await call('POST', '/frame', bad)).status).toBe(422)
    expect((await call('POST', '/frame')).status).toBe(422)
  })
  it('lists and copies samples', async () => {
    s = await start(new FakeEyes())
    expect((await call('GET', '/samples')).body).toEqual([])
    mkdirSync(path.join(s.dir, 'samples'))
    writeFileSync(path.join(s.dir, 'samples', 'a.mp4'), readFileSync(clip))
    writeFileSync(path.join(s.dir, 'samples', 'samples.json'), JSON.stringify([{ key: 'a', file: 'a.mp4', title: 'A', settings: { hfov_deg: 60 } }, { key: 'gone', file: 'b.mp4', title: 'B' }]))
    expect((await call('GET', '/samples')).body).toHaveLength(1)
    expect((await call('POST', '/samples/a')).body).toMatchObject({ source: 'sample', suggested: { hfov_deg: 60 } })
    expect((await call('POST', '/samples/gone')).status).toBe(404)
  })
  it('reports measured system state', async () => {
    s = await start(new FakeEyes())
    const r = (await call('GET', '/system')).body
    expect(r).toMatchObject({ backend: 'ready', device: 'CPU', live: null })
    expect(r.memory_mb.server).toBeGreaterThan(20)
  })
})

describe('access', () => {
  it('needs the key when one is set', async () => {
    s = await start(new FakeEyes(), { SIGHTLINE_ACCESS_KEY: 'river-stone-42' })
    expect((await call('GET', '/health')).status).toBe(200)
    expect((await call('GET', '/settings')).status).toBe(401)
    expect((await call('POST', '/session', { key: 'wrong' })).status).toBe(401)
    const r = await call('POST', '/session', { key: 'river-stone-42' })
    const set = r.headers.get('set-cookie')!
    expect(set).toMatch(/HttpOnly/)
    expect(set).toMatch(/SameSite=Strict/)
    const cookie = set.split(';')[0]!
    expect((await call('GET', '/settings', undefined, { cookie })).status).toBe(200)
    expect((await call('GET', '/settings', undefined, { cookie: `${cookie.slice(0, -2)}00` })).status).toBe(401)
  })
  it('refuses other sites', async () => {
    s = await start(new FakeEyes())
    expect((await call('POST', '/sensor/speed', { speed_kmh: 40 }, { origin: 'https://evil.example' })).status).toBe(403)
    expect((await call('POST', '/sensor/speed', { speed_kmh: 40 }, { origin: 'http://localhost:5173' })).status).toBe(204)
    expect((await call('GET', '/health')).headers.get('content-security-policy')).toContain("frame-ancestors 'none'")
  })
})
