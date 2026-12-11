/**
 * Schema history. A released migration is never edited: a change is a new entry. Each one runs in a single
 * transaction together with its row in schema_migrations, so it is applied completely or not at all.
 */
import type { SqlClient } from './client.js'

export interface Migration { version: number; name: string; sql: string[] }

const CHECK_STATUS = "CHECK (status IN ('queued','running','paused','done','failed','cancelled'))"

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1, name: 'sessions, readings, events, settings, models',
    sql: [
      `CREATE TABLE videos (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, source TEXT NOT NULL CHECK (source IN ('upload','sample')),
        info TEXT NOT NULL, speed_log TEXT, created TEXT NOT NULL)`,
      `CREATE TABLE sessions (
        id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('video','live')), instance TEXT NOT NULL,
        video_id TEXT REFERENCES videos(id) ON DELETE SET NULL, name TEXT NOT NULL, status TEXT NOT NULL ${CHECK_STATUS},
        progress REAL NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 1), error TEXT, request TEXT NOT NULL, info TEXT NOT NULL,
        summary TEXT, models TEXT NOT NULL DEFAULT '[]', created TEXT NOT NULL, finished TEXT)`,
      'CREATE INDEX sessions_created ON sessions(created DESC)',
      'CREATE INDEX sessions_open ON sessions(instance, status)',
      // one row per analysed frame or, for an unrecorded live session, one every few seconds. Never a picture.
      `CREATE TABLE readings (
        session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, seq INTEGER NOT NULL CHECK (seq >= 0),
        time_s REAL NOT NULL, state TEXT NOT NULL, risk TEXT NOT NULL, speed_kmh REAL, speed_source TEXT NOT NULL, advisory_kmh REAL,
        credited_m REAL, limiting TEXT NOT NULL, result TEXT NOT NULL, PRIMARY KEY (session_id, seq)) WITHOUT ROWID`,
      `CREATE TABLE events (
        session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, id INTEGER NOT NULL, key TEXT NOT NULL,
        severity TEXT NOT NULL CHECK (severity IN ('notice','caution','warning','critical')), state TEXT NOT NULL CHECK (state IN ('confirmed','active','resolved')),
        title TEXT NOT NULL, detail TEXT NOT NULL, confidence REAL, frames INTEGER NOT NULL, started TEXT NOT NULL, updated TEXT NOT NULL,
        from_s REAL NOT NULL, to_s REAL NOT NULL, evidence TEXT NOT NULL DEFAULT '{}', PRIMARY KEY (session_id, id)) WITHOUT ROWID`,
      'CREATE INDEX events_severity ON events(severity, started DESC)',
      'CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated TEXT NOT NULL)',
      `CREATE TABLE models (
        key TEXT NOT NULL, sha256 TEXT NOT NULL, file TEXT NOT NULL, source TEXT NOT NULL, license TEXT NOT NULL, first_used TEXT NOT NULL,
        PRIMARY KEY (key, sha256))`,
    ],
  },
]

/** Applies what is missing, in order. Returns the schema version afterwards. Safe to run at every start. */
export async function migrate(db: SqlClient, list: readonly Migration[] = MIGRATIONS): Promise<number> {
  await db.execute({ sql: 'CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied TEXT NOT NULL)' })
  const r = await db.execute({ sql: 'SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations' })
  let version = Number(r.rows[0]?.['version'] ?? 0)
  const newest = Math.max(...list.map((m) => m.version))
  if (version > newest) throw new Error(`The database has schema version ${version}, but this server knows only ${newest}. Update the server.`)
  for (const m of list) {
    if (m.version <= version) continue
    await db.batch([...m.sql.map((sql) => ({ sql })), { sql: 'INSERT INTO schema_migrations VALUES (?,?,?)', args: [m.version, m.name, new Date().toISOString()] }], 'write')
    version = m.version
  }
  return version
}
