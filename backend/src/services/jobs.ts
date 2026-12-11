/** Background video analysis, one at a time: inference already uses every core it is given. */
import { randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { appendFile, mkdir, readdir, readFile, rm, stat } from 'node:fs/promises'
import path from 'node:path'
import type { Env } from '../config/env.js'
import type { EngineSettings } from '../config/settings.js'
import { ACTIVE, DatabaseError, eventRow, HistoryWriter, now, readingRow, type AnalysisRequest, type AnalysisRow, type FrameRow, type ModelUsed, type SpeedSource, type Status, type Store, type VideoRow } from '../database/store.js'
import type { Engine } from '../inference/engine.js'
import { ModelError } from '../inference/networks.js'
import { specOf, type ModelKey } from '../inference/registry.js'
import { log } from '../utils/log.js'
import { EventEngine, type RoadEvent } from './events.js'
import { Summariser } from './summary.js'
import type { FrameResult, SpeedInput } from './types.js'
import { readFrames, SpeedLog, VideoError } from './video.js'

export const newId = (): string => randomUUID().replaceAll('-', '')
export const frameFile = (seq: number): string => `${String(seq).padStart(6, '0')}.jpg`
export const isActive = (s: Status): boolean => ACTIVE.includes(s)
const DRAWINGS = 'drawings.ndjson'

/** The networks a session uses, with the checksum that identifies each version. */
export const modelsFor = (s: EngineSettings): ModelUsed[] =>
  ([s.detail === 'full' ? 'road' : 'road_fast', s.detail === 'full' ? 'objects' : 'objects_fast', ...(s.use_depth ? ['depth'] : [])] as ModelKey[])
    .map((k) => { const m = specOf(k); return { key: k, file: m.file, sha256: m.source.sha256 } })

interface Job { row: AnalysisRow; video: VideoRow }
export type ProgressRow = Pick<AnalysisRow, 'status' | 'progress' | 'error'> & { last_seq: number | null }
class Cancelled extends Error {}

/** Remembers when each event began, in seconds of the recording or session. */
class EventTimes {
  private readonly from = new Map<number, number>()
  rows(id: string, list: RoadEvent[], t: number): ReturnType<typeof eventRow>[] {
    return list.map((e) => {
      if (!this.from.has(e.id)) this.from.set(e.id, t)
      return eventRow(id, e, this.from.get(e.id)!, t)
    })
  }
}

/** Emits `change` with an analysis id whenever its status, progress or frames change. */
export class JobManager extends EventEmitter<{ change: [string] }> {
  private readonly queue: Job[] = []
  private readonly open = new Map<string, AnalysisRow>()   // sessions that are not finished, with their latest state
  private readonly saved = new Map<string, number>()       // newest reading that has reached the database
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

  /** The state in memory is newer than the stored one while a session runs. */
  async find(id: string): Promise<AnalysisRow | null> { return this.open.get(id) ?? this.store.analysis(id) }
  async list(limit: number): Promise<AnalysisRow[]> { return (await this.store.analyses(limit)).map((a) => this.open.get(a.id) ?? a) }
  async progress(id: string): Promise<ProgressRow | null> {
    const a = await this.find(id)
    return a && { status: a.status, progress: a.progress, error: a.error, last_seq: this.saved.get(id) ?? null }
  }
  /** Stored readings, with the outlines that were drawn on each kept picture. */
  async frames(id: string, after = -1): Promise<FrameRow[]> {
    const [list, text] = await Promise.all([this.store.frames(id, after), readFile(path.join(this.folder(id), DRAWINGS), 'utf8').catch(() => '')])
    const drawn = new Map<number, Partial<FrameResult['overlay']>>()
    for (const l of text.split('\n')) if (l) try { const { seq, ...d } = JSON.parse(l) as { seq: number }; drawn.set(seq, d) } catch { /* the line being written */ }
    return list.map((f) => ({ seq: f.seq, result: { ...f.result, overlay: { ...f.result.overlay, ...drawn.get(f.seq) } } }))
  }
  keepDrawing(id: string, seq: number, { road, lanes, corridor }: FrameResult['overlay']): Promise<void> {
    return appendFile(path.join(this.folder(id), DRAWINGS), `${JSON.stringify({ seq, road, lanes, corridor })}\n`)
  }

  async submit(request: AnalysisRequest, video: VideoRow): Promise<string> {
    const row: AnalysisRow = { id: newId(), video_id: video.id, name: video.name, status: 'queued', progress: 0, error: null, request, info: video.info, summary: null, models: modelsFor(request.settings), created: now(), finished: null }
    await this.store.write([this.store.addAnalysis(row)]) // without a place for the results there is no point in starting
    this.open.set(row.id, row)
    this.queue.push({ row, video })
    this.idle = this.idle.then(() => this.drain())
    return row.id
  }

  private set(row: AnalysisRow, p: Partial<AnalysisRow>): void {
    Object.assign(row, p)
    this.emit('change', row.id)
  }

  async cancel(id: string): Promise<void> {
    const i = this.queue.findIndex((j) => j.row.id === id)
    if (i >= 0) {
      const [{ row }] = this.queue.splice(i, 1) as [Job]
      this.set(row, { status: 'cancelled', error: 'Cancelled by the user.', finished: now() })
      this.open.delete(id)
      await this.store.write([this.store.updateAnalysis(row)])
    } else if (this.current?.id === id) this.current.stop.abort()
    this.wake()
  }

  pause(id: string, on: boolean): void {
    const row = this.open.get(id)
    if (!row) return
    this.set(row, { status: on ? 'paused' : 'running' })
    this.wake()
  }

  private async drain(): Promise<void> {
    for (let j = this.queue.shift(); j; j = this.queue.shift()) await this.run(j)
  }

  private async run({ row, video }: Job): Promise<void> {
    const { id, request: q } = row, stop = new AbortController()
    this.current = { id, stop }
    let seq = 0, sent = -1, last = q.start_s
    const sum = new Summariser(), events = new EventEngine(), times = new EventTimes()
    const history = new HistoryWriter(this.store, () => { this.saved.set(id, sent); this.emit('change', id) })
    const finish = async (status: Status, error: string | null): Promise<void> => {
      history.add(...times.rows(id, events.closeAll(last), last))
      const end: Partial<AnalysisRow> = { status, error, finished: now(), summary: sum.length ? sum.result() : null, ...(status === 'done' ? { progress: 1 } : {}) }
      history.add(this.store.updateAnalysis({ ...row, ...end }))
      const ok = await history.finish()
      this.set(row, ok ? end : { ...end, status: 'failed', error: 'The results could not be saved, because the database was not reachable.' })
    }
    try {
      this.set(row, { status: 'running' })
      history.add(this.store.updateAnalysis(row))
      const file = await this.videoPath(video.id)
      if (!file) throw new VideoError('The uploaded video is no longer available.')
      await mkdir(this.folder(id), { recursive: true })
      const speeds = q.speed_source === 'log' && video.speed_log ? new SpeedLog(video.speed_log) : null
      const end = Math.min(q.end_s ?? video.info.duration_s, video.info.duration_s)
      let deadline = Date.now() + this.env.JOB_TIMEOUT_S * 1000, noted = 0
      for await (const f of readFrames(file, { info: video.info, rate: q.rate_hz, start: q.start_s, end: q.end_s, signal: stop.signal })) {
        const held = Date.now()
        if (row.status === 'paused') await history.flush().catch(() => undefined)
        while ((row.status as Status) === 'paused' && !stop.signal.aborted) await new Promise<void>((ok) => { this.wake = ok })
        deadline += Date.now() - held
        if (stop.signal.aborted) throw new Cancelled()
        if (Date.now() > deadline) throw new VideoError(`Stopped after the ${this.env.JOB_TIMEOUT_S.toFixed(0)} second limit.`)
        if (history.failed) throw new DatabaseError('The database was away for too long, so the results could not be saved.')
        const v = speeds ? speeds.at(f.time) : q.speed_source === 'simulated' ? q.simulated_speed_kmh : null
        const speed: SpeedInput = { value_kmh: v, provenance: v === null ? 'unavailable' : speeds ? 'measured' : 'simulated' }
        const { result } = await this.engine.analyse({
          stream: id, settings: q.settings, source: { kind: 'bgr', data: f.data, width: f.width, height: f.height }, time: f.time, index: f.index, speed,
          saveTo: path.join(this.folder(id), frameFile(seq)),
        }, 'batch')
        await this.keepDrawing(id, seq, result.overlay)
        history.add(readingRow(id, seq, result), ...times.rows(id, events.update(result, f.time), f.time))
        last = f.time
        sent = seq++
        sum.add(result)
        this.set(row, { progress: Math.min(0.999, Math.max(0, (f.time - q.start_s) / Math.max(end - q.start_s, 1e-6))) })
        if (Date.now() - noted > 3000) { noted = Date.now(); history.add(this.store.updateAnalysis(row)) }
      }
      if (stop.signal.aborted) throw new Cancelled()
      if (!seq) throw new VideoError('No frames could be read in the selected time range.')
      await finish('done', null)
    } catch (e) {
      if (this.closing) return // the next start marks unfinished jobs as failed
      if (stop.signal.aborted) await finish('cancelled', 'Cancelled by the user.')
      else if (e instanceof VideoError || e instanceof ModelError || e instanceof DatabaseError) await finish('failed', e.message)
      else { // a failed job must not take the queue down
        log.error('analysis failed', e, { analysis: id })
        await finish('failed', 'Internal error during analysis. See the server log.')
      }
    } finally {
      this.current = null
      this.open.delete(id)
      this.saved.delete(id)
      this.engine.endStream(id)
      await this.sweep().catch((e: unknown) => log.error('cleanup failed', e))
    }
  }

  async remove(id: string): Promise<void> {
    await this.store.removeAnalysis(id)
    await rm(this.folder(id), { recursive: true, force: true })
  }

  /** Removes abandoned partial uploads, and videos older than the retention period. */
  async sweep(): Promise<void> {
    if (this.closing) return
    const busy = new Set([...this.open.values()].map((a) => a.video_id))
    for (const n of await readdir(this.videoFolder).catch(() => [])) {
      const file = path.join(this.videoFolder, n), id = path.parse(n).name
      const modified = await stat(file).then((s) => s.mtimeMs, () => Date.now())
      const hours = (Date.now() - modified) / 3.6e6
      if (busy.has(id) || hours <= (n.endsWith('.part') ? 1 : this.env.UPLOAD_RETENTION_H)) continue
      await rm(file, { force: true })
      if (!n.endsWith('.part') && this.store.connected) await this.store.forgetVideo(id)
    }
  }

  /**
   * History of one live session: its summary, events and a reading every few seconds. Pictures and every frame are
   * kept only when the user asked for a recording.
   */
  async record(name: string, settings: EngineSettings, speed: SpeedSource, pictures: boolean): Promise<Recorder> {
    const id = newId()
    if (pictures) await mkdir(this.folder(id), { recursive: true })
    const row: AnalysisRow = {
      id, video_id: null, name, status: 'running', progress: 0, error: null, info: { width: 0, height: 0, fps: 0, frames: 0, duration_s: 0 }, summary: null,
      models: modelsFor(settings), created: now(), finished: null,
      request: { video_id: '', rate_hz: 1, start_s: 0, end_s: null, speed_source: speed, simulated_speed_kmh: null, live: true, pictures, settings },
    }
    this.open.set(id, row)
    return new Recorder(this, this.store, row, () => this.open.delete(id))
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
  static readonly EVERY_S = 5       // between readings when no pictures are kept
  private readonly sum = new Summariser()
  private readonly times = new EventTimes()
  private readonly history: HistoryWriter
  private kept = 0
  private first: FrameResult | null = null
  private last: FrameResult | null = null
  private noted = -Infinity

  constructor(private readonly jobs: JobManager, private readonly store: Store, private readonly row: AnalysisRow, private readonly release: () => void) {
    this.history = new HistoryWriter(store)
    this.history.add(store.addAnalysis(row))
  }

  get id(): string { return this.row.id }
  private get pictures(): boolean { return this.row.request.pictures === true }
  get state(): 'saving' | 'waiting' { return this.history.behind ? 'waiting' : 'saving' }
  /** Where the next picture goes, or null when none is to be kept. */
  nextFile(): string | null { return this.pictures && this.kept < Recorder.LIMIT ? path.join(this.jobs.folder(this.id), frameFile(this.kept)) : null }

  add(r: FrameResult): void {
    this.sum.add(r)
    this.first ??= r
    this.last = r
    if (this.kept >= Recorder.LIMIT || (!this.pictures && r.time_s - this.noted < Recorder.EVERY_S)) return
    this.noted = r.time_s
    if (this.pictures) void this.jobs.keepDrawing(this.id, this.kept, r.overlay).catch((e: unknown) => log.error('drawing not kept', e))
    this.history.add(readingRow(this.id, this.kept++, r))
  }

  events(list: RoadEvent[], t: number): void { if (list.length) this.history.add(...this.times.rows(this.id, list, t)) }

  /** Returns the analysis id when the whole session was saved, or null. */
  async finish(): Promise<string | null> {
    const { first, last, row } = this
    try {
      if (!first || !last) { // nothing was analysed, so there is nothing to remember
        if (await this.history.finish(2000)) await this.jobs.remove(this.id).catch(() => undefined)
        return null
      }
      const seconds = last.time_s - first.time_s, n = this.sum.length, rate = seconds > 0 ? (n - 1) / seconds : 1
      Object.assign(row, {
        status: 'done', progress: 1, summary: this.sum.result(this.pictures), finished: now(), request: { ...row.request, rate_hz: rate },
        info: { width: first.overlay.width, height: first.overlay.height, fps: Math.round(rate * 100) / 100, frames: n, duration_s: Math.round(seconds * 10) / 10 },
      } satisfies Partial<AnalysisRow>)
      this.history.add(this.store.updateAnalysis(row))
      return (await this.history.finish(5000)) ? this.id : null
    } finally { this.release() }
  }
}
