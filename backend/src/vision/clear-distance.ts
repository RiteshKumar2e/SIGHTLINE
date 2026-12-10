/**
 * Clear distance: how far the vehicle's own corridor is visibly road and unobstructed. Independent cues each vote
 * for an obstruction at some inverse distance; the nearest wins. Adding a cue can only shorten the estimate.
 */
import { clip, fitLine, mean, median, span } from '../utils/numbers.js'
import type { Camera } from './camera.js'
import { resizeGrid, type Grid } from './cv.js'
import { pathX, type Path } from './curvature.js'

export const ROAD_THRESHOLD = 0.85 // chosen on development drives, middle of a flat region
export const CORRIDOR_HALF = 1.2   // m, half a car width plus 0.3 m
const NEAR_MAX = 14                // m, road must be found at least this close
const DEPTH_RATIO = 1.25           // alignment error on development drives stays within about 5 %
const GAP = 0.1                    // a break in the road longer than this share of distance is an end

export interface Detection { label: string; score: number; box: [number, number, number, number] } // x1 y1 x2 y2, image px
export interface RoadMasks { road: Grid; lane: Grid; scale: number; vehicles: Detection[] }        // scale: image px per mask px

export interface ClearDistance {
  rho: number | null                  // null: not estimable
  limitedBy: string
  cues: Record<string, number>        // cue -> inverse distance
  confidence: number                  // mean road probability over the accepted corridor
  endRow: number | null               // image px
  nearest: Detection | null
  reason: string
}

/** Left and right image columns of the vehicle corridor at an image row, and its distance. */
export function corridorAt(cam: Camera, path: Path | null, row: number): { lo: number; hi: number; z: number } {
  const z = 1 / Math.max(cam.rho(row), 1e-4)
  const x = pathX(path, z)
  return { lo: cam.col(x - CORRIDOR_HALF, z), hi: cam.col(x + CORRIDOR_HALF, z), z }
}

/** Scans the corridor outward from the vehicle. */
function roadEnd(m: RoadMasks, cam: Camera, path: Path | null): { rho: number | null; confidence: number; row: number | null; why: string } {
  const { width: gw, height: gh } = m.road
  const z: number[] = [], v: number[] = [], share: number[] = [], conf: number[] = []
  for (let r = gh - 1; r >= 0; r--) {
    const row = (r + 0.5) * m.scale
    if (cam.rho(row) <= 1 / 250) continue
    const c = corridorAt(cam, path, row)
    const a = Math.trunc(clip(c.lo / m.scale, 0, gw - 1)), b = Math.max(Math.trunc(clip(c.hi / m.scale, 1, gw)), a + 1)
    let n = 0, sum = 0
    for (let x = a; x < b; x++) {
      const p = Math.max(m.road.data[r * gw + x]!, m.lane.data[r * gw + x]!)
      if (p > ROAD_THRESHOLD) n++
      sum += p
    }
    z.push(c.z); v.push(row); share.push(n / (b - a)); conf.push(sum / (b - a))
  }
  if (z.length < 8) return { rho: null, confidence: 0, row: null, why: 'The horizon setting leaves no road area in the image.' }
  const free = share.map((s) => s >= 0.6)
  const start = free.findIndex((f, i) => f && z[i]! <= NEAR_MAX)
  if (start < 0) {
    const near = conf.filter((_, i) => z[i]! <= NEAR_MAX)
    return { rho: null, confidence: near.length ? mean(near) : 0, row: null, why: 'No road surface was recognised directly ahead of the vehicle.' }
  }
  let last = start
  for (let i = start; i < z.length; i++) {
    if (free[i]) last = i
    else if (z[i]! > z[last]! * (1 + GAP) && i - last >= 2) break
  }
  return { rho: cam.rho(v[last]! - 0.5 * m.scale), confidence: mean(conf.slice(start, last + 1)), row: v[last]!, why: '' }
}

/** Nearest detection whose ground contact lies in the corridor. */
function obstacle(found: readonly Detection[], cam: Camera, path: Path | null): { rho: number; who: Detection } | null {
  let best: { rho: number; who: Detection } | null = null
  for (const who of found) {
    const [x1, , x2, bottom] = who.box
    const y = Math.min(bottom, cam.height - 1)
    const rho = cam.rho(y)
    if (rho <= 1 / 250) continue
    const { lo, hi } = corridorAt(cam, path, y)
    const inset = 0.1 * (x2 - x1) // boxes are loose at the sides
    if (x2 - inset > lo && x1 + inset < hi && (!best || rho > best.rho)) best = { rho, who }
  }
  return best
}

