/** Measured state of the server. Nothing here is estimated or simulated. */
import os from 'node:os'
import type { DatabaseStatus } from '../database/store.js'
import type { Engine, EngineState } from '../inference/engine.js'
import { logCounts } from '../utils/log.js'

export interface SystemStatus {
  backend: 'ready' | 'loading' | 'error'
  message: string | null
  uptime_s: number
  processor: string
  threads: number
  cpu_percent: number | null        // share of the whole processor used by this server since the last reading
  memory_mb: { server: number; free: number; total: number }
  device: 'CPU'
  waiting_frames: number
  models: { key: string; state: EngineState['models'][number]['state'] }[]
  provider: 'CPUExecutionProvider'
  last_frame: string | null         // when a frame was last analysed
  frames: number                    // analysed since the start
  problems: Record<string, number>  // warnings and errors since the start, by message
  database: DatabaseStatus
  live: { source: string; paused: boolean; analysed_fps: number | null; latency_ms: number | null; received: number; skipped: number; failed: number } | null
}

const mb = (bytes: number): number => Math.round(bytes / 1048576)

export class SystemMonitor {
  private last = { at: performance.now(), cpu: process.cpuUsage() }
  private percent: number | null = null

  constructor(private readonly engine: Engine, private readonly live: () => SystemStatus['live'], private readonly threads: number,
    private readonly database: () => DatabaseStatus) {}

  /** Includes the inference thread, which belongs to the same process. */
  read(): SystemStatus {
    const at = performance.now(), ms = at - this.last.at
    if (ms > 900) {
      const used = process.cpuUsage(this.last.cpu)
      this.percent = Math.round((used.user + used.system) / 10 / ms / os.availableParallelism())
      this.last = { at, cpu: process.cpuUsage() }
    }
    const s = this.engine.state()
    return {
      backend: s.error ? 'error' : s.ready ? 'ready' : 'loading', message: s.error, uptime_s: Math.round(process.uptime()),
      processor: os.cpus()[0]?.model.trim() ?? 'unknown', threads: this.threads, cpu_percent: this.percent,
      memory_mb: { server: mb(process.memoryUsage.rss()), free: mb(os.freemem()), total: mb(os.totalmem()) },
      device: 'CPU', provider: 'CPUExecutionProvider', last_frame: s.last_frame, frames: s.frames, problems: logCounts(), database: this.database(), waiting_frames: s.waiting, models: s.models.map((m) => ({ key: m.key, state: m.state })), live: this.live(),
    }
  }
}
