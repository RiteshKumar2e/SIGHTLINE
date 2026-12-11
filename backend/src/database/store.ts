/**
 * Sessions, readings, events and settings in Turso. Every call can fail, because the database is on the network:
 * reads throw a DatabaseError that becomes a readable 503, writes made during an analysis go through a HistoryWriter
 * that waits for a lost connection and never blocks inference.
 */
import { EventEmitter } from 'node:events'
import type { EngineSettings } from '../config/settings.js'
import { MODELS } from '../inference/registry.js'
import type { RoadEvent } from '../services/events.js'
import type { FrameResult } from '../services/types.js'
import type { Summary } from '../services/summary.js'
import { log } from '../utils/log.js'
import { SetupError, type ResultSet, type SqlClient, type Statement } from './client.js'
import { migrate } from './migrations.js'

export type Status = 'queued' | 'running' | 'paused' | 'done' | 'failed' | 'cancelled'
export const ACTIVE: readonly Status[] = ['queued', 'running', 'paused']
export type SpeedSource = 'none' | 'simulated' | 'log' | 'manual' | 'sensor'

export interface VideoInfo { width: number; height: number; fps: number; frames: number; duration_s: number }
export interface AnalysisRequest {
  video_id: string; rate_hz: number; start_s: number; end_s: number | null; speed_source: SpeedSource; simulated_speed_kmh: number | null
  settings: EngineSettings; live?: boolean; pictures?: boolean
}
export interface VideoRow { id: string; name: string; info: VideoInfo; speed_log: string | null; source: string; created: string }
export interface ModelUsed { key: string; file: string; sha256: string }
export interface AnalysisRow {
  id: string; video_id: string | null; name: string; status: Status; progress: number; error: string | null; request: AnalysisRequest; info: VideoInfo
  summary: Summary | null; models: ModelUsed[]; created: string; finished: string | null
}
export interface FrameRow { seq: number; result: FrameResult }
export interface StoredEvent extends Omit<RoadEvent, 'active'> { from_s: number; to_s: number }

export type DatabaseState = 'connecting' | 'connected' | 'unavailable' | 'not configured'
export interface DatabaseStatus { state: DatabaseState; message: string | null; schema: number | null; latency_ms: number | null }

/** Nothing could be read or written. The message is shown to the user. */
export class DatabaseError extends Error { override name = 'DatabaseError' }

export const now = (): string => new Date().toISOString()
const TIMEOUT_MS = 12_000, FIRST_RETRY_MS = 2000, LONGEST_RETRY_MS = 60_000

const JSON_COLUMNS = new Set(['info', 'request', 'summary', 'result', 'models', 'evidence'])
/** Reads by column name, because a driver's row object may carry more than its columns. */
const rows = <T>(r: ResultSet): T[] => r.rows.map((row) =>
  Object.fromEntries(r.columns.map((k) => [k, JSON_COLUMNS.has(k) && typeof row[k] === 'string' ? JSON.parse(row[k]) : row[k]])) as T)

const limited = <T>(p: Promise<T>): Promise<T> => {
  let timer: NodeJS.Timeout
  return Promise.race([p, new Promise<never>((_, fail) => { timer = setTimeout(() => fail(new Error('timeout')), TIMEOUT_MS) })]).finally(() => clearTimeout(timer))
}

/** Splits failures into what the user can act on. A statement the database refused does not mean it is unreachable. */
function explain(e: unknown): { refused: boolean; denied: boolean; message: string } {
  const { message = '', code = '' } = e as { message?: string; code?: string }
  if (/\b(401|403)\b|unauthori[sz]ed|auth/i.test(`${code} ${message}`)) return { refused: false, denied: true, message: 'Turso refused the access token. Create a new one, set TURSO_AUTH_TOKEN in backend/.env and restart the server.' }
  if (/^SQL(ITE)?_|constraint|syntax|no such|parse error/i.test(`${code} ${message}`) && !/SQLITE_BUSY/.test(code)) return { refused: true, denied: false, message: 'The database did not accept the request. See the server log.' }
  return { refused: false, denied: false, message: 'The Turso database cannot be reached. Check the internet connection. New results are not being saved.' }
}

const INSERT_READING = 'INSERT OR REPLACE INTO readings VALUES (?,?,?,?,?,?,?,?,?,?,?)'

