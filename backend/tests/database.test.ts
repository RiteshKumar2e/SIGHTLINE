import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { configProblem, openTurso, SetupError } from '../src/database/client.js'
import { readEnv } from '../src/config/env.js'
import { DEFAULT_SETTINGS } from '../src/config/settings.js'
import { MIGRATIONS, migrate } from '../src/database/migrations.js'
import { DatabaseError, HistoryWriter, now, Store, type AnalysisRow } from '../src/database/store.js'
import { limit } from '../src/middleware/limits.js'
import { Tracker, mergeDuplicates } from '../src/services/tracker.js'
import { resolveFriction } from '../src/services/safety/friction.js'
import { TemporalGuard } from '../src/services/safety/temporal.js'
import type { SafetyInputs, SafetyResult } from '../src/services/safety/engine.js'
import { Samples } from '../src/utils/stats.js'
import { loadCv } from '../src/vision/cv.js'
import { FakeEyes, start, TestDatabase, type Running } from './helpers.js'

let db: TestDatabase, store: Store
beforeEach(() => { db = new TestDatabase(); store = new Store(async () => db, 'here') })
afterEach(() => store.close())

const session = (id: string, p: Partial<AnalysisRow> = {}): AnalysisRow => ({
  id, video_id: null, name: 'a', status: 'done', progress: 1, error: null, summary: null, models: [], created: now(), finished: now(),
  info: { width: 1, height: 1, fps: 1, frames: 1, duration_s: 1 },
  request: { video_id: '', rate_hz: 1, start_s: 0, end_s: null, speed_source: 'none', simulated_speed_kmh: null, settings: DEFAULT_SETTINGS }, ...p,
})

describe('configuration', () => {
  it('accepts only a remote address with a token', async () => {
    expect(configProblem('libsql://a.turso.io', 't')).toBeNull()
    for (const url of ['file:local.db', ':memory:', 'local.db', 'http://a']) expect(configProblem(url, 't')).toContain('must start with libsql://')
    expect(configProblem('', '')).toContain('not configured')
    expect(configProblem('libsql://a.turso.io', '')).toContain('TURSO_AUTH_TOKEN')
    await expect(openTurso(readEnv({}))).rejects.toThrow(SetupError)
  })
  it('keeps the server running when nothing is configured', async () => {
    const s = new Store(() => openTurso(readEnv({})), 'here')
    await s.connect()
    expect(s.status()).toMatchObject({ state: 'not configured', message: expect.stringContaining('TURSO_DATABASE_URL') })
    await expect(s.analyses(5)).rejects.toThrow(DatabaseError)
    s.close()
  })
})

describe('migrations', () => {
  it('run once, and again without effect', async () => {
    expect(await migrate(db)).toBe(MIGRATIONS.length)
    expect(await migrate(db)).toBe(MIGRATIONS.length)
    expect((await db.execute({ sql: 'SELECT * FROM schema_migrations' })).rows).toHaveLength(MIGRATIONS.length)
  })
  it('leave nothing behind when a step fails', async () => {
    await migrate(db)
    const bad = [...MIGRATIONS, { version: 99, name: 'bad', sql: ['CREATE TABLE half (a TEXT)', 'nonsense'] }]
    await expect(migrate(db, bad)).rejects.toThrow()
    await expect(db.execute({ sql: 'SELECT * FROM half' })).rejects.toThrow()
    expect(await migrate(db)).toBe(MIGRATIONS.length)
  })
  it('refuse a database from a newer server', async () => {
    await migrate(db, [...MIGRATIONS, { version: 99, name: 'later', sql: [] }])
    await store.connect()
    expect(store.status()).toMatchObject({ state: 'unavailable', message: expect.stringContaining('Update the server') })
  })
})

