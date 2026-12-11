/**
 * Connection to Turso, the only database. The package's HTTP entry point is used on purpose: it speaks to a remote
 * server and has no way to open a file, so this server cannot fall back to a local database by accident.
 */
import type { Env } from '../config/env.js'

export type SqlValue = string | number | null
export interface Statement { sql: string; args?: SqlValue[] }
export interface ResultSet { columns: string[]; rows: Record<string, unknown>[]; rowsAffected: number }

/** The part of the official `@libsql/client` interface this server uses. */
export interface SqlClient {
  execute(s: Statement): Promise<ResultSet>
  batch(s: Statement[], mode: 'write' | 'read'): Promise<ResultSet[]>   // all or nothing
  close(): void
}

/** Why there is no database, in words for the person running the server. */
export class SetupError extends Error { override name = 'SetupError' }

const PACKAGE = '@libsql/client/http'

/** Checked before anything is sent, so a wrong address or a missing token is reported as what it is. */
export function configProblem(url: string, token: string): string | null {
  if (!url && !token) return 'Turso is not configured. Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in backend/.env, then restart the server.'
  if (!url) return 'TURSO_DATABASE_URL is not set in backend/.env.'
  if (!/^(libsql|https):\/\/[^\s/]+/.test(url)) return 'TURSO_DATABASE_URL must start with libsql:// or https://. Local database files are not supported.'
  if (!token) return 'TURSO_AUTH_TOKEN is not set in backend/.env.'
  return null
}

export async function openTurso(env: Env): Promise<SqlClient> {
  const problem = configProblem(env.TURSO_DATABASE_URL, env.TURSO_AUTH_TOKEN)
  if (problem) throw new SetupError(problem)
  let createClient: (c: { url: string; authToken: string; timeout: number }) => SqlClient
  try { ({ createClient } = (await import(PACKAGE)) as { createClient: typeof createClient }) } catch {
    throw new SetupError('The package @libsql/client is not installed. Run "npm install" in the backend folder, then restart the server.')
  }
  return createClient({ url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN, timeout: 10_000 })
}
