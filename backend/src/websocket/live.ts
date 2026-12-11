/**
 * Live channel over Socket.IO. One monitoring session runs at a time, because inference uses the whole processor.
 *
 * The browser sends JPEG frames and waits for the acknowledgement of each, which arrives when the frame has been
 * analysed or dropped. That is the backpressure: a slow server slows the sender instead of filling a queue.
 */
import path from 'node:path'
import type { Server, Socket } from 'socket.io'
import { z } from 'zod'
import type { Context } from '../services/context.js'
import type { RoadEvent } from '../services/events.js'
import { isActive, type ProgressRow } from '../services/jobs.js'
import { LiveSession, type LiveResult } from '../services/live-session.js'
import { samplesOf } from '../services/samples.js'
import type { SystemStatus } from '../services/system.js'
import { probe, readFrames } from '../services/video.js'
import { HttpError } from '../utils/errors.js'
import { log } from '../utils/log.js'
import { issuesText } from '../middleware/validate.js'

export type Reply = { ok: true; data?: unknown } | { ok: false; code: string; message: string }
type Ack = (r: Reply) => void

export interface ClientEvents {
  'live:start': (o: unknown, ack: Ack) => void
  'live:frame': (meta: unknown, jpeg: unknown, ack: () => void) => void
  'live:speed': (o: unknown, ack: Ack) => void
  'live:sensor': (reading: unknown) => void
  'live:pause': (ack: Ack) => void
  'live:resume': (ack: Ack) => void
  'live:turned': () => void
  'live:stop': (ack: Ack) => void
  'analysis:watch': (id: unknown) => void
  'analysis:unwatch': (id: unknown) => void
}
export interface ServerEvents {
  'live:result': (r: LiveResult, picture: Uint8Array | null) => void
  'live:events': (e: RoadEvent[]) => void
  'live:problem': (p: { code: string; message: string }) => void
  'live:source': (s: { state: 'connected' | 'ended' | 'failed'; detail: string }) => void
  'live:stopped': (s: { saved: string | null; reason: 'request' | 'taken' }) => void
  'analysis:update': (id: string, p: ProgressRow | null) => void
  system: (s: SystemStatus) => void
}
type Client = Socket<ClientEvents, ServerEvents>
export type LiveServer = Server<ClientEvents, ServerEvents>

const MB = 1 << 20
const speedMode = z.enum(['none', 'manual', 'sensor'])
const Start = z.object({
  client: z.string().min(1).max(64),                 // stays the same when one page reconnects
  source: z.enum(['device', 'recording']),           // this browser's camera, or installed test footage
  sample: z.string().max(60).default(''),
  max_hz: z.number().min(0.2).max(30).default(10),
  detail: z.enum(['full', 'fast']).default('fast'),
  record: z.boolean().default(false),                // keep every analysed picture
  history: z.boolean().default(true),                // keep a summary, events and occasional readings, no pictures
  speed_mode: speedMode.default('none'),
  speed_kmh: z.number().min(0).max(200).nullable().default(null),
})
const Speed = z.object({ mode: speedMode, speed_kmh: z.number().min(0).max(200).nullable().default(null) })
const Sensor = z.object({ kmh: z.number().min(0).max(300).nullable(), accuracy_m: z.number().min(0).nullable().default(null) })
const Meta = z.object({ seq: z.number().int().min(0), captured_at: z.iso.datetime() })

interface Running { client: string; socket: Client; session: LiveSession; source: 'device' | 'recording'; playback: AbortController | null; ending: Promise<string | null> | null }

export class LiveHub {
  private running: Running | null = null
  private starting = false

  constructor(private readonly ctx: Context) {}

  get active(): { source: string; paused: boolean; analysed_fps: number | null; latency_ms: number | null; received: number; skipped: number; failed: number } | null {
    const r = this.running
    if (!r) return null
    const m = r.session.metrics()
    return { source: r.source, paused: r.session.paused, analysed_fps: m.analysed_fps, latency_ms: m.spread.total?.p50 ?? null, received: m.received, skipped: m.skipped, failed: m.failed }
  }

  attach(socket: Client): void {
    const mine = (): Running | null => (this.running?.socket === socket && !this.running.ending ? this.running : null)
    const guarded = (ack: unknown, work: () => Promise<unknown> | unknown): void => {
      const reply = typeof ack === 'function' ? (ack as Ack) : () => undefined
      void (async () => work())().then((data) => reply({ ok: true, data }), (e: unknown) => {
        if (e instanceof HttpError) return reply({ ok: false, code: String(e.status), message: e.message })
        if (e instanceof z.ZodError) return reply({ ok: false, code: 'invalid', message: issuesText(e) })
        log.error('live command failed', e)
        reply({ ok: false, code: 'internal', message: 'Internal error. See the server log.' })
      })
    }
    socket.on('live:start', (o, ack) => guarded(ack, () => this.start(socket, Start.parse(o))))
    socket.on('live:frame', (meta, jpeg, ack) => {
      const done = typeof ack === 'function' ? ack : () => undefined
      const r = mine(), m = Meta.safeParse(meta)
      if (!r || r.source !== 'device' || !m.success || !(jpeg instanceof Uint8Array) || jpeg.length < 4 || jpeg.length > 4 * MB) return done()
      void r.session.push({ seq: m.data.seq, capturedAt: m.data.captured_at, source: { kind: 'encoded', data: jpeg } }).then(done)
    })
    socket.on('live:speed', (o, ack) => guarded(ack, () => { const s = Speed.parse(o); mine()?.session.setSpeed(s.mode, s.speed_kmh) }))
    socket.on('live:sensor', (v) => { const r = Sensor.safeParse(v); if (r.success) mine()?.session.sensor.put(r.data.kmh, r.data.accuracy_m) })
    socket.on('live:pause', (ack) => guarded(ack, () => { mine()?.session.pause(true) }))
    socket.on('live:resume', (ack) => guarded(ack, () => { mine()?.session.pause(false) }))
    socket.on('live:turned', () => mine()?.session.restartEstimate())
    socket.on('live:stop', (ack) => guarded(ack, async () => { const r = mine(); return { saved: r ? await this.end(r) : null } }))
    socket.on('disconnect', () => { const r = mine(); if (r) void this.end(r) })
  }