describe('store', () => {
  it('keeps, lists, changes and deletes a session', async () => {
    await store.connect()
    await store.write([store.addAnalysis(session('a')), store.addAnalysis(session('b', { name: "x'); DROP TABLE sessions;--" }))])
    expect((await store.analysis('b'))!.name).toBe("x'); DROP TABLE sessions;--")
    await store.write([store.updateAnalysis({ ...(await store.analysis('a'))!, status: 'failed', error: 'x' })])
    expect(await store.analysis('a')).toMatchObject({ status: 'failed', error: 'x', request: { settings: { alpha: 0.1 } } })
    expect(await store.analyses(1)).toHaveLength(1)
    await store.removeAnalysis('a')
    expect(await store.analysis('a')).toBeNull()
  })
  it('writes all or nothing, and the database checks values', async () => {
    await store.connect()
    await expect(store.write([store.addAnalysis(session('a')), store.addAnalysis(session('b', { progress: 7 }))])).rejects.toThrow('did not accept')
    expect(await store.analysis('a')).toBeNull()
    expect(store.connected).toBe(true) // a refused statement is not an outage
  })
  it('closes only its own unfinished sessions at the start', async () => {
    await store.connect()
    const other = new Store(async () => db, 'elsewhere')
    await store.write([store.addAnalysis(session('mine', { status: 'running', progress: 0.5 })), other.addAnalysis(session('theirs', { status: 'running', progress: 0.5 }))])
    const next = new Store(async () => db, 'here')
    await next.connect()
    expect((await next.analysis('mine'))!.status).toBe('failed')
    expect((await next.analysis('theirs'))!.status).toBe('running')
  })
  it('does not repeat a refused token, and never shows it', async () => {
    db.down = Object.assign(new Error('Server returned HTTP status 401: secret-token'), { code: 'SERVER_ERROR' })
    await store.connect()
    const { state, message } = store.status()
    expect(state).toBe('unavailable')
    expect(message).toContain('refused the access token')
    expect(message).not.toContain('secret-token')
    const n = db.calls
    await new Promise((ok) => setTimeout(ok, 2500))
    expect(db.calls).toBe(n)
  })
  it('waits for a lost database and then writes what was kept', { timeout: 15_000 }, async () => {
    await store.connect()
    const w = new HistoryWriter(store)
    db.down = new Error('fetch failed')
    w.add(store.addAnalysis(session('a')))
    await expect(w.flush()).rejects.toThrow('cannot be reached')
    expect(w.behind).toBe(true)
    setTimeout(() => { db.down = null }, 500)
    expect(await w.finish(8000)).toBe(true)
    expect(await store.analysis('a')).not.toBeNull()
  })
  it('gives up honestly when too much is waiting', async () => {
    const w = new HistoryWriter(store)
    for (let i = 0; i <= HistoryWriter.LIMIT; i++) w.add({ sql: 'SELECT 1' })
    expect(w.failed).toBe(true)
    expect(await w.finish(0)).toBe(false)
  })
})