/** A reading without its drawing. Outlines belong to the picture and are kept beside it. */
export const readingRow = (id: string, seq: number, r: FrameResult): Statement => ({
  sql: INSERT_READING,
  args: [id, seq, r.time_s, r.state, r.risk, r.speed.value, r.speed.provenance, r.recommended_speed.value, r.valid ? r.clear_distance.lower : null, r.limiting,
    JSON.stringify({ ...r, overlay: { ...r.overlay, road: [], lanes: [], corridor: [] } })],
})
export const eventRow = (id: string, e: RoadEvent, from: number, to: number): Statement => ({
  sql: `INSERT INTO events VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(session_id, id) DO UPDATE SET severity=excluded.severity, state=excluded.state,
    title=excluded.title, detail=excluded.detail, confidence=excluded.confidence, frames=excluded.frames, updated=excluded.updated, to_s=excluded.to_s, evidence=excluded.evidence`,
  args: [id, e.id, e.key, e.severity, e.state, e.title, e.detail, e.confidence, e.frames, e.started, e.updated, from, to, JSON.stringify(e.evidence)],
})

export class Store extends EventEmitter<{ connected: [] }> {
  private db: SqlClient | null = null
  private status_: DatabaseStatus = { state: 'connecting', message: null, schema: null, latency_ms: null }
  private retry: NodeJS.Timeout | null = null
  private wait = FIRST_RETRY_MS
  private closed = false

  /** `instance` marks the sessions of this installation, because several may share one database. */
  constructor(private readonly open: () => Promise<SqlClient>, readonly instance: string) { super() }

  status(): DatabaseStatus { return { ...this.status_ } }
  get connected(): boolean { return this.status_.state === 'connected' }

  /** Connects and migrates. Never throws: the server works without history and says so. */
  async connect(): Promise<void> {
    if (this.closed) return
    try {
      this.db ??= await this.open()
      const schema = await limited(migrate(this.db))
      // jobs do not survive a restart; say so instead of leaving them running
      if (this.status_.schema === null) {
        await limited(this.db.execute({ sql: "UPDATE sessions SET status='failed', error='The server stopped during processing.', finished=? WHERE instance=? AND status IN ('queued','running','paused')", args: [now(), this.instance] }))
      }
      if (this.closed) return
      const again = this.status_.schema !== null
      this.status_ = { ...this.status_, state: 'connected', message: null, schema }
      this.wait = FIRST_RETRY_MS
      log.info(`Turso is ${again ? 'connected again' : `connected, schema version ${schema}`}.`)
      this.emit('connected')
    } catch (e) {
      if (this.closed) return
      if (e instanceof SetupError) {
        this.status_ = { ...this.status_, state: 'not configured', message: e.message }
        log.warn(`${e.message} Live monitoring works, but nothing is saved.`)
      } else this.lost(e)
    }
  }

  private lost(e: unknown): void {
    const { denied, message } = explain(e)
    if (this.status_.state !== 'unavailable') log.warn('database unavailable', { reason: (e as Error).message })
    this.status_ = { ...this.status_, state: 'unavailable', message: denied || (e as Error).message.startsWith('The database has schema') ? (denied ? message : (e as Error).message) : message }
    if (denied || this.closed || this.retry) return // a refused token does not become valid by asking again
    this.retry = setTimeout(() => { this.retry = null; void this.connect() }, this.wait)
    this.retry.unref()
    this.wait = Math.min(this.wait * 2, LONGEST_RETRY_MS)
  }

  private async run<T>(work: (db: SqlClient) => Promise<T>): Promise<T> {
    if (!this.db || !this.connected) throw new DatabaseError(this.status_.message ?? 'The database is still connecting. Try again in a moment.')
    const t = performance.now()
    try {
      const r = await limited(work(this.db))
      this.status_.latency_ms = Math.round(performance.now() - t)
      return r
    } catch (e) {
      const why = explain(e)
      if (why.refused) log.error('database statement failed', e)
      else this.lost(e)
      throw new DatabaseError(why.message)
    }
  }
  private async all<T>(sql: string, ...args: (string | number | null)[]): Promise<T[]> { return rows<T>(await this.run((db) => db.execute({ sql, args }))) }
  private async one<T>(sql: string, ...args: (string | number | null)[]): Promise<T | null> { return (await this.all<T>(sql, ...args))[0] ?? null }

  /** All or nothing. */
  async write(list: Statement[]): Promise<void> { if (list.length) await this.run((db) => db.batch(list, 'write')) }

  async addVideo(v: VideoRow): Promise<void> {
    await this.write([{ sql: 'INSERT INTO videos (id, name, source, info, speed_log, created) VALUES (?,?,?,?,?,?)', args: [v.id, v.name, v.source, JSON.stringify(v.info), v.speed_log, v.created] }])
  }
  video(id: string): Promise<VideoRow | null> { return this.one('SELECT * FROM videos WHERE id=?', id) }
  /** The recording is gone, so its speed log goes too. */
  async forgetVideo(id: string): Promise<void> { await this.write([{ sql: 'UPDATE videos SET speed_log=NULL WHERE id=?', args: [id] }]) }

