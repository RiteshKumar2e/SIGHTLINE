/** Main-thread side of the inference worker: scheduling, status and restart. */
import { Worker } from 'node:worker_threads'
import { log } from '../utils/log.js'
import type { ModelStatus } from './networks.js'
import { ModelError } from './networks.js'
import { ImageError, type FrameJob, type FrameOutcome } from './processor.js'
import type { FromWorker, ToWorker, WorkerConfig } from './worker.js'

export type Priority = 'live' | 'batch'
export interface EngineState { ready: boolean; error: string | null; models: ModelStatus[]; waiting: number; frames: number; last_frame: string | null }

const STUCK_MS = 90_000 // loading a model for the first time can take a while on a slow disk

export interface Engine {
  analyse(job: FrameJob, priority: Priority): Promise<FrameOutcome>
  endStream(stream: string): void
  state(): EngineState
  close(): Promise<void>
}

interface Pending { job: FrameJob; resolve: (o: FrameOutcome) => void; reject: (e: Error) => void }

/** Rebuilds an error that crossed the thread boundary. */
export const reviveError = (name: string, message: string): Error =>
  name === 'ModelError' ? new ModelError(message) : name === 'ImageError' ? new ImageError(message) : new Error(message)

export class WorkerEngine implements Engine {
  private worker: Worker | null = null
  private readonly queues: Record<Priority, Pending[]> = { live: [], batch: [] }
  private current: { id: number; p: Pending; timer: NodeJS.Timeout } | null = null
  private frames = 0
  private lastFrame: string | null = null
  private nextId = 1
  private closed = false
  private crashes = 0
  private info: { ready: boolean; error: string | null; models: ModelStatus[] } = { ready: false, error: null, models: [] }

  constructor(private readonly config: WorkerConfig) { this.start() }

  private start(): void {
    // Production runs compiled files. Development runs the TypeScript sources, and tsx has to be registered inside the
    // thread first: Node does not apply it to a worker's own entry file.
    const ts = import.meta.url.endsWith('.ts')
    const boot = !ts ? '' : `import(${JSON.stringify(import.meta.resolve('tsx/esm/api'))}).then((tsx) => { tsx.register(); return import(${JSON.stringify(new URL('./worker.ts', import.meta.url).href)}) })`
    const w = ts ? new Worker(boot, { eval: true, workerData: this.config }) : new Worker(new URL('./worker.js', import.meta.url), { workerData: this.config })
    this.worker = w
    w.on('message', (m: FromWorker) => this.receive(m))
    w.on('error', (e: Error) => log.error('inference thread failed', e))
    w.on('exit', (code) => {
      if (this.worker !== w || this.closed) return
      this.worker = null
      this.info = { ...this.info, ready: false, error: `The inference thread stopped (code ${code}) and is restarting.` }
      if (this.current) clearTimeout(this.current.timer)
      const lost = this.current?.p
      this.current = null
      lost?.reject(new Error('The inference thread stopped while analysing a frame.'))
      setTimeout(() => { if (!this.closed) { this.start(); this.next() } }, Math.min(30_000, 1000 * 2 ** this.crashes++))
    })
  }

  private receive(m: FromWorker): void {
    if (m.type === 'state') { this.info = { ready: m.ready, error: m.error, models: m.models }; return }
    if (this.current?.id !== m.id) return
    const { p, timer } = this.current
    clearTimeout(timer)
    this.current = null
    if (m.type === 'done') { this.crashes = 0; this.frames++; this.lastFrame = new Date().toISOString(); p.resolve(m.outcome) } else p.reject(reviveError(m.name, m.message))
    this.next()
  }

  /** Live frames go first. Only one frame is ever handed to the worker. */
  private next(): void {
    if (this.current || !this.worker) return
    const p = this.queues.live.shift() ?? this.queues.batch.shift()
    if (!p) return
    const w = this.worker
    const timer = setTimeout(() => { log.error('inference did not answer in time, restarting it'); void w.terminate() }, STUCK_MS).unref()
    this.current = { id: this.nextId++, p, timer }
    // copying is cheap next to inference, and the caller's buffer may belong to a shared pool
    this.worker.postMessage({ type: 'frame', id: this.current.id, job: p.job } satisfies ToWorker)
  }

  analyse(job: FrameJob, priority: Priority): Promise<FrameOutcome> {
    if (this.closed) return Promise.reject(new Error('The server is stopping.'))
    return new Promise((resolve, reject) => { this.queues[priority].push({ job, resolve, reject }); this.next() })
  }

  endStream(stream: string): void { this.worker?.postMessage({ type: 'end', stream } satisfies ToWorker) }

  state(): EngineState { return { ...this.info, waiting: this.queues.live.length + this.queues.batch.length + (this.current ? 1 : 0), frames: this.frames, last_frame: this.lastFrame } }

  async close(): Promise<void> {
    this.closed = true
    if (this.current) clearTimeout(this.current.timer)
    const stop = new Error('The server is stopping.')
    for (const p of [...this.queues.live.splice(0), ...this.queues.batch.splice(0), ...(this.current ? [this.current.p] : [])]) p.reject(stop)
    this.current = null
    await this.worker?.terminate()
    this.worker = null
  }
}
