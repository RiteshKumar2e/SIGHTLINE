/** Model provenance, download and integrity checks. */
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync } from 'node:fs'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream } from 'node:stream/web'
import { freeSize } from './onnx-edit.js'

export type ModelKey = 'road' | 'road_fast' | 'objects' | 'objects_fast' | 'depth'

export interface ModelSpec {
  key: ModelKey
  file: string
  source: { file: string; url: string; sha256: string }        // the published file
  derive?: Record<string, (number | string)[]>                 // outputs kept in a smaller copy with a free input size
  license: string
  trained_on: string
  role: string
  caveat: string
  required: boolean
}

const YOLOP = {
  license: 'MIT', trained_on: 'BDD100K (United States)', required: true,
  caveat: 'Not trained on Indian roads. Unpaved shoulders and unmarked roads are outside its training set.',
}
const YOLOX = { license: 'Apache-2.0', trained_on: 'COCO 2017', required: true, caveat: 'COCO has no auto-rickshaw, tractor or cart class.' }
const RELEASE = 'https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0'

const YOLOP_FILE = { file: 'yolop-320-320.onnx', url: 'https://github.com/hustvl/YOLOP/raw/main/weights/yolop-320-320.onnx', sha256: '86d6e8b6dfdef195c061e9bcad82d9487bb5ee1ac4a1cf9a3dc4736657a07369' }
const TINY_FILE = { file: 'yolox_tiny.onnx', url: `${RELEASE}/yolox_tiny.onnx`, sha256: '427cc366d34e27ff7a03e2899b5e3671425c262ea2291f88bb942bc1cc70b0f7' }
const NANO_FILE = { file: 'yolox_nano.onnx', url: `${RELEASE}/yolox_nano.onnx`, sha256: 'c789161ed43c8269fcd4e67c67eeeb4e80c622da2eb296a20bc6007bd18a0b7d' }
const DEPTH_FILE = { file: 'depth_anything_v2_small_q.onnx', url: 'https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/main/onnx/model_quantized.onnx', sha256: 'fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d' }

export const MODELS: readonly ModelSpec[] = [
  { key: 'road', file: YOLOP_FILE.file, source: YOLOP_FILE, role: 'Drivable road, lane lines, vehicles. Full analysis', ...YOLOP },
  { key: 'road_fast', file: 'yolop_live.onnx', source: YOLOP_FILE, derive: { drive_area_seg: [1, 2, 'height', 'width'], lane_line_seg: [1, 2, 'height', 'width'] },
    role: 'Drivable road and lane lines. Fast analysis', ...YOLOP },
  { key: 'objects', file: TINY_FILE.file, source: TINY_FILE, role: 'People, animals, two-wheelers, vehicles. Full analysis', ...YOLOX },
  { key: 'objects_fast', file: 'yolox_nano_live.onnx', source: NANO_FILE, derive: { output: [1, 'cells', 85] }, role: 'People, animals, two-wheelers, vehicles. Fast analysis', ...YOLOX },
  { key: 'depth', file: DEPTH_FILE.file, source: DEPTH_FILE, license: 'Apache-2.0', trained_on: 'Synthetic images plus 62 M pseudo-labelled web images',
    role: 'Relative inverse depth, an optional cross-check', required: false,
    caveat: 'Output has no metric scale. It is aligned to the road plane and never reported as a measurement.' },
]

export const specOf = (key: ModelKey): ModelSpec => MODELS.find((m) => m.key === key)!

export async function sha256(file: string): Promise<string> {
  const h = createHash('sha256')
  await pipeline(createReadStream(file), h)
  return h.digest('hex')
}

/** Returns the path of a verified model file, or throws a sentence the user can act on. */
export async function verify(key: ModelKey, dir: string): Promise<string> {
  const m = specOf(key), file = path.join(dir, m.file)
  if (!existsSync(file)) throw new Error(`${m.file} is missing. Run "npm run models" in the backend folder.`)
  // a derived file is checked through its tensors when it loads
  if (!m.derive && (await sha256(file)) !== m.source.sha256) throw new Error(`${m.file} is damaged: its checksum does not match. Run "npm run models".`)
  return file
}

/** Downloads one model, and derives its live copy when it has one. A file that fails its checksum is never kept. */
export async function fetchModel(key: ModelKey, dir: string, log: (s: string) => void): Promise<void> {
  const m = specOf(key), { source } = m, file = path.join(dir, source.file)
  await mkdir(dir, { recursive: true })
  if (existsSync(file) && (await sha256(file)) === source.sha256) log(`${source.file}: present, checksum correct`)
  else {
    const part = `${file}.part`
    try {
      log(`${source.file}: downloading`)
      const r = await fetch(source.url)
      if (!r.ok || !r.body) throw new Error(`${source.file}: download failed with status ${r.status}`)
      await pipeline(Readable.fromWeb(r.body as ReadableStream), createWriteStream(part))
      if ((await sha256(part)) !== source.sha256) throw new Error(`${source.file}: checksum mismatch after download`)
      await rename(part, file)
      log(`${source.file}: ready`)
    } finally { await rm(part, { force: true }) }
  }
  if (m.derive) {
    await writeFile(path.join(dir, m.file), freeSize(await readFile(file), 'images', m.derive))
    log(`${m.file}: derived from ${source.file}`)
  }
}
