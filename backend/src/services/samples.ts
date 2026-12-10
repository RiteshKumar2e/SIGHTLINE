/** Sample recordings installed by scripts/fetch-samples.ts. */
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import type { Env } from '../config/env.js'
import type { EngineSettings } from '../config/settings.js'

export interface Sample {
  key: string; file: string; title: string; description: string; attribution: string; license: string; source_url: string
  speed_log?: string; simulated_speed_kmh?: number; rate_hz?: number; settings?: Partial<EngineSettings>
}

export async function samplesOf(env: Env): Promise<Sample[]> {
  const list = path.join(env.SAMPLES_DIR, 'samples.json')
  if (!existsSync(list)) return []
  const all = JSON.parse(await readFile(list, 'utf8')) as Sample[]
  return all.filter((s) => existsSync(path.join(env.SAMPLES_DIR, s.file)))
}
