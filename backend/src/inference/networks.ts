/** ONNX Runtime adapters, CPU only. Each checks the file's tensors before first use and returns plain arrays. */
import { existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import * as ort from 'onnxruntime-node'
import { clip, roundEven } from '../utils/numbers.js'
import type { Detection, RoadMasks } from '../vision/clear-distance.js'
import { resizeGrid, resizeImage, type Grid, type Image } from '../vision/cv.js'
import { MODELS, specOf, verify, type ModelKey } from './registry.js'

const MEAN = [0.485, 0.456, 0.406] as const, STD = [0.229, 0.224, 0.225] as const

type Dim = number | null // null: any size
export interface Contract { input: string; inputShape: Dim[]; outputs: Record<string, Dim[]> }
export interface TensorInfo { name: string; isTensor: boolean; type?: string; shape?: ReadonlyArray<number | string> }

const OBJECTS: Contract = { input: 'images', inputShape: [1, 3, 416, 416], outputs: { output: [1, 3549, 85] } }
export const CONTRACTS: Record<ModelKey, Contract> = {
  road: { input: 'images', inputShape: [1, 3, 320, 320], outputs: { det_out: [1, 6300, 6], drive_area_seg: [1, 2, 320, 320], lane_line_seg: [1, 2, 320, 320] } },
  road_fast: { input: 'images', inputShape: [1, 3, null, null], outputs: { drive_area_seg: [1, 2, null, null], lane_line_seg: [1, 2, null, null] } },
  objects: OBJECTS,
  objects_fast: { input: 'images', inputShape: [1, 3, null, null], outputs: { output: [1, null, 85] } },
  depth: { input: 'pixel_values', inputShape: [null, 3, null, null], outputs: { predicted_depth: [null, null, null] } },
}

/** Compares a loaded model with what this code expects. Returns the first mismatch, or null. */
export function contractError(c: Contract, inputs: readonly TensorInfo[], outputs: readonly TensorInfo[]): string | null {
  const check = (name: string, want: Dim[], list: readonly TensorInfo[]): string | null => {
    const m = list.find((x) => x.name === name)
    if (!m?.isTensor || !m.shape) return `tensor "${name}" is missing`
    if (m.type !== 'float32') return `tensor "${name}" is ${m.type}, expected float32`
    const ok = m.shape.length === want.length && m.shape.every((d, i) => want[i] === null || d === want[i])
    return ok ? null : `tensor "${name}" has shape [${m.shape.join(', ')}], expected [${want.map((d) => d ?? 'any').join(', ')}]`
  }
  for (const [name, shape, list] of [[c.input, c.inputShape, inputs] as const, ...Object.entries(c.outputs).map(([n, s]) => [n, s, outputs] as const)]) {
    const bad = check(name, shape, list)
    if (bad) return bad
  }
  return null
}

type Outputs = Record<string, ort.Tensor | undefined>

/** Half the logical processors: more threads than cores only adds waiting. */
export const defaultThreads = (): number => clip(Math.ceil(os.availableParallelism() / 2), 1, 4)

export class Network {
  private constructor(readonly key: ModelKey, private readonly s: ort.InferenceSession) {}

  static async load(key: ModelKey, dir: string, threads: number): Promise<Network> {
    const file = await verify(key, dir)
    const s = await ort.InferenceSession.create(file, {
      executionProviders: ['cpu'], graphOptimizationLevel: 'all', intraOpNumThreads: threads || defaultThreads(), interOpNumThreads: 1, executionMode: 'sequential',
    })
    const bad = contractError(CONTRACTS[key], s.inputMetadata as readonly TensorInfo[], s.outputMetadata as readonly TensorInfo[])
    if (bad) {
      await s.release()
      throw new Error(`${specOf(key).file}: ${bad}`)
    }
    return new Network(key, s)
  }

  async run(data: Float32Array, dims: number[]): Promise<Outputs> {
    return this.s.run({ [CONTRACTS[this.key].input]: new ort.Tensor('float32', data, dims) })
  }
}

function floats(t: ort.Tensor | undefined): Float32Array {
  if (!t || !(t.data instanceof Float32Array)) throw new Error('the model returned no float output')
  return t.data
}

/** Scales the image into the top-left of a width x height canvas filled with grey. */
function letterbox(img: Image, width: number, height: number): { img: Image; r: number; w: number; h: number } {
  const r = Math.min(width / img.width, height / img.height)
  const w = Math.max(1, roundEven(img.width * r)), h = Math.max(1, roundEven(img.height * r))
  const small = resizeImage(img, w, h, r < 1 ? 'area' : 'linear')
  if (w === width && h === height) return { img: small, r, w, h }
  const data = new Uint8Array(width * height * 3).fill(114)
  for (let y = 0; y < h; y++) data.set(small.data.subarray(y * w * 3, (y + 1) * w * 3), y * width * 3)
  return { img: { data, width, height }, r, w, h }
}

/** BGR bytes to normalised RGB planes. */
function normalised(img: Image): Float32Array {
  const n = img.width * img.height, out = new Float32Array(3 * n)
  for (let c = 0; c < 3; c++) {
    const m = MEAN[c]!, s = 1 / STD[c]!
    for (let i = 0, at = c * n; i < n; i++) out[at + i] = (img.data[i * 3 + 2 - c]! / 255 - m) * s
  }
  return out
}

/**
 * Foreground probability of a two-class head, cropped to the picture. The published network applies a softmax on top
 * of two sigmoids, which confines the share to [0.27, 0.73]; the log-odds recover the sigmoid difference.
 */
function foreground(t: ort.Tensor | undefined, w: number, h: number): Grid {
  const d = floats(t), W = t!.dims[3]!, n = W * t!.dims[2]!
  const data = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * W + x, a = d[i]!, b = d[n + i]!
      const p = clip(b / Math.max(a + b, 1e-6), 1e-3, 1 - 1e-3)
      data[y * w + x] = clip((Math.log(p / (1 - p)) + 1) / 2, 0, 1)
    }
  }
  return { data, width: w, height: h }
}

