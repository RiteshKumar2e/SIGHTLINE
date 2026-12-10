/**
 * Road curvature and horizon from lane lines or road edges.
 *
 * On the ground plane each line i follows x = a_i + b z + kappa z^2 / 2. Heading b and curvature kappa are shared by
 * all lines, offsets a_i are not. Solved by Huber-reweighted least squares.
 */
import { fitLine, mean, median, radians, solve, span } from '../utils/numbers.js'
import type { Camera } from './camera.js'
import { components, type Mask } from './cv.js'

const Z_MIN = 5, Z_MAX = 45

export interface Path {
  kappa: number                 // 1/m, positive to the right
  rms: number                   // m, lateral residual
  extent: number                // m of road the fit covers
  source: 'lane lines' | 'road edges'
}

/** Lateral position of the vehicle path at distance z. The vehicle starts on its own path. */
export const pathX = (p: Path | null, z: number): number => (p ? 0.5 * p.kappa * z * z : 0)

type Segment = { u: number[]; v: number[] } // image px

export function laneSegments(lane: Mask, scale: number): Segment[] {
  const out: Segment[] = []
  for (const c of components(lane)) {
    if (c.area < 25) continue
    const sum = new Map<number, [number, number]>()
    for (const p of c.points) {
      const x = p % lane.width, y = (p - x) / lane.width
      const s = sum.get(y)
      if (s) { s[0] += x; s[1]++ } else sum.set(y, [x, 1])
    }
    const seg: Segment = { u: [], v: [] }
    for (const y of [...sum.keys()].sort((a, b) => a - b)) {
      const [x, n] = sum.get(y)!
      if (n >= 0.12 * lane.width) continue // horizontal marks such as stop lines
      seg.u.push((x / n + 0.5) * scale)
      seg.v.push((y + 0.5) * scale)
    }
    out.push(seg)
  }
  return out
}

function edgeSegments(road: Mask, scale: number): Segment[] {
  const left: Segment = { u: [], v: [] }, right: Segment = { u: [], v: [] }
  const w = road.width
  for (let r = 0; r < road.height; r++) {
    let first = -1, last = -1, n = 0
    for (let x = 0, i = r * w; x < w; x++, i++) if (road.data[i]) { if (first < 0) first = x; last = x; n++ }
    if (n < 4) continue
    const put = (s: Segment, x: number): void => { s.u.push((x + 0.5) * scale); s.v.push((r + 0.5) * scale) }
    if (first > 2) put(left, first)
    if (last < w - 3) put(right, last)
  }
  return [left, right].filter((s) => s.u.length >= 6)
}

function fit(segments: Segment[], cam: Camera, source: Path['source'], minExtent: number): Path | null {
  const x: number[] = [], z: number[] = [], id: number[] = []
  let k = 0
  for (const s of segments) {
    const zs: number[] = [], xs: number[] = []
    for (let i = 0; i < s.v.length; i++) {
      const rho = cam.rho(s.v[i]!)
      if (rho > 1 / Z_MAX && rho < 1 / Z_MIN) { zs.push(1 / rho); xs.push(cam.lateral(s.u[i]!, 1 / rho)) }
    }
    if (zs.length < 5 || span(zs) < 4 || xs.every((a) => Math.abs(a) > 12)) continue
    for (let i = 0; i < zs.length; i++) { x.push(xs[i]!); z.push(zs[i]!); id.push(k) }
    k++
  }
  if (!k || span(z) < minExtent) return null
  const n = x.length, p = k + 2
  const w0 = z.map((a) => 1 / a) // pixel noise grows with distance
  let w = w0.slice(), sol: number[] = []
  const predict = (i: number): number => sol[id[i]!]! + sol[k]! * z[i]! + sol[k + 1]! * 0.5 * z[i]! * z[i]!
  for (let it = 0; it < 12; it++) {
    const A = Array.from({ length: p }, () => new Array<number>(p).fill(0)), b = new Array<number>(p).fill(0)
    for (let i = 0; i < n; i++) {
      const ww = w[i]! * w[i]!
      const cols: [number, number][] = [[id[i]!, 1], [k, z[i]!], [k + 1, 0.5 * z[i]! * z[i]!]]
      for (const [r, vr] of cols) {
        b[r]! += ww * vr * x[i]!
        for (const [c, vc] of cols) A[r]![c]! += ww * vr * vc
      }
    }
    // light ridge on heading and curvature keeps short, near-straight fits stable
    A[k]![k]! += 0.5 ** 2
    A[k + 1]![k + 1]! += 8 ** 2
    sol = solve(A, b)
    const res = x.map((a, i) => Math.abs(predict(i) - a))
    const s = Math.max(median(res), 0.03)
    w = w0.map((a, i) => a * Math.sqrt(Math.min(1, (1.5 * s) / Math.max(res[i]!, 1e-9))))
  }
  let e = 0, sw = 0
  for (let i = 0; i < n; i++) { const ww = w[i]! ** 2; e += ww * (predict(i) - x[i]!) ** 2; sw += ww }
  const rms = Math.sqrt(e / sw)
  return rms > 0.8 || !Number.isFinite(sol[k + 1]!) ? null : { kappa: sol[k + 1]!, rms, extent: span(z), source }
}

/** Curvature from lane lines, falling back to road edges. Null when neither fits. */
export function estimatePath(road: Mask, lane: Segment[], scale: number, cam: Camera): Path | null {
  return fit(lane, cam, 'lane lines', 12) ?? fit(edgeSegments(road, scale), cam, 'road edges', 15)
}

/**
 * Row where the two lines bounding the vehicle's own lane converge. Only the nearest line on each side is used:
 * lines further out are often kerbs or merging lanes that are not parallel to the road.
 */
export function horizonFromLines(lane: Segment[], cam: Camera): number | null {
  type Line = { slope: number; intercept: number } // u = slope v + intercept
  let left: Line | null = null, right: Line | null = null
  const from = cam.horizon + 0.2 * (cam.height - cam.horizon)
  for (const s of lane) {
    const at = s.v.map((_, i) => i).filter((i) => s.v[i]! > from)
    const u = at.map((i) => s.u[i]!), v = at.map((i) => s.v[i]!)
    if (v.length < 8 || span(v) < 0.06 * cam.height) continue
    const l = fitLine(v, u)
    if (mean(v.map((a, i) => Math.abs(l.slope * a + l.intercept - u[i]!))) >= 0.006 * cam.width) continue
    if (l.slope < 0 && (!left || l.slope > left.slope)) left = l
    else if (l.slope > 0 && (!right || l.slope < right.slope)) right = l
  }
  if (!left || !right || right.slope - left.slope < 0.5) return null
  return (left.intercept - right.intercept) / (right.slope - left.slope)
}

/** Median-filtered horizon. Rejects values more than `maxDeg` from the configured row. */
export class HorizonTracker {
  private readonly rows: number[] = []
  private readonly maxPx: number

  constructor(private readonly base: Camera, private readonly window = 15, private readonly minSamples = 5, maxDeg = 4) {
    this.maxPx = base.f * Math.tan(radians(maxDeg))
  }

  update(row: number | null): { cam: Camera; source: string } {
    if (row !== null && Math.abs(row - this.base.horizon) <= this.maxPx) {
      this.rows.push(row)
      if (this.rows.length > this.window) this.rows.shift()
    }
    return this.rows.length >= this.minSamples
      ? { cam: this.base.withHorizon(median(this.rows)), source: 'lane convergence' }
      : { cam: this.base, source: 'configured' }
  }
}
