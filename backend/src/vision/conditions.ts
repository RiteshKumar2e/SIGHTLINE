/**
 * Image-condition cues from plain image statistics, and the daytime fog range. These are transparent rules, not a
 * trained weather classifier. Rain and wet surfaces are not inferred: the user declares the surface.
 */
import { clip, median, percentile, roundEven } from '../utils/numbers.js'
import type { Camera } from './camera.js'
import { resizeImage, toGray, type Image } from './cv.js'

export type Light = 'day' | 'dim' | 'night'

export interface Conditions {
  light: Light
  haze: boolean            // low contrast around the horizon
  fogRange: number | null  // m, meteorological visibility, daytime only
  sharpness: number
  horizonContrast: number
}

const mirror = (i: number, n: number): number => (n === 1 ? 0 : i < 0 ? -i : i >= n ? 2 * n - 2 - i : i)

/** Variance of the 4-neighbour Laplacian. Low values mean blur or a featureless image. */
function laplacianVariance(g: Image): number {
  const { data: d, width: w, height: h } = g
  let s = 0, s2 = 0
  for (let y = 0; y < h; y++) {
    const up = mirror(y - 1, h) * w, dn = mirror(y + 1, h) * w, at = y * w
    for (let x = 0; x < w; x++) {
      const v = d[up + x]! + d[dn + x]! + d[at + mirror(x - 1, w)]! + d[at + mirror(x + 1, w)]! - 4 * d[at + x]!
      s += v
      s2 += v * v
    }
  }
  const n = w * h
  return s2 / n - (s / n) ** 2
}

/** Mean absolute horizontal Sobel gradient of rows y0 to y1. */
function horizontalContrast(g: Image, y0: number, y1: number): number {
  const { data: d, width: w } = g, h = y1 - y0
  let s = 0
  for (let y = 0; y < h; y++) {
    const a = (y0 + mirror(y - 1, h)) * w, b = (y0 + y) * w, c = (y0 + mirror(y + 1, h)) * w
    for (let x = 0; x < w; x++) {
      const l = mirror(x - 1, w), r = mirror(x + 1, w)
      s += Math.abs(d[a + r]! - d[a + l]! + 2 * (d[b + r]! - d[b + l]!) + d[c + r]! - d[c + l]!)
    }
  }
  return s / (w * h) / 4
}

function smooth(p: number[], sigma: number): number[] {
  const r = roundEven(sigma * 8 + 1) >> 1
  const k = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)))
  const total = k.reduce((a, b) => a + b, 0)
  return p.map((_, i) => k.reduce((a, b, j) => a + b * p[clip(mirror(i + j - r, p.length), 0, p.length - 1)]!, 0) / total)
}

/**
 * Daytime fog visibility after Hautiere et al. (2006). With L(d) = L0 e^{-kd} + A (1 - e^{-kd}) and d proportional to
 * 1/(v - v_h), the road luminance profile has an inflection at v_i with k = 2 (v_i - v_h) / (f H). Visibility is
 * 3 / k at 5 % contrast. Null when the profile has no fog signature.
 */
export function fogVisibility(gray: Image, cam: Camera, scale: number): number | null {
  const h = gray.height, w = gray.width
  const vh = cam.horizon / scale
  const c = w >> 1, half = Math.max(4, w >> 4)
  const rows = Array.from({ length: h }, (_, y) => median(gray.data.subarray(y * w + c - half, y * w + c + half)))
  const prof = smooth(rows, Math.max(1.5, h / 120))
  const a = Math.trunc(Math.max(vh + 2, 0)), b = Math.trunc(Math.min(vh + 0.45 * h, h * 0.92))
  if (b - a < 12) return null
  // fog brightens upward, so the profile falls with the row below the horizon
  const grad: number[] = []
  for (let i = a; i < Math.min(b, h - 1); i++) grad.push(prof[i + 1]! - prof[i]!)
  const i = grad.indexOf(Math.min(...grad))
  if (prof[a]! - prof[b - 1]! < 25 || i === 0 || i === grad.length - 1 || grad[i]! > -0.35) return null
  // fog decays smoothly: most of the profile must fall monotonically
  if (grad.filter((g) => g < 0.15).length / grad.length < 0.85) return null
  const k = (2 * (a + i - vh)) / ((cam.f / scale) * cam.mountHeight)
  return k > 0 ? 3 / k : null
}

export function assess(img: Image, cam: Camera, declared: 'day' | 'night' | null = null): Conditions {
  const s = Math.max(1, img.width / 480)
  const gray = toGray(resizeImage(img, roundEven(img.width / s), roundEven(img.height / s), 'area'))
  const h = gray.height
  const luma = median(gray.data)
  const vh = Math.trunc(clip(cam.horizon / s, 0.15 * h, 0.85 * h))
  const contrast = horizontalContrast(gray, Math.trunc(Math.max(0, vh - 0.12 * h)), Math.trunc(Math.min(h, vh + 0.08 * h)))
  // a shaded road under a bright sky is dark in the median but is not night
  const above = gray.data.subarray(0, Math.max(vh, 4) * gray.width)
  const measured: Light = luma < 50 && percentile(above, 50) < 70 && percentile(above, 92) < 130 ? 'night' : luma < 75 ? 'dim' : 'day'
  // street lamps and auto-exposure defeat every brightness rule we tried, so a declaration wins
  const light = declared ?? measured
  const haze = light !== 'night' && contrast < 2.5
  return { light, haze, fogRange: haze ? fogVisibility(gray, cam, s) : null, sharpness: laplacianVariance(gray), horizonContrast: contrast }
}
