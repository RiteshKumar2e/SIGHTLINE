/** SQLite persistence for videos, analyses, frames and settings. */
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import type { EngineSettings } from '../config/settings.js'
import type { FrameResult } from '../services/types.js'
import type { Summary } from '../services/summary.js'

export type Status = 'queued' | 'running' | 'paused' | 'done' | 'failed' | 'cancelled'
export const ACTIVE: readonly Status[] = ['queued', 'running', 'paused']
export type SpeedSource = 'none' | 'simulated' | 'log' | 'manual' | 'sensor'

export interface VideoInfo { width: number; height: number; fps: number; frames: number; duration_s: number }
export interface AnalysisRequest {
  video_id: string; rate_hz: number; start_s: number; end_s: number | null; speed_source: SpeedSource; simulated_speed_kmh: number | null
  settings: EngineSettings; live?: boolean
}
export interface VideoRow { id: string; name: string; info: VideoInfo; speed_log: string | null; source: string; created: string }
export interface AnalysisRow {
  id: string; video_id: string; name: string; status: Status; progress: number; error: string | null; request: AnalysisRequest; info: VideoInfo
  summary: Summary | null; created: string; finished: string | null
}
export interface FrameRow { seq: number; result: FrameResult }
export interface ProgressRow { status: Status; progress: number; error: string | null; last_seq: number | null }

const SCHEMA = `
CREATE TABLE IF NOT EXISTS videos(id TEXT PRIMARY KEY, name TEXT, info TEXT, speed_log TEXT, source TEXT, created TEXT);
CREATE TABLE IF NOT EXISTS analyses(id TEXT PRIMARY KEY, video_id TEXT, name TEXT, status TEXT, progress REAL,
  error TEXT, request TEXT, info TEXT, summary TEXT, created TEXT, finished TEXT);
CREATE TABLE IF NOT EXISTS frames(analysis_id TEXT, seq INTEGER, result TEXT, PRIMARY KEY(analysis_id, seq));
CREATE TABLE IF NOT EXISTS kv(key TEXT PRIMARY KEY, value TEXT);`

const JSON_COLUMNS = new Set(['info', 'request', 'summary', 'result'])
type Raw = Record<string, unknown>
const read = <T>(row: Raw): T =>
  Object.fromEntries(Object.entries(row).map(([k, v]) => [k, JSON_COLUMNS.has(k) && typeof v === 'string' ? JSON.parse(v) : v])) as T

export const now = (): string => new Date().toISOString()

export class Store {
  private readonly db: Database.Database

  constructor(file: string) {
    mkdirSync(path.dirname(file), { recursive: true })
    this.db = new Database(file)
    this.db.pragma('journal_mode = WAL')
    this.db.pragma('synchronous = NORMAL')
    this.db.exec(SCHEMA)
    // jobs do not survive a restart; say so instead of leaving them running
    this.db.prepare("UPDATE analyses SET status='failed', error='The server stopped during processing.', finished=? WHERE status IN ('queued','running','paused')").run(now())
  }

  private one<T>(sql: string, ...args: unknown[]): T | null {
    const r = this.db.prepare(sql).get(...args) as Raw | undefined
    return r ? read<T>(r) : null
  }
  private all<T>(sql: string, ...args: unknown[]): T[] { return (this.db.prepare(sql).all(...args) as Raw[]).map((r) => read<T>(r)) }

  addVideo(v: VideoRow): void {
    this.db.prepare('INSERT INTO videos VALUES(?,?,?,?,?,?)').run(v.id, v.name, JSON.stringify(v.info), v.speed_log, v.source, v.created)
  }
  video(id: string): VideoRow | null { return this.one('SELECT * FROM videos WHERE id=?', id) }

  addAnalysis(a: AnalysisRow): void {
    this.db.prepare('INSERT INTO analyses VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(a.id, a.video_id, a.name, a.status, a.progress, a.error,
      JSON.stringify(a.request), JSON.stringify(a.info), a.summary ? JSON.stringify(a.summary) : null, a.created, a.finished)
  }
  analysis(id: string): AnalysisRow | null { return this.one('SELECT * FROM analyses WHERE id=?', id) }
  analyses(limit: number): AnalysisRow[] { return this.all('SELECT * FROM analyses ORDER BY created DESC, rowid DESC LIMIT ?', limit) }
  progress(id: string): ProgressRow | null {
    return this.one('SELECT status, progress, error, (SELECT MAX(seq) FROM frames WHERE analysis_id=analyses.id) AS last_seq FROM analyses WHERE id=?', id)
  }
  update(id: string, p: Partial<Omit<AnalysisRow, 'id'>>): void {
    const keys = Object.keys(p) as (keyof typeof p)[]
    const values = keys.map((k) => (JSON_COLUMNS.has(k) && p[k] !== null ? JSON.stringify(p[k]) : p[k]))
    this.db.prepare(`UPDATE analyses SET ${keys.map((k) => `${k}=?`).join(', ')} WHERE id=?`).run(...values, id)
  }
  busyVideos(): Set<string> {
    return new Set(this.all<{ video_id: string }>("SELECT video_id FROM analyses WHERE status IN ('queued','running','paused')").map((r) => r.video_id))
  }
  removeAnalysis(id: string): void {
    this.db.transaction(() => {
      this.db.prepare('DELETE FROM frames WHERE analysis_id=?').run(id)
      this.db.prepare('DELETE FROM analyses WHERE id=?').run(id)
    })()
  }

  addFrame(id: string, seq: number, r: FrameResult): void { this.db.prepare('INSERT INTO frames VALUES(?,?,?)').run(id, seq, JSON.stringify(r)) }
  frames(id: string, after = -1): FrameRow[] { return this.all('SELECT seq, result FROM frames WHERE analysis_id=? AND seq>? ORDER BY seq', id, after) }

  getValue(key: string): unknown {
    const r = this.one<{ value: string }>('SELECT value FROM kv WHERE key=?', key)
    return r ? JSON.parse(r.value) : null
  }
  setValue(key: string, value: unknown): void {
    this.db.prepare('INSERT INTO kv VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, JSON.stringify(value))
  }

  close(): void { this.db.close() }
}
