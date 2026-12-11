/** An in-process engine whose perception is under the test's control, and a server on a free port. */
import { execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import ffmpeg from 'ffmpeg-static'
import sharp from 'sharp'
import Database from 'better-sqlite3'
import { createApp, type App } from '../src/app.js'
import type { ResultSet, SqlClient, Statement } from '../src/database/client.js'
import { readEnv } from '../src/config/env.js'
import type { Engine, EngineState } from '../src/inference/engine.js'
import { ModelError } from '../src/inference/networks.js'
import { FrameProcessor } from '../src/inference/processor.js'
import type { Perception } from '../src/services/analyzer.js'
import { Camera } from '../src/vision/camera.js'
import type { Detection } from '../src/vision/clear-distance.js'
import type { Grid } from '../src/vision/cv.js'

/** A straight road that reaches `clear` metres on flat ground. */
export class FakeEyes implements Perception {
  objectsSeen: Detection[] = []
  broken = false
  delay = 0
  constructor(public clear = 60, public prob = 0.95) {}
  async road(img: { width: number; height: number }): Promise<{ road: Grid; lane: Grid; scale: number; vehicles: Detection[] }> {
    if (this.broken) throw new ModelError('A model is unavailable. test')
    if (this.delay) await new Promise((ok) => setTimeout(ok, this.delay))
    const { width: w, height: h } = img
    const cam = Camera.create({ width: w, height: h, hfovDeg: 70, mountHeight: 1.3 })
    const data = new Float32Array(w * h).fill(0.02)
    for (let v = 0; v < h && this.clear; v++) {
      const rho = cam.rho(v + 0.5)
      if (rho > 0 && 1 / rho <= this.clear) data.fill(this.prob, v * w + Math.max(0, Math.trunc(cam.col(-3.5, 1 / rho))), v * w + Math.min(w, Math.trunc(cam.col(3.5, 1 / rho))))
    }
    return { road: { data, width: w, height: h }, lane: { data: new Float32Array(w * h), width: w, height: h }, scale: 1, vehicles: [] }
  }
  async objects(): Promise<Detection[]> { return this.objectsSeen }
  async depth(): Promise<Grid> { throw new ModelError('no depth') }
}

export class LocalEngine implements Engine {
  private readonly p: FrameProcessor
  private last: Promise<unknown> = Promise.resolve()
  constructor(eyes: Perception) { this.p = new FrameProcessor(eyes) }
  analyse(job: Parameters<Engine['analyse']>[0]): ReturnType<Engine['analyse']> {
    const r = this.last.then(() => this.p.run(job))
    this.last = r.catch(() => undefined)
    return r
  }
  endStream(id: string): void { this.p.end(id) }
  state(): EngineState { return { ready: true, error: null, models: [], waiting: 0, frames: 0, last_frame: null } }
  async close(): Promise<void> { await this.last }
}

/** Textured daytime picture, so the image-quality gates pass. */
export async function scene(width = 640, height = 360): Promise<Buffer> {
  const d = Buffer.alloc(width * height * 3)
  let s = 1
  for (let i = 0; i < d.length; i += 3) {
    s = (s * 48271) % 2147483647
    const v = (i / 3 < (width * height) / 2 ? 170 : 120) + (s % 120) - 60
    d[i] = d[i + 1] = d[i + 2] = Math.min(255, Math.max(0, v))
  }
  return sharp(d, { raw: { width, height, channels: 3 } }).jpeg({ quality: 92 }).toBuffer()
}

export function video(file: string, seconds = 3, size = '640x360', extra: string[] = []): string {
  execFileSync(ffmpeg as unknown as string, ['-y', '-v', 'error', '-f', 'lavfi', '-i', `testsrc2=size=${size}:rate=10:duration=${seconds},noise=alls=60:allf=t`, '-pix_fmt', 'yuv420p', ...extra, file])
  return file
}

/**
 * Stands in for the remote database, in memory and in tests only. It runs the real SQL, so a broken statement or
 * constraint fails here too. It says nothing about the network or about Turso itself.
 */
export class TestDatabase implements SqlClient {
  private readonly db = new Database(':memory:')
  down: Error | null = null
  calls = 0
  constructor() { this.db.pragma('foreign_keys = ON') }
  private one({ sql, args = [] }: Statement): ResultSet {
    const q = this.db.prepare(sql)
    if (!q.reader) return { columns: [], rows: [], rowsAffected: q.run(...args).changes }
    return { columns: q.columns().map((c) => c.name), rows: q.all(...args) as Record<string, unknown>[], rowsAffected: 0 }
  }
  async execute(s: Statement): Promise<ResultSet> { this.calls++; if (this.down) throw this.down; return this.one(s) }
  async batch(list: Statement[]): Promise<ResultSet[]> { this.calls++; if (this.down) throw this.down; return this.db.transaction(() => list.map((s) => this.one(s)))() }
  close(): void { /* a remote database outlives the server */ }
}

export interface Running { app: App; url: string; dir: string; db: TestDatabase; stop(): Promise<void> }

export async function start(eyes: Perception, extra: Record<string, string> = {}, dir = mkdtempSync(path.join(os.tmpdir(), 'sightline-')), db = new TestDatabase()): Promise<Running> {
  const env = readEnv({ SIGHTLINE_DATA_DIR: dir, SIGHTLINE_SAMPLES_DIR: path.join(dir, 'samples'), SIGHTLINE_MAX_UPLOAD_MB: '8', ...extra })
  const app = createApp(env, new LocalEngine(eyes), null, async () => db)
  await app.connected
  await new Promise<void>((ok) => { app.http.listen(0, '127.0.0.1', ok) })
  return {
    app, dir, db, url: `http://127.0.0.1:${(app.http.address() as AddressInfo).port}`,
    stop: async () => { await app.close(); await rm(dir, { recursive: true, force: true, maxRetries: 5 }) },
  }
}
