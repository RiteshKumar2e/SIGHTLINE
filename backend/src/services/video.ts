/** Video probing and decoding through FFmpeg, and speed logs. Uploaded files are treated as hostile input. */
import { spawn } from 'node:child_process'
import { open } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import ffmpegStatic from 'ffmpeg-static'
import type { VideoInfo } from '../database/store.js'
import { MAX_SIDE } from '../inference/processor.js'
import { interp } from '../utils/numbers.js'

export const ALLOWED = ['.avi', '.mkv', '.mov', '.mp4', '.webm']

/** The file cannot be analysed. The message is shown to the user. */
export class VideoError extends Error {}

const FFMPEG = (ffmpegStatic as unknown as string | null) ?? 'ffmpeg'
// only local files may be opened, so a crafted playlist cannot reach the network
const INPUT = ['-nostdin', '-hide_banner', '-protocol_whitelist', 'file,pipe']

/** Container signature check, so the extension alone is never trusted. */
export function looksLikeVideo(head: Buffer): boolean {
  return ['ftyp', 'moov', 'mdat', 'wide', 'free'].includes(head.toString('latin1', 4, 8)) || head.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) ||
    (head.toString('latin1', 0, 4) === 'RIFF' && head.toString('latin1', 8, 12) === 'AVI ')
}

function collect(args: string[], limitMs: number): Promise<{ code: number | null; err: string }> {
  return new Promise((resolve, reject) => {
    const p = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true })
    let err = ''
    const timer = setTimeout(() => p.kill(), limitMs)
    p.stderr.on('data', (b: Buffer) => { if (err.length < 100_000) err += b.toString() })
    p.on('error', (e) => { clearTimeout(timer); reject(e) })
    p.on('close', (code) => { clearTimeout(timer); resolve({ code, err }) })
  })
}

export async function probe(file: string, maxSeconds: number): Promise<VideoInfo> {
  const f = await open(file)
  const head = Buffer.alloc(16)
  const { bytesRead } = await f.read(head, 0, 16, 0).finally(() => f.close())
  if (!bytesRead) throw new VideoError('The file is empty.')
  if (!looksLikeVideo(head)) throw new VideoError('The file is not an MP4, MOV, AVI, MKV or WebM video.')
  // decoding one frame proves the file is usable and gives its size after rotation
  const { code, err } = await collect([...INPUT, '-i', file, '-map', '0:v:0', '-frames:v', '1', '-vf', 'showinfo', '-f', 'null', '-'], 60_000)
  const size = /\bs:(\d+)x(\d+)/.exec(err)
  if (code !== 0 || !size) throw new VideoError('The video could not be decoded. It may be corrupt or contain no frames.')
  const width = Number(size[1]), height = Number(size[2])
  const fps = Number(/Stream #.*Video:.*?([\d.]+) fps/.exec(err)?.[1] ?? /Stream #.*Video:.*?([\d.]+) tbr/.exec(err)?.[1])
  const d = /Duration: (\d+):(\d+):([\d.]+)/.exec(err)
  if (!(fps >= 1 && fps <= 240)) throw new VideoError('The video reports no usable frame rate.')
  if (Math.min(width, height) < 200) throw new VideoError('The video is smaller than 200 px on one side, which is too small to analyse.')
  if (!d) throw new VideoError('The video reports no duration. Convert it to MP4 and try again.')
  const duration = Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3])
  if (duration > maxSeconds) throw new VideoError(`The video is longer than the ${maxSeconds.toFixed(0)} second limit.`)
  return { width, height, fps, frames: Math.round(duration * fps), duration_s: duration }
}

export interface DecodedFrame { index: number; time: number; data: Buffer; width: number; height: number }

export interface ReadOptions {
  info: VideoInfo
  rate: number            // frames per second wanted
  start?: number
  end?: number | null
  maxSide?: number
  realtime?: boolean      // play at the recorded speed instead of as fast as possible
  signal?: AbortSignal
}

