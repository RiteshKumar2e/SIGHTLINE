/** Inference thread. It owns the models and OpenCV, so the API stays responsive while a frame is analysed. */
import { parentPort, workerData } from 'node:worker_threads'
import { perceptionFrom } from '../services/analyzer.js'
import { loadCv } from '../vision/cv.js'
import { ModelStore, type ModelStatus } from './networks.js'
import { FrameProcessor, type FrameJob, type FrameOutcome } from './processor.js'
import type { ModelKey } from './registry.js'

export interface WorkerConfig { modelDir: string; threads: number; preload: ModelKey[] }
export type ToWorker = { type: 'frame'; id: number; job: FrameJob } | { type: 'end'; stream: string }
export type FromWorker =
  | { type: 'state'; ready: boolean; error: string | null; models: ModelStatus[] }
  | { type: 'done'; id: number; outcome: FrameOutcome }
  | { type: 'failed'; id: number; name: string; message: string }

if (!parentPort) throw new Error('this file runs as a worker thread')
const port = parentPort
const config = workerData as WorkerConfig
const post = (m: FromWorker, transfer: ArrayBuffer[] = []): void => port.postMessage(m, transfer)

let ready = false, problem: string | null = null
const models = new ModelStore(config.modelDir, config.threads, () => report())
const report = (): void => post({ type: 'state', ready, error: problem, models: models.status() })
const processor = new FrameProcessor(perceptionFrom(models))
report()

const started = (async () => {
  await loadCv()
  try { for (const k of config.preload) await models.get(k) } catch (e) { problem = (e as Error).message }
  ready = true
  report()
})()

// One frame at a time: inference already uses every thread it was given.
let last: Promise<void> = started.catch((e: Error) => { problem = `Image processing could not start. ${e.message}`; report() })
port.on('message', (m: ToWorker) => {
  if (m.type === 'end') { last = last.then(() => processor.end(m.stream)); return }
  last = last.then(async () => {
    try {
      const outcome = await processor.run(m.job)
      if (problem && ready) { problem = null; report() }
      const own = outcome.picture ? Uint8Array.from(outcome.picture) : null // a pooled Buffer cannot be transferred
      post({ type: 'done', id: m.id, outcome: { result: outcome.result, picture: own } }, own ? [own.buffer] : [])
    } catch (e) {
      const { name, message, stack } = e as Error
      if (name !== 'ImageError' && name !== 'ModelError') console.error('frame failed:', stack)
      post({ type: 'failed', id: m.id, name, message })
    }
  })
})