describe('server without its database', () => {
  beforeAll(loadCv, 60_000)
  let s: Running
  afterEach(async () => { await s?.stop() })
  it('answers 503 for history, keeps settings in memory, and saves them later', { timeout: 15_000 }, async () => {
    const down = new TestDatabase()
    down.down = new Error('fetch failed')
    s = await start(new FakeEyes(), {}, undefined, down)
    const get = (p: string, init?: RequestInit): Promise<Response> => fetch(`${s.url}/api${p}`, init)
    const r = await get('/analyses')
    expect(r.status).toBe(503)
    expect(((await r.json()) as { detail: string }).detail).toContain('cannot be reached')
    expect(r.headers.get('x-request-id')).toMatch(/^[0-9a-f]{12}$/)
    expect(((await (await get('/system')).json()) as { database: { state: string } }).database.state).toBe('unavailable')
    const f = new FormData()
    f.append('file', new Blob(['x']), 'a.mp4')
    expect((await get('/videos', { method: 'POST', body: f })).status).toBe(503)
    const put = await get('/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...DEFAULT_SETTINGS, camera_height_m: 1.7 }) })
    expect(await put.json()).toMatchObject({ saved: false, settings: { camera_height_m: 1.7 } })
    down.down = null
    await new Promise((ok) => setTimeout(ok, 3000))
    expect(await (await get('/settings')).json()).toMatchObject({ saved: true, settings: { camera_height_m: 1.7 } })
    expect((await get('/analyses')).status).toBe(200)
  })
})

describe('request limit', () => {
  it('refuses after the allowance and names the waiting time', () => {
    const l = limit(2, 60_000), head: Record<string, string> = {}, seen: unknown[] = []
    const go = (a: string): void => void l({ socket: { remoteAddress: a } } as never, { set: (k: string, v: string) => { head[k] = v } } as never, (e?: unknown) => { seen.push(e) })
    go('1'); go('1'); go('1'); go('2')
    expect(seen.map((e) => (e as { status?: number } | undefined)?.status)).toEqual([undefined, undefined, 429, undefined])
    expect(Number(head['Retry-After'])).toBeGreaterThan(0)
  })
})

describe('tracking', () => {
  const car = (x: number, w = 40, label = 'car') => ({ label, score: 0.8, box: [x, 100, x + w, 100 + w] as [number, number, number, number] })
  it('keeps an identity while an object moves, and separates two', () => {
    const t = new Tracker()
    expect(t.update([car(100), car(300)], 0).map((k) => [k.id, k.state])).toEqual([[1, 'new'], [2, 'new']])
    expect(t.update([car(310), car(112)], 0.3).map((k) => k.id)).toEqual([2, 1])
    expect(t.update([car(124)], 0.6)[0]).toMatchObject({ id: 1, hits: 3, state: 'tracked', age_s: 0.6 })
    expect(t.lost(0.6)).toBe(1)
    expect(t.update([car(310)], 2.5)[0]!.id).toBe(3) // gone too long to claim it is the same one
  })
  it('keeps a person and a vehicle apart, and one entry per vehicle', () => {
    const t = new Tracker()
    t.update([car(100)], 0)
    expect(t.update([car(100, 40, 'person')], 0.2)[0]!.id).toBe(2)
    expect(mergeDuplicates([car(100), car(102, 40, 'vehicle'), car(300, 40, 'vehicle')]).map((d) => d.label)).toEqual(['car', 'vehicle'])
  })
})

describe('advice over time', () => {
  const x = { reactionTime: 2.5, friction: resolveFriction('irc66'), grade: 0, marginM: 5 } as unknown as SafetyInputs
  const ok = (speed: number, dLower = 60): SafetyResult => ({ valid: true, speed, dLower }) as SafetyResult
  const blind = { valid: false, speed: null, dLower: null } as unknown as SafetyResult
  it('gives no number before a road was verified', () => {
    const g = new TemporalGuard(8)
    expect(g.update(blind, x, 0.3, null).speed).toBeNull()
    expect(g.update(ok(10), x, 0.3, null).speed).toBeGreaterThanOrEqual(0)
  })
  it('never rises while blind and ends after three seconds', () => {
    const g = new TemporalGuard(8)
    g.update(ok(10, 200), x, 0, null)
    let last = 10
    for (let i = 0; i < 6; i++) {
      const s = g.update(blind, x, 0.5, 5).speed!
      expect(s).toBeLessThanOrEqual(last)
      last = s
    }
    expect(g.update(blind, x, 0.5, 5).speed).toBeNull()
  })
})

describe('measured spreads', () => {
  it('say nothing from few samples and give P99 only from a hundred', () => {
    const s = new Samples()
    for (let i = 1; i <= 4; i++) s.add(i)
    expect(s.read()).toBeNull()
    for (let i = 5; i <= 99; i++) s.add(i)
    expect(s.read()).toEqual({ n: 99, mean: 50, p50: 50, p95: 95, p99: null })
    s.add(100)
    expect(s.read()!.p99).toBe(99)
  })
})