/** Yields decoded BGR frames at about the wanted rate. Reading slowly makes FFmpeg wait, so memory stays bounded. */
export async function* readFrames(file: string, o: ReadOptions): AsyncGenerator<DecodedFrame> {
  const start = o.start ?? 0
  const k = Math.min(1, (o.maxSide ?? MAX_SIDE) / Math.max(o.info.width, o.info.height))
  const width = Math.round(o.info.width * k), height = Math.round(o.info.height * k), size = width * height * 3
  // a frame is kept when it is due; register 0 of the expression holds the time the next one is due
  const select = `select='if(gte(t+0.000001,ld(0)),st(0,max(ld(0)+${1 / o.rate},t+0.000001))*0+1,0)'`
  const args = [...INPUT, ...(o.realtime ? ['-re'] : []), ...(start > 0 ? ['-ss', String(start)] : []), ...(o.end ? ['-t', String(Math.max(o.end - start, 0.001))] : []),
    '-i', file, '-map', '0:v:0', '-vf', `${select},showinfo${k < 1 ? `,scale=${width}:${height}:flags=area` : ''}`,
    '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'bgr24', 'pipe:1']
  const p = spawn(FFMPEG, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
  const stop = (): void => { p.kill() }
  o.signal?.addEventListener('abort', stop, { once: true })
  let failed: Error | null = null
  p.on('error', (e) => { failed = e })
  // FFmpeg prints the time of every frame it keeps, in order
  const times: number[] = []
  let arrived: () => void = () => undefined, closed = false
  createInterface({ input: p.stderr }).on('line', (l) => {
    const m = /pts_time:([\d.e+-]+)/.exec(l)
    if (m) { times.push(Number(m[1])); arrived() }
  }).on('close', () => { closed = true; arrived() })
  const nextTime = async (): Promise<number | undefined> => {
    while (!times.length && !closed) await new Promise<void>((ok) => { arrived = ok })
    return times.shift()
  }
  try {
    let parts: Buffer[] = [], have = 0
    for await (const chunk of p.stdout as AsyncIterable<Buffer>) {
      let rest = chunk
      while (have + rest.length >= size) {
        const take = size - have
        const data = Buffer.concat([...parts, rest.subarray(0, take)], size)
        rest = rest.subarray(take)
        parts = []
        have = 0
        const t = await nextTime()
        if (t === undefined || o.signal?.aborted) return
        yield { index: Math.round((t + start) * o.info.fps), time: t + start, data, width, height }
      }
      if (rest.length) { parts.push(rest); have += rest.length }
    }
    if (failed && !o.signal?.aborted) throw failed
  } finally {
    o.signal?.removeEventListener('abort', stop)
    p.kill()
  }
}

/** CSV with columns time_s,speed_kmh. Gaps stay gaps: nothing is extrapolated. */
export class SpeedLog {
  private static readonly MAX_GAP = 2 // s
  private readonly t: number[]
  private readonly v: number[]

  constructor(text: string) {
    const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim())
    const names = (lines[0] ?? '').split(',').map((s) => s.trim())
    const it = names.indexOf('time_s'), iv = names.indexOf('speed_kmh')
    const rows = lines.slice(1).map((l) => l.split(',').map((s) => (s.trim() === '' ? NaN : Number(s)))).map((c) => [c[it] ?? NaN, c[iv] ?? NaN] as const)
    if (it < 0 || iv < 0 || rows.some((r) => r.some(Number.isNaN))) throw new VideoError('The speed log must have numeric columns named time_s and speed_kmh.')
    if (!rows.length) throw new VideoError('The speed log has no rows.')
    if (rows.some(([t, v]) => !Number.isFinite(t) || !Number.isFinite(v) || v < 0 || v > 250)) throw new VideoError('The speed log contains values outside 0 to 250 km/h.')
    const s = [...rows].sort((a, b) => a[0] - b[0])
    this.t = s.map((r) => r[0])
    this.v = s.map((r) => r[1])
  }

  at(t: number): number | null {
    const i = this.t.findIndex((x) => x >= t - 1e-6)
    if (i >= 0 && Math.abs(this.t[i]! - t) < 1e-6) return this.v[i]!
    if (i <= 0 || this.t[i]! - this.t[i - 1]! > SpeedLog.MAX_GAP) return null
    return interp(t, this.t.slice(i - 1, i + 1), this.v.slice(i - 1, i + 1))
  }
}
