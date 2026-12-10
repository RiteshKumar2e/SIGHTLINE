/** Everything a request handler needs, created once at start. */
import type { Env } from '../config/env.js'
import { DEFAULT_SETTINGS, EngineSettingsSchema, type EngineSettings } from '../config/settings.js'
import type { Store } from '../database/store.js'
import type { Engine } from '../inference/engine.js'
import { log } from '../utils/log.js'
import type { JobManager } from './jobs.js'
import type { SpeedSensor } from './live-session.js'

export class Context {
  constructor(readonly env: Env, readonly store: Store, readonly engine: Engine, readonly jobs: JobManager, readonly sensor: SpeedSensor) {}

  settings(): EngineSettings {
    const saved = this.store.getValue('settings')
    if (saved === null) return DEFAULT_SETTINGS
    const r = EngineSettingsSchema.safeParse(saved)
    if (r.success) return r.data
    log.warn('stored settings are no longer valid, using defaults') // the schema changed since they were saved
    return DEFAULT_SETTINGS
  }
}
