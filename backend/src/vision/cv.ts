/**
 * The few OpenCV operations the pipeline needs, on plain typed arrays. OpenCV runs as WebAssembly, so no native
 * build or Python is involved. Every matrix is freed before a function returns.
 */
import type CV from '@techstark/opencv-js'
import { createRequire } from 'node:module'

type Cv = typeof CV
let cv: Cv | null = null

/** Loads the WebAssembly module once. Takes a few seconds on a slow laptop. */
export async function loadCv(): Promise<void> {
  if (cv) return
  const mod = createRequire(import.meta.url)('@techstark/opencv-js') as Cv & { onRuntimeInitialized?: () => void; then?: unknown }
  if (typeof mod.then === 'function') {
    cv = await (mod as unknown as Promise<Cv>)
  } else {
    if (!mod.Mat) await new Promise<void>((ok) => { mod.onRuntimeInitialized = ok })
    cv = mod
  }
}

function lib(): Cv {
  if (!cv) throw new Error('OpenCV is not loaded yet')
  return cv
}

export interface Image { data: Uint8Array; width: number; height: number } // BGR, 8 bit
export interface Mask { data: Uint8Array; width: number; height: number }  // 0 or 1
export interface Grid { data: Float32Array; width: number; height: number }

type Smooth = 'area' | 'linear'
const mode = (c: Cv, s: Smooth): number => (s === 'area' ? c.INTER_AREA : c.INTER_LINEAR)

export function resizeImage(img: Image, width: number, height: number, how: Smooth): Image {
  if (img.width === width && img.height === height) return img
  const c = lib()
  const a = new c.Mat(img.height, img.width, c.CV_8UC3), b = new c.Mat()
  try {
    a.data.set(img.data)
    c.resize(a, b, new c.Size(width, height), 0, 0, mode(c, how))
    return { data: new Uint8Array(b.data), width, height }
  } finally { a.delete(); b.delete() }
}

export function resizeGrid(g: Grid, width: number, height: number): Grid {
  if (g.width === width && g.height === height) return { ...g, data: g.data.slice() }
  const c = lib()
  const a = new c.Mat(g.height, g.width, c.CV_32FC1), b = new c.Mat()
  try {
    a.data32F.set(g.data)
    c.resize(a, b, new c.Size(width, height), 0, 0, c.INTER_LINEAR)
    return { data: new Float32Array(b.data32F), width, height }
  } finally { a.delete(); b.delete() }
}

export function toGray(img: Image): Image {
  const c = lib()
  const a = new c.Mat(img.height, img.width, c.CV_8UC3), b = new c.Mat()
  try {
    a.data.set(img.data)
    c.cvtColor(a, b, c.COLOR_BGR2GRAY)
    return { data: new Uint8Array(b.data), width: img.width, height: img.height }
  } finally { a.delete(); b.delete() }
}

/** Outer contours, largest first, simplified and scaled to image pixels. */
export function contours(m: Mask, scale: number, limit = 12, minArea = 20): number[][][] {
  const c = lib()
  const a = new c.Mat(m.height, m.width, c.CV_8UC1), tree = new c.Mat(), found = new c.MatVector()
  const out: { area: number; points: number[][] }[] = []
  try {
    a.data.set(m.data)
    c.findContours(a, found, tree, c.RETR_EXTERNAL, c.CHAIN_APPROX_SIMPLE)
    for (let i = 0; i < Number(found.size()); i++) {
      const one = found.get(i), poly = new c.Mat()
      const area = c.contourArea(one)
      if (area >= minArea) {
        c.approxPolyDP(one, poly, 1.2, true)
        const p = poly.data32S, points: number[][] = []
        for (let k = 0; k < p.length; k += 2) points.push([Math.round(p[k]! * scale), Math.round(p[k + 1]! * scale)])
        out.push({ area, points })
      }
      poly.delete()
      one.delete()
    }
  } finally { a.delete(); tree.delete(); found.delete() }
  return out.sort((x, y) => y.area - x.area).slice(0, limit).map((x) => x.points)
}

export interface Component { area: number; points: Int32Array } // flat list of pixel indices

/** 8-connected components. */
export function components(m: Mask): Component[] {
  const { width: w, height: h } = m
  const left = Uint8Array.from(m.data)
  const stack: number[] = [], out: Component[] = []
  for (let s = 0; s < left.length; s++) {
    if (!left[s]) continue
    const pts: number[] = []
    left[s] = 0
    stack.push(s)
    while (stack.length) {
      const p = stack.pop()!
      pts.push(p)
      const x = p % w, y = (p - x) / w
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy
        if (yy < 0 || yy >= h) continue
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx
          if (xx < 0 || xx >= w) continue
          const q = yy * w + xx
          if (left[q]) { left[q] = 0; stack.push(q) }
        }
      }
    }
    out.push({ area: pts.length, points: Int32Array.from(pts) })
  }
  return out
}

export function threshold(g: Grid, t: number): Mask {
  const data = new Uint8Array(g.data.length)
  for (let i = 0; i < data.length; i++) data[i] = g.data[i]! > t ? 1 : 0
  return { data, width: g.width, height: g.height }
}