/** Keeps the best of overlapping boxes. */
export function suppress(found: readonly Detection[], iou: number): Detection[] {
  const out: Detection[] = []
  for (const d of [...found].sort((a, b) => b.score - a.score)) {
    const [ax, ay, aX, aY] = d.box
    const clash = out.some(({ box: [bx, by, bX, bY] }) => {
      const w = Math.min(aX, bX) - Math.max(ax, bx), h = Math.min(aY, bY) - Math.max(ay, by)
      if (w <= 0 || h <= 0) return false
      return (w * h) / ((aX - ax) * (aY - ay) + (bX - bx) * (bY - by) - w * h) > iou
    })
    if (!clash) out.push(d)
  }
  return out
}

const centred = (cx: number, cy: number, w: number, h: number): Detection['box'] => [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2]

const SIDE = 320

async function roadPass(net: Network, img: Image, square: boolean): Promise<{ road: Grid; lane: Grid; det: Float32Array | null; r: number }> {
  const k = SIDE / Math.max(img.width, img.height)
  const up = (x: number): number => Math.ceil(roundEven(x * k) / 32) * 32
  const b = square ? letterbox(img, SIDE, SIDE) : letterbox(img, up(img.width), up(img.height))
  const o = await net.run(normalised(b.img), [1, 3, b.img.height, b.img.width])
  return { road: foreground(o['drive_area_seg'], b.w, b.h), lane: foreground(o['lane_line_seg'], b.w, b.h), det: o['det_out'] ? floats(o['det_out']) : null, r: b.r }
}

function crop(img: Image, x0: number, y0: number, side: number): Image {
  const data = new Uint8Array(side * side * 3)
  for (let y = 0; y < side; y++) {
    const from = ((y0 + y) * img.width + x0) * 3
    data.set(img.data.subarray(from, from + side * 3), y * side * 3)
  }
  return { data, width: side, height: side }
}

/**
 * Road and lane masks. The full network looks twice: the whole frame, then a close-up around the horizon, because
 * range error grows with the square of distance. The fast network looks once, at the shape of the frame.
 */
export async function segmentRoad(net: Network, img: Image, horizon: number, twice: boolean): Promise<RoadMasks> {
  const { width: W, height: H } = img
  const scale = Math.max(1, W / 960)
  const gw = roundEven(W / scale), gh = roundEven(H / scale)
  const a = await roadPass(net, img, net.key === 'road')
  const road = resizeGrid(a.road, gw, gh), lane = resizeGrid(a.lane, gw, gh)
  if (twice) {
    const side = Math.trunc(Math.min(H, W, Math.max(SIDE, 0.36 * W)))
    const x0 = (W - side) >> 1, y0 = Math.trunc(clip(horizon - 0.4 * side, 0, H - side))
    const far = await roadPass(net, crop(img, x0, y0, side), true)
    const top = roundEven(y0 / scale), left = roundEven(x0 / scale)
    const n = Math.min(roundEven(side / scale), gh - top), m = Math.min(roundEven(side / scale), gw - left)
    for (const [full, part] of [[road, far.road], [lane, far.lane]] as const) {
      const p = resizeGrid(part, m, n)
      for (let y = 0; y < n; y++) full.data.set(p.data.subarray(y * m, (y + 1) * m), (top + y) * gw + left)
    }
  }
  const vehicles: Detection[] = []
  for (let i = 0, d = a.det; d && i < d.length; i += 6) {
    const score = d[i + 4]! * d[i + 5]!
    if (score > 0.35) vehicles.push({ label: 'vehicle', score, box: centred(d[i]! / a.r, d[i + 1]! / a.r, d[i + 2]! / a.r, d[i + 3]! / a.r) })
  }
  return { road, lane, scale, vehicles: suppress(vehicles, 0.45) }
}