  addAnalysis(a: AnalysisRow): Statement {
    return {
      sql: 'INSERT INTO sessions (id, kind, instance, video_id, name, status, progress, error, request, info, summary, models, created, finished) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      args: [a.id, a.request.live ? 'live' : 'video', this.instance, a.video_id, a.name, a.status, a.progress, a.error, JSON.stringify(a.request), JSON.stringify(a.info),
        a.summary && JSON.stringify(a.summary), JSON.stringify(a.models), a.created, a.finished],
    }
  }
  /** Writes the fields that change while a session runs. */
  updateAnalysis(a: AnalysisRow): Statement {
    return {
      sql: 'UPDATE sessions SET status=?, progress=?, error=?, request=?, info=?, summary=?, finished=? WHERE id=?',
      args: [a.status, a.progress, a.error, JSON.stringify(a.request), JSON.stringify(a.info), a.summary && JSON.stringify(a.summary), a.finished, a.id],
    }
  }
  analysis(id: string): Promise<AnalysisRow | null> { return this.one('SELECT * FROM sessions WHERE id=?', id) }
  analyses(limit: number): Promise<AnalysisRow[]> { return this.all('SELECT * FROM sessions ORDER BY created DESC LIMIT ?', limit) }
  async removeAnalysis(id: string): Promise<void> {
    await this.write(['readings', 'events'].map((t) => ({ sql: `DELETE FROM ${t} WHERE session_id=?`, args: [id] })).concat({ sql: 'DELETE FROM sessions WHERE id=?', args: [id] }))
  }

  frames(id: string, after = -1): Promise<FrameRow[]> { return this.all('SELECT seq, result FROM readings WHERE session_id=? AND seq>? ORDER BY seq', id, after) }
  events(id: string): Promise<StoredEvent[]> {
    return this.all('SELECT id, key, severity, state, title, detail, confidence, frames, started, updated, from_s, to_s, evidence FROM events WHERE session_id=? ORDER BY from_s, id', id)
  }

  async setting(key: string): Promise<unknown> {
    const r = await this.one<{ value: string }>('SELECT value FROM settings WHERE key=?', key)
    return r ? JSON.parse(r.value) : null
  }
  async saveSetting(key: string, value: unknown): Promise<void> {
    await this.write([{ sql: 'INSERT INTO settings VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated=excluded.updated', args: [key, JSON.stringify(value), now()] }])
  }
  async registerModels(): Promise<void> {
    await this.write(MODELS.map((m) => ({ sql: 'INSERT OR IGNORE INTO models VALUES (?,?,?,?,?,?)', args: [m.key, m.source.sha256, m.file, m.source.url, m.license, now()] })))
  }

  close(): void {
    this.closed = true
    if (this.retry) clearTimeout(this.retry)
    this.db?.close()
  }
}

/**
 * Collects the statements of one session and writes them together, about twice a second. When the database is away
 * they wait here, up to a limit, and are written once it is back.
 */
export class HistoryWriter {
  static readonly LIMIT = 3000
  private waiting: Statement[] = []
  private timer: NodeJS.Timeout | null = null
  private busy: Promise<void> = Promise.resolve()
  private overflow = false

  constructor(private readonly store: Store, private readonly written: () => void = () => undefined) {}

  add(...list: Statement[]): void {
    if (this.overflow) return
    this.waiting.push(...list)
    if (this.waiting.length > HistoryWriter.LIMIT) { this.overflow = true; this.waiting = []; return }
    this.later(500)
  }
  /** True when some of the session can no longer be saved. */
  get failed(): boolean { return this.overflow }
  get behind(): boolean { return this.overflow || (this.waiting.length > 0 && !this.store.connected) }

  private later(ms: number): void { this.timer ??= setTimeout(() => { this.timer = null; void this.flush().catch(() => this.later(2000)) }, ms).unref() }

  flush(): Promise<void> {
    const work = this.busy.then(async () => {
      while (this.waiting.length) {
        const part = this.waiting.slice(0, 100)
        await this.store.write(part)
        this.waiting.splice(0, part.length)
        this.written()
      }
    })
    this.busy = work.catch(() => undefined)
    return work
  }

  /** Writes the rest. Waits a limited time for a database that is away. */
  async finish(patienceMs = 10_000): Promise<boolean> {
    const until = Date.now() + patienceMs
    for (;;) {
      try { await this.flush(); break } catch { if (Date.now() > until || this.overflow) return false }
      await new Promise((ok) => setTimeout(ok, 500))
    }
    if (this.timer) clearTimeout(this.timer)
    return !this.overflow
  }
}
