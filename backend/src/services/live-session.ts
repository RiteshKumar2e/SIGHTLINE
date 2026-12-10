/**
 * Live monitoring. One source, one frame in analysis, and never a queue: frames arrive faster than they can be
 * analysed, so only the newest is kept. A frame that is replaced before it is analysed counts as skipped. Nothing is
 * written to disk unless recording was requested.
 */
import type { EngineSettings } from '../config/settings.js'
import type { Engine } from '../inference/engine.js'
import { ModelError } from '../inference/networks.js'
import { ImageError, type FrameSource } from '../inference/processor.js'
import { log } from '../utils/log.js'
import { EventEngine, type RoadEvent } from './events.js'
import { newId, type Recorder } from './jobs.js'
import { NO_SPEED, type FrameResult, type SpeedInput } from './types.js'

export type SpeedMode = 'none' | 'manual' | 'sensor'
const SENSOR_TTL_MS = 3000

/** Newest reading from a real speed source. It expires instead of going stale unnoticed. */
export class SpeedSensor {
  private reading: { kmh: number; at: number } | null = null
  put(kmh: number | null): void { this.reading = kmh === null ? null : { kmh, at: performance.now() } }
  get(): number | null { return this.reading && performance.now() - this.reading.at <= SENSOR_TTL_MS ? this.reading.kmh : null }
}

/** Measured events per second over the last few seconds. Null until there is something to measure. */
export class Rate {
  private readonly times: number[] = []
  constructor(private readonly windowMs = 5000) {}
  tick(): void { this.times.push(performance.now()); this.trim() }
  private trim(): void { while (this.times.length && performance.now() - this.times[0]! > this.windowMs) this.times.shift() }
  value(): number | null {
    this.trim()
    const n = this.times.length
    const ms = n > 1 ? this.times[n - 1]! - this.times[0]! : 0
    return ms > 0 ? Math.round(((n - 1) / ms) * 10_000) / 10 : null
  }
}

export interface LiveMetrics { received: number; analysed: number; skipped: number; source_fps: number | null; analysed_fps: number | null }
export interface LiveResult {
  seq: number; captured_at: string; frame: FrameResult; events: RoadEvent[]
  safe_range: { low: number; high: number } | null   // only with valid evidence
  metrics: LiveMetrics & { latency_ms: number; inference_ms: number }
}
export interface Frame { seq: number; source: FrameSource; capturedAt: string }
export interface LiveOutput {
  result(r: LiveResult, picture: Uint8Array | null): void
  events(e: RoadEvent[]): void
  problem(code: 'model' | 'frame', message: string): void
}
interface Waiting extends Frame { got: number; done: () => void }

const sleep = (ms: number): Promise<void> => new Promise((ok) => setTimeout(ok, ms))

export class LiveSession {
  readonly sensor = new SpeedSensor()
  readonly events = new EventEngine()
  paused = false
  private readonly id = newId()
  private readonly t0 = performance.now()
  private readonly arrived = new Rate()
  private readonly analysed = new Rate()
  private received = 0
  private done = 0
  private skipped = 0
  private slot: Waiting | null = null
  private wake: () => void = () => undefined
  private alive = true
  private fresh = false
  private generation = 0
  private mode: SpeedMode = 'none'
  private manual: number | null = null
  private readonly loop: Promise<void>

  constructor(private readonly engine: Engine, private readonly settings: EngineSettings, private readonly out: LiveOutput,
    private readonly o: { maxHz: number; pictures: boolean; recorder: Recorder | null; sharedSensor: SpeedSensor }) {
    this.loop = this.work()
  }

  setSpeed(mode: SpeedMode, kmh: number | null): void { this.mode = mode; this.manual = mode === 'manual' ? kmh : null }

  /** Modes are never mixed: a missing sensor reading is unknown, not the last typed number. */
  private speed(): SpeedInput {
    if (this.mode === 'manual' && this.manual !== null) return { value_kmh: this.manual, provenance: 'simulated' }
    const v = this.mode === 'sensor' ? (this.sensor.get() ?? this.o.sharedSensor.get()) : null
    return v === null ? NO_SPEED : { value_kmh: v, provenance: 'measured' }
  }

  /** Offers a frame. It replaces any frame still waiting. Resolves once the frame has been analysed or dropped. */
  push(f: Frame): Promise<void> {
    if (!this.alive) return Promise.resolve()
    this.received++
    this.arrived.tick()
    if (this.paused) return Promise.resolve()
    if (this.slot) { this.skipped++; this.slot.done() }
    return new Promise((done) => { this.slot = { ...f, got: performance.now(), done }; this.wake() })
  }

  pause(on: boolean): void {
    this.paused = on
    this.restartEstimate() // the road changes during a gap, so nothing is carried across it
    this.drop()
    if (on) this.out.events(this.events.closeAll(this.now()))
  }

  private drop(): void { this.slot?.done(); this.slot = null }

  /** The view changed. Forgets the horizon, the sight credit and the smoothed advice. */
  restartEstimate(): void { this.fresh = true; this.generation++ }

  now(): number { return (performance.now() - this.t0) / 1000 }

  metrics(): LiveMetrics {
    return { received: this.received, analysed: this.done, skipped: this.skipped, source_fps: this.arrived.value(), analysed_fps: this.analysed.value() }
  }

  private async work(): Promise<void> {
    const gap = 1000 / this.o.maxHz
    let last = -Infinity
    while (this.alive) {
      if (!this.slot) { await new Promise<void>((ok) => { this.wake = ok }); continue }
      const early = last + gap - performance.now()
      if (early > 1) { await sleep(early); continue } // the slot keeps being refreshed meanwhile
      const f: Waiting = this.slot
      this.slot = null
      last = performance.now()
      await this.analyse(f)
      f.done()
    }
  }

  private async analyse(f: Waiting): Promise<void> {
    const { generation, fresh } = this
    this.fresh = false
    const rec = this.o.recorder?.full ? null : this.o.recorder
    try {
      const { result, picture } = await this.engine.analyse({
        stream: this.id, settings: this.settings, source: f.source, time: (f.got - this.t0) / 1000, index: f.seq, speed: this.speed(), fresh,
        picture: this.o.pictures, ...(rec ? { saveTo: rec.nextFile() } : {}),
      }, 'live')
      if (!this.alive || this.paused || generation !== this.generation) return
      this.done++
      this.analysed.tick()
      rec?.add(result)
      const low = result.recommended_speed.value, high = result.point_speed.value
      this.out.result({
        seq: f.seq, captured_at: f.capturedAt, frame: result, events: this.events.update(result, this.now()),
        safe_range: result.valid && low !== null && high !== null ? { low: Math.min(low, high), high } : null,
        metrics: { ...this.metrics(), latency_ms: Math.round(performance.now() - f.got), inference_ms: result.timings_ms['total'] ?? 0 },
      }, picture)
    } catch (e) {
      if (!this.alive) return
      if (e instanceof ModelError) { this.out.problem('model', e.message); await sleep(2000) }
      else if (e instanceof ImageError) this.out.problem('frame', e.message)
      else {
        log.error('live frame failed', e)
        this.out.problem('frame', 'A frame could not be analysed. See the server log.')
        await sleep(500)
      }
    }
  }

  /** Stops analysis. Returns the analysis id when the session was recorded. */
  async close(): Promise<string | null> {
    this.alive = false
    this.drop()
    this.wake()
    await this.loop
    this.engine.endStream(this.id)
    return this.o.recorder ? this.o.recorder.finish() : null
  }
}