/** The COCO classes that matter on a road. */
const LABELS: ReadonlyMap<number, string> = new Map([[0, 'person'], [1, 'bicycle'], [2, 'car'], [3, 'motorcycle'], [5, 'bus'], [7, 'truck'],
  [15, 'cat'], [16, 'dog'], [17, 'horse'], [18, 'sheep'], [19, 'cow'], [20, 'elephant']])

export async function detectObjects(net: Network, img: Image, threshold = 0.35): Promise<Detection[]> {
  const side = 416, fit = side / Math.max(img.width, img.height)
  const up = (x: number): number => (net.key === 'objects' ? side : Math.ceil(roundEven(x * fit) / 32) * 32)
  const b = letterbox(img, up(img.width), up(img.height))
  const { width: W, height: H } = b.img, n = W * H
  const x = new Float32Array(3 * n)
  for (let c = 0; c < 3; c++) for (let i = 0; i < n; i++) x[c * n + i] = b.img.data[i * 3 + c]!
  const o = floats((await net.run(x, [1, 3, H, W]))['output'])
  const found: Detection[] = []
  let row = 0
  for (const stride of [8, 16, 32]) {
    const k = stride / b.r
    for (let gy = 0; gy < H / stride; gy++) {
      for (let gx = 0; gx < W / stride; gx++, row += 85) {
        let score = 0, label = ''
        for (const [id, name] of LABELS) {
          const s = o[row + 4]! * o[row + 5 + id]!
          if (s > score) { score = s; label = name }
        }
        if (score > threshold) found.push({ label, score, box: centred((o[row]! + gx) * k, (o[row + 1]! + gy) * k, Math.exp(o[row + 2]!) * k, Math.exp(o[row + 3]!) * k) })
      }
    }
  }
  return suppress(found, 0.45)
}

/** Affine-invariant inverse depth, arbitrary scale, larger is nearer. */
export async function estimateDepth(net: Network, img: Image): Promise<Grid> {
  const k = 252 / Math.min(img.width, img.height)
  const h = 14 * roundEven((img.height * k) / 14), w = 14 * Math.min(roundEven((img.width * k) / 14), 36)
  const o = (await net.run(normalised(resizeImage(img, w, h, 'area')), [1, 3, h, w]))['predicted_depth']
  return { data: Float32Array.from(floats(o)), width: o!.dims[2]!, height: o!.dims[1]! }
}

export interface ModelStatus {
  key: ModelKey; file: string; license: string; trained_on: string; role: string; caveat: string; required: boolean
  state: 'loaded' | 'ready' | 'not downloaded' | 'error'; error: string | null
}

/** A model file is missing, damaged or has the wrong tensors. */
export class ModelError extends Error { override name = 'ModelError' }

/** Loads models when first needed. Failures are recorded and reported, never hidden. */
export class ModelStore {
  private readonly loaded = new Map<ModelKey, Network>()
  private readonly errors = new Map<ModelKey, string>()

  constructor(private readonly dir: string, private readonly threads: number, private readonly changed: () => void = () => undefined) {}

  async get(key: ModelKey): Promise<Network> {
    const have = this.loaded.get(key)
    if (have) return have
    try {
      const n = await Network.load(key, this.dir, this.threads)
      this.loaded.set(key, n)
      this.errors.delete(key)
      this.changed()
      return n
    } catch (e) {
      this.errors.set(key, (e as Error).message)
      this.changed()
      throw new ModelError(`A model is unavailable. ${(e as Error).message}`)
    }
  }

  status(): ModelStatus[] {
    return MODELS.map((m) => ({
      key: m.key, file: m.file, license: m.license, trained_on: m.trained_on, role: m.role, caveat: m.caveat, required: m.required,
      error: this.errors.get(m.key) ?? null,
      state: this.loaded.has(m.key) ? 'loaded' : this.errors.has(m.key) ? 'error' : existsSync(path.join(this.dir, m.file)) ? 'ready' : 'not downloaded',
    }))
  }
}