/**
 * Cross-check from relative inverse depth. The network output is affine in true inverse depth, so it is aligned to
 * the flat road nearby (5 to 18 m) and extrapolated outward. Returns where the corridor first stands clearly nearer
 * than flat ground, and the grade-like deviation beyond 20 m.
 */
function depthCheck(depth: Grid, m: RoadMasks, cam: Camera, path: Path | null, rhoRoad: number): { stand: number | null; deviation: number | null } {
  const none = { stand: null, deviation: null }
  const { width: gw, height: gh } = m.road
  const d = resizeGrid(depth, gw, gh)
  const z: number[] = [], med: number[] = []
  for (let r = gh - 1; r >= 0; r--) {
    const row = (r + 0.5) * m.scale
    if (cam.rho(row) <= 1 / 80) continue
    const c = corridorAt(cam, path, row)
    const a = Math.trunc(clip(c.lo / m.scale, 0, gw - 2)), b = Math.trunc(clip(c.hi / m.scale, 1, gw - 1)) + 1
    z.push(c.z)
    med.push(median(d.data.subarray(r * gw + a, r * gw + b)))
  }
  if (z.length < 12) return none
  const rho = z.map((a) => 1 / a)
  const near = rho.map((_, i) => i).filter((i) => z[i]! > 5 && z[i]! < 18 && rho[i]! > rhoRoad)
  const rn = near.map((i) => rho[i]!), mn = near.map((i) => med[i]!)
  if (near.length < 10 || span(rn) < 0.03) return none
  const l = fitLine(rn, mn)
  if (!(l.slope > 0) || !(l.r >= 0.97)) return none
  const est = med.map((a) => (a - l.intercept) / l.slope)
  // a standing object keeps constant depth while the ground plane recedes
  const over = est.map((e, i) => z[i]! > 10 && e > DEPTH_RATIO * rho[i]!)
  const at = over.findIndex((_, i) => i + 3 < over.length && over[i] && over[i + 1] && over[i + 2] && over[i + 3])
  const far = est.filter((_, i) => z[i]! > 20 && z[i]! < 45 && rho[i]! > rhoRoad).length
  const dev = est.map((e, i) => e - rho[i]!).filter((_, i) => z[i]! > 20 && z[i]! < 45 && rho[i]! > rhoRoad)
  return { stand: at < 0 ? null : est[at]!, deviation: far >= 6 ? median(dev) : null }
}

export function clearDistance(m: RoadMasks, found: readonly Detection[], depth: Grid | null, cam: Camera, path: Path | null,
  optical: { range: number; label: string } | null): { cd: ClearDistance; deviation: number | null } {
  const end = roadEnd(m, cam, path)
  const obs = obstacle(found, cam, path)
  const cd: ClearDistance = { rho: null, limitedBy: 'none', cues: {}, confidence: end.confidence, endRow: null, nearest: null, reason: '' }
  if (end.rho === null) {
    // an obstacle right in front may hide the road, and is then the answer
    if (obs && obs.rho > 1 / 20) {
      Object.assign(cd, { rho: obs.rho, limitedBy: obs.who.label, nearest: obs.who, cues: { [obs.who.label]: obs.rho } })
      // no ground contact in view: a vehicle touching the bumper, or the driver's own arm
      if (obs.who.box[3] >= 0.985 * cam.height) cd.reason = 'Something covers the bottom of the view and no road is visible. Check the camera position.'
    } else cd.reason = end.why
    return { cd, deviation: null }
  }
  cd.cues['end of visible road'] = end.rho
  cd.endRow = end.row
  if (obs) { cd.cues[obs.who.label] = obs.rho; cd.nearest = obs.who }
  let deviation: number | null = null
  if (depth) {
    const c = depthCheck(depth, m, cam, path, end.rho)
    deviation = c.deviation
    if (c.stand !== null) cd.cues['raised object in depth map'] = c.stand
  }
  if (optical) cd.cues[optical.label] = 1 / optical.range
  const [label, rho] = Object.entries(cd.cues).reduce((a, b) => (b[1] > a[1] ? b : a))
  cd.limitedBy = label
  cd.rho = rho
  return { cd, deviation }
}
