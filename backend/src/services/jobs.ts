/** Background video analysis, one at a time: inference already uses every core it is given. */
import { randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { mkdir, readdir, rm, stat } from 'node:fs/promises'
import path from 'node:path'
import type { Env } from '../config/env.js'
import type { EngineSettings } from '../config/settings.js'
import { now, type AnalysisRequest, type SpeedSource, type Status, type Store, type VideoRow } from '../database/store.js'
import type { Engine } from '../inference/engine.js'
import { ModelError } from '../inference/networks.js'
import { log } from '../utils/log.js'
import { Summariser } from './summary.js'
import type { FrameResult, SpeedInput } from './types.js'
import { readFrames, SpeedLog, VideoError } from './video.js'

export const newId = (): string => randomUUID().replaceAll('-', '')
export const frameFile = (seq: number): string => `${String(seq).padStart(6, '0')}.jpg`

interface Job { id: string; request: AnalysisRequest; video: VideoRow }
class Cancelled extends Error {}

/** Emits `change` with an analysis id whenever its status, progress or frames change. */
export class JobManager extends EventEmitter<{ change: [string] }> {
  private readonly queue: Job[] = []
  private readonly paused = new Set<string>()
  private current: { id: string; stop: AbortController } | null = null
  private wake: () => void = () => undefined
  private idle: Promise<void> = Promise.resolve()
  private closing = false

  constructor(private readonly env: Env, private readonly store: Store, private readonly engine: Engine) {
    super()
    this.setMaxListeners(0)
  }

  folder(id: string): string { return path.join(this.env.DATA_DIR, 'analyses', id) }
  get videoFolder(): string { return path.join(this.env.DATA_DIR, 'videos') }

  async videoPath(id: string): Promise<string | null> {
    const f = (await readdir(this.videoFolder).catch(() => [])).find((n) => n.startsWith(`${id}.`) && !n.endsWith('.part'))
    return f ? path.join(this.videoFolder, f) : null
  }

  submit(request: AnalysisRequest, video: VideoRow): string {
    const id = newId()
    this.store.addAnalysis({ id, video_id: video.id, name: video.name, status: 'queued', progress: 0, error: null, request, info: video.info, summary: null, created: now(), finished: null })
    this.queue.push({ id, request, video })
    this.idle = this.idle.then(() => this.drain())
    return id
  }

  private set(id: string, p: Parameters<Store['update']>[1]): void {
    this.store.update(id, p)
    this.emit('change', id)
  }

  cancel(id: string): void {
    const i = this.queue.findIndex((j) => j.id === id)
    if (i >= 0) {
      this.queue.splice(i, 1)
      this.set(id, { status: 'cancelled', error: 'Cancelled by the user.', finished: now() })
    } else if (this.current?.id === id) this.current.stop.abort()
    this.wake()
  }

  pause(id: string, on: boolean): void {
    if (on) this.paused.add(id)
    else this.paused.delete(id)
    this.set(id, { status: on ? 'paused' : 'running' })
    this.wake()
  }

  private async drain(): Promise<void> {
    for (let j = this.queue.shift(); j; j = this.queue.shift()) await this.run(j)
  }

  private async run({ id, request: q, video }: Job): Promise<void> {
    const stop = new AbortController()
    this.current = { id, stop }
    const sum = new Summariser()
    const finish = (status: Status, error: string): void => this.set(id, { status, error, finished: now(), summary: sum.length ? sum.result() : null })
    try {
      this.set(id, { status: 'running' })
      const file = await this.videoPath(video.id)
      if (!file) throw new VideoError('The uploaded video is no longer available.')
      await mkdir(this.folder(id), { recursive: true })
      const speeds = q.speed_source === 'log' && video.speed_log ? new SpeedLog(video.speed_log) : null
      const end = Math.min(q.end_s ?? video.info.duration_s, video.info.duration_s)
      let deadline = Date.now() + this.env.JOB_TIMEOUT_S * 1000
      let seq = 0
      for await (const f of readFrames(file, { info: video.info, rate: q.rate_hz, start: q.start_s, end: q.end_s, signal: stop.signal })) {
        const held = Date.now()
        while (this.paused.has(id) && !stop.signal.aborted) await new Promise<void>((ok) => { this.wake = ok })
        deadline += Date.now() - held
        if (stop.signal.aborted) throw new Cancelled()
        if (Date.now() > deadline) throw new VideoError(`Stopped after the ${this.env.JOB_TIMEOUT_S.toFixed(0)} second limit.`)
        const v = speeds ? speeds.at(f.time) : q.speed_source === 'simulated' ? q.simulated_speed_kmh : null
        const speed: SpeedInput = { value_kmh: v, provenance: v === null ? 'unavailable' : speeds ? 'measured' : 'simulated' }
        const { result } = await this.engine.analyse({
          stream: id, settings: q.settings, source: { kind: 'bgr', data: f.data, width: f.width, height: f.height }, time: f.time, index: f.index, speed,
          saveTo: path.join(this.folder(id), frameFile(seq)),
        }, 'batch')
        this.store.addFrame(id, seq++, result)
        sum.add(result)
        this.set(id, { progress: Math.min(0.999, (f.time - q.start_s) / Math.max(end - q.start_s, 1e-6)) })
      }
      if (stop.signal.aborted) throw new Cancelled()
      if (!seq) throw new VideoError('No frames could be read in the selected time range.')
      this.set(id, { status: 'done', progress: 1, summary: sum.result(), finished: now() })
    } catch (e) {
      if (this.closing) return // the next start marks unfinished jobs as failed
      if (stop.signal.aborted) finish('cancelled', 'Cancelled by the user.')
      else if (e instanceof VideoError || e instanceof ModelError) finish('failed', e.message)
      else { // a failed job must not take the queue down
        log.error(`analysis ${id} failed`, e)
        finish('failed', 'Internal error during analysis. See the server log.')
      }
    } finally {
      this.current = null
      this.paused.delete(id)
      this.engine.endStream(id)
      await this.sweep().catch((e: unknown) => log.error('cleanup failed', e))
    }
  }

  async remove(id: string): Promise<void> {
    this.store.removeAnalysis(id)
    await rm(this.folder(id), { recursive: true, force: true })
  }

  /** Removes abandoned partial uploads, and videos older than the retention period. */
  async sweep(): Promise<void> {
    if (this.closing) return
    const busy = this.store.busyVideos()
    for (const n of await readdir(this.videoFolder).catch(() => [])) {
      const file = path.join(this.videoFolder, n)
      const modified = await stat(file).then((s) => s.mtimeMs, () => Date.now())
      const hours = (Date.now() - modified) / 3.6e6
      if (!busy.has(path.parse(n).name) && hours > (n.endsWith('.part') ? 1 : this.env.UPLOAD_RETENTION_H)) await rm(file, { force: true })
    }
  }

  /** Stores the analysed frames of one live session. Used only when the user asked for a recording. */
  async record(name: string, settings: EngineSettings, speed: SpeedSource): Promise<Recorder> {
    const id = newId()
    await mkdir(this.folder(id), { recursive: true })
    this.store.addAnalysis({
      id, video_id: '', name, status: 'running', progress: 0, error: null, info: { width: 0, height: 0, fps: 0, frames: 0, duration_s: 0 }, summary: null, created: now(), finished: null,
      request: { video_id: '', rate_hz: 1, start_s: 0, end_s: null, speed_source: speed, simulated_speed_kmh: null, live: true, settings },
    })
    return new Recorder(this, this.store, id)
  }

  async close(): Promise<void> {
    this.closing = true
    this.queue.length = 0
    this.current?.stop.abort()
    this.wake()
    await Promise.race([this.idle, new Promise((ok) => setTimeout(ok, 3000).unref())])
  }
}

export class Recorder {
  static readonly LIMIT = 5000
  private readonly sum = new Summariser()
  private first: FrameResult | null = null
  private last: FrameResult | null = null

  constructor(private readonly jobs: JobManager, private readonly store: Store, readonly id: string) {}

  get full(): boolean { return this.sum.length >= Recorder.LIMIT }
  nextFile(): string { return path.join(this.jobs.folder(this.id), frameFile(this.sum.length)) }

  add(r: FrameResult): void {
    this.store.addFrame(this.id, this.sum.length, r)
    this.sum.add(r)
    this.first ??= r
    this.last = r
  }

  /** Returns the analysis id, or null when nothing was recorded. */
  async finish(): Promise<string | null> {
    const { first, last } = this
    const row = this.store.analysis(this.id)
    if (!first || !last || !row) { await this.jobs.remove(this.id); return null }
    const seconds = last.time_s - first.time_s, n = this.sum.length
    const rate = seconds > 0 ? (n - 1) / seconds : 1
    this.store.update(this.id, {
      status: 'done', progress: 1, summary: this.sum.result(), finished: now(), request: { ...row.request, rate_hz: rate },
      info: { width: first.overlay.width, height: first.overlay.height, fps: Math.round(rate * 100) / 100, frames: n, duration_s: Math.round(seconds * 10) / 10 },
    })
    return this.id
  }
}
