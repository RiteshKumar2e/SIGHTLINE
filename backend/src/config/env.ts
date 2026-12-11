/** Deployment settings from backend/.env. Every value is optional. */
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { config as loadEnvFile } from 'dotenv'
import { z } from 'zod'

/** The repository root, from either src/config or dist/config. */
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

const flag = z.enum(['true', 'false']).default('false').transform((v) => v === 'true')
const folder = (d: string) => z.string().min(1).default(d).transform((p) => path.resolve(ROOT, p))

const schema = z.object({
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(0).max(65535).default(8000),
  HTTPS: flag,
  DATA_DIR: folder('data/runtime'),
  MODEL_DIR: folder('backend/models'),
  SAMPLES_DIR: folder('data/samples'),
  CERT_DIR: folder('data/certs'),
  MAX_UPLOAD_MB: z.coerce.number().positive().default(500),
  MAX_VIDEO_SECONDS: z.coerce.number().positive().default(900),
  JOB_TIMEOUT_S: z.coerce.number().positive().default(3600),
  UPLOAD_RETENTION_H: z.coerce.number().positive().default(24),
  THREADS: z.coerce.number().int().min(0).max(64).default(0),
  ALLOWED_ORIGINS: z.string().default('http://localhost:5173,http://127.0.0.1:5173').transform((s) => s.split(',').map((o) => o.trim()).filter(Boolean)),
  ACCESS_KEY: z.string().default(''),
  LOG: z.enum(['text', 'json']).default('text'),
  TURSO_DATABASE_URL: z.string().default(''),
  TURSO_AUTH_TOKEN: z.string().default(''),
})

export type Env = z.infer<typeof schema>

/** Reads the SIGHTLINE_* variables and the two for Turso. An empty value counts as not set. */
export function readEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const picked = Object.fromEntries(Object.entries(source)
    .filter(([k, v]) => /^(SIGHTLINE|TURSO)_/.test(k) && v !== undefined && v !== '')
    .map(([k, v]) => [k.replace(/^SIGHTLINE_/, ''), v!.trim()]))
  const r = schema.safeParse(picked)
  if (!r.success) throw new Error(`backend/.env: ${r.error.issues.map((i) => `SIGHTLINE_${i.path.join('.')}: ${i.message}`).join('; ')}`)
  return r.data
}

export function loadEnv(): Env {
  const file = path.join(ROOT, 'backend', '.env')
  if (existsSync(file)) loadEnvFile({ path: file, quiet: true })
  return readEnv()
}
