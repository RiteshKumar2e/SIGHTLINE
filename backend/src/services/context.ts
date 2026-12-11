/** Everything a request handler needs, created once at start. */
import type { Env } from '../config/env.js'
import { DEFAULT_SETTINGS, EngineSettingsSchema, type EngineSettings } from '../config/settings.js'
import { DatabaseError, type Store } from '../database/store.js'
import type { Engine } from '../inference/engine.js'
import { log } from '../utils/log.js'
import type { JobManager } from './jobs.js'
import type { SpeedSensor } from './live-session.js'

export class Context {
  constructor(readonly env: Env, readonly store: Store, readonly engine: Engine, readonly jobs: JobManager, readonly sensor: SpeedSensor) {}

  private current = DEFAULT_SETTINGS
  private kept = false

  /** Held in memory, so a frame never waits for the database. */
  settings(): EngineSettings { return this.current }
  /** False while the values in use exist only in this process. */
  get settingsSaved(): boolean { return this.kept }

  /** Called whenever the database connects. Values changed while it was away are written, not overwritten. */
  async syncSettings(): Promise<void> {
    if (!this.kept && this.current !== DEFAULT_SETTINGS) return void (await this.saveSettings(this.current))
    const saved = await this.store.setting('engine')
    this.kept = true
    if (saved === null) return
    const r = EngineSettingsSchema.safeParse(saved)
    if (r.success) this.current = r.data
    else log.warn('stored settings are no longer valid, using defaults') // the schema changed since they were saved
  }

  /** Applies at once. Returns whether the values were also saved. */
  async saveSettings(s: EngineSettings): Promise<boolean> {
    this.current = s
    this.kept = false
    try { await this.store.saveSetting('engine', s); this.kept = true } catch (e) { if (!(e instanceof DatabaseError)) throw e }
    return this.kept
  }
}