  private async start(socket: Client, o: z.infer<typeof Start>): Promise<unknown> {
    const old = this.running
    if (this.starting || (old && old.client !== o.client)) throw new HttpError(409, 'Monitoring is already running in another window or on another device.')
    this.starting = true
    try {
      if (old) { // the same page is back after a dropped connection
        const saved = await this.end(old)
        if (old.socket !== socket) old.socket.emit('live:stopped', { saved, reason: 'taken' })
      }
      const settings = { ...this.ctx.settings(), detail: o.detail }
      const sample = o.source === 'recording' ? (await samplesOf(this.ctx.env)).find((s) => s.key === o.sample) : null
      if (sample === undefined) throw new HttpError(404, 'That test recording is not installed.')
      if (sample?.settings) Object.assign(settings, sample.settings)
      const label = sample ? `Test session, ${sample.title}` : 'Live session, device camera'
      // without a database there is no history; monitoring itself does not need one
      const recorder = (o.record || o.history) && this.ctx.store.connected ? await this.ctx.jobs.record(label, settings, o.speed_mode, o.record) : null
      const session = new LiveSession(this.ctx.engine, settings, {
        result: (r, picture) => socket.emit('live:result', r, picture),
        events: (e) => { if (e.length) socket.emit('live:events', e) },
        problem: (code, message) => socket.emit('live:problem', { code, message }),
      }, { maxHz: o.max_hz, pictures: sample !== null, recorder, sharedSensor: this.ctx.sensor })
      session.setSpeed(o.speed_mode, o.speed_kmh)
      const r: Running = { client: o.client, socket, session, source: o.source, playback: null, ending: null }
      this.running = r
      if (!socket.connected) { await this.end(r); return null }
      if (sample) {
        r.playback = new AbortController()
        void this.play(r, path.join(this.ctx.env.SAMPLES_DIR, sample.file), r.playback.signal)
      }
      return { recording: o.record && recorder !== null, history: recorder !== null, calibrated_camera: settings.camera_calibrated, detail: o.detail }
    } finally { this.starting = false }
  }

  /** Feeds a recording at its own speed. Only for the labelled test mode. */
  private async play(r: Running, file: string, signal: AbortSignal): Promise<void> {
    const tell = (state: 'connected' | 'ended' | 'failed', detail: string): void => { if (!signal.aborted) r.socket.emit('live:source', { state, detail }) }
    try {
      const info = await probe(file, this.ctx.env.MAX_VIDEO_SECONDS)
      tell('connected', 'Test recording')
      for await (const f of readFrames(file, { info, rate: 10, maxSide: 1280, realtime: true, signal })) {
        void r.session.push({ seq: f.index, capturedAt: new Date().toISOString(), source: { kind: 'bgr', data: f.data, width: f.width, height: f.height } })
      }
      if (signal.aborted) return
      r.session.report([...r.session.events.closeAll(r.session.now()), r.session.events.system('notice', 'Recording finished', 'The test recording reached its end.')])
      tell('ended', 'The test recording reached its end.')
    } catch (e) {
      if (signal.aborted) return
      log.error('test recording failed', e)
      tell('failed', e instanceof Error ? e.message : 'The recording could not be read.')
    }
  }

  /** Stops a session once, however many callers ask. */
  private end(r: Running): Promise<string | null> {
    r.ending ??= (async () => {
      r.playback?.abort()
      r.session.report(r.session.events.closeAll(r.session.now()))
      try { return await r.session.close() } finally { if (this.running === r) this.running = null }
    })()
    return r.ending
  }

  async close(): Promise<void> { if (this.running) await this.end(this.running) }
}

/** Progress of one analysis, pushed when it changes and at most five times a second. */
export function attachProgress(ctx: Context, socket: Client): void {
  const watching = new Map<string, () => void>()
  const drop = (id: string): void => { watching.get(id)?.(); watching.delete(id) }
  socket.on('analysis:unwatch', (id) => { if (typeof id === 'string') drop(id) })
  socket.on('disconnect', () => { for (const id of [...watching.keys()]) drop(id) })
  socket.on('analysis:watch', (id) => {
    if (typeof id !== 'string' || !/^[0-9a-f]{32}$/.test(id) || watching.has(id) || watching.size >= 8) return
    let timer: NodeJS.Timeout | null = null
    const send = async (): Promise<void> => {
      timer = null
      const p = await ctx.jobs.progress(id).catch(() => undefined)
      if (p === undefined) return // the database is away: say nothing rather than "gone"
      socket.emit('analysis:update', id, p)
      if (!p || !isActive(p.status)) drop(id)
    }
    const changed = (which: string): void => { if (which === id) timer ??= setTimeout(() => void send(), 200) }
    ctx.jobs.on('change', changed)
    watching.set(id, () => { ctx.jobs.off('change', changed); if (timer) clearTimeout(timer) })
    void send()
  })
}
