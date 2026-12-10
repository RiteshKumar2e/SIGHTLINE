/** Decodes one frame, analyses it and, when asked, encodes it again. Runs inside the inference worker. */
import { writeFile } from 'node:fs/promises'
import sharp from 'sharp'
import type { EngineSettings } from '../config/settings.js'
import { Analyzer, type Perception } from '../services/analyzer.js'
import type { FrameResult, SpeedInput } from '../services/types.js'
import { roundEven } from '../utils/numbers.js'
import { resizeImage, type Image } from '../vision/cv.js'

sharp.cache(false)     // frames never repeat, so a cache only costs memory
sharp.concurrency(1)

export const MAX_SIDE = 1920
const MIN_SIDE = 200

export type FrameSource =
  | { kind: 'encoded'; data: Uint8Array }                          // JPEG, PNG or WebP
  | { kind: 'bgr'; data: Uint8Array; width: number; height: number } // decoded video

export interface FrameJob {
  stream: string            // frames of one stream share one analyser
  settings: EngineSettings
  source: FrameSource
  time: number              // seconds since the stream began
  index: number
  speed: SpeedInput
  fresh?: boolean           // forget what was learned from earlier frames
  saveTo?: string           // write the analysed picture here
  picture?: boolean         // return the analysed picture
}

export interface FrameOutcome { result: FrameResult; picture: Uint8Array | null }

/** The picture cannot be analysed. The message is shown to the user. */
export class ImageError extends Error { override name = 'ImageError' }

async function decode(data: Uint8Array): Promise<Image> {
  let raw
  try {
    raw = await sharp(data, { limitInputPixels: 50_000_000 }).rotate().toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true })
  } catch { throw new ImageError('The image could not be decoded.') }
  const { data: d, info } = raw
  if (info.channels !== 3) throw new ImageError('The image is not a colour picture.')
  for (let i = 0; i < d.length; i += 3) { const r = d[i]!; d[i] = d[i + 2]!; d[i + 2] = r }
  return { data: d, width: info.width, height: info.height }
}

const encode = (img: Image, quality: number): Promise<Buffer> => {
  const rgb = Buffer.allocUnsafe(img.data.length)
  for (let i = 0; i < rgb.length; i += 3) { rgb[i] = img.data[i + 2]!; rgb[i + 1] = img.data[i + 1]!; rgb[i + 2] = img.data[i]! }
  return sharp(rgb, { raw: { width: img.width, height: img.height, channels: 3 } }).jpeg({ quality }).toBuffer()
}

export class FrameProcessor {
  private readonly streams = new Map<string, { analyzer: Analyzer; settings: string }>()

  constructor(private readonly see: Perception) {}

  async run(job: FrameJob): Promise<FrameOutcome> {
    let img = job.source.kind === 'encoded' ? await decode(job.source.data) : job.source
    if (Math.min(img.width, img.height) < MIN_SIDE) throw new ImageError(`The image is smaller than ${MIN_SIDE} px on one side.`)
    const k = MAX_SIDE / Math.max(img.width, img.height)
    if (k < 1) img = resizeImage(img, roundEven(img.width * k), roundEven(img.height * k), 'area')

    const key = JSON.stringify(job.settings)
    let s = this.streams.get(job.stream)
    if (!s || job.fresh || s.settings !== key || s.analyzer.cam.width !== img.width || s.analyzer.cam.height !== img.height) {
      s = { analyzer: new Analyzer(this.see, job.settings, img.width, img.height), settings: key }
      this.streams.set(job.stream, s)
    }
    const result = await s.analyzer.frame(img, job.time, job.speed, job.index)
    if (job.saveTo) await writeFile(job.saveTo, await encode(img, 85))
    return { result, picture: job.picture ? await encode(img, 78) : null }
  }

  end(stream: string): void { this.streams.delete(stream) }
}
