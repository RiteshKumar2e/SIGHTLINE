/**
 * Follows detections from frame to frame, so one object stays one object. Each track predicts where its box should be
 * from its own recent motion, and the closest box of the same kind continues it.
 *
 * Tracks exist to count and to suppress repeats. They give no speed, no time to collision and no identity once an
 * object has been out of sight: at 2 to 5 analysed frames a second, a fast object can also start a new track.
 */
import type { Detection } from '../vision/clear-distance.js'

export interface TrackInfo { id: number; state: 'new' | 'tracked'; age_s: number; hits: number }
type Box = Detection['box']
interface Track { id: number; group: string; box: Box; v: Box; born: number; seen: number; hits: number }

const LOST_AFTER_S = 1.5
const groupOf = (label: string): string => (['car', 'truck', 'bus', 'vehicle'].includes(label) ? 'vehicle' : label)

export function overlap([ax, ay, aX, aY]: Box, [bx, by, bX, bY]: Box): number {
  const w = Math.min(aX, bX) - Math.max(ax, bx), h = Math.min(aY, bY) - Math.max(ay, by)
  return w <= 0 || h <= 0 ? 0 : (w * h) / ((aX - ax) * (aY - ay) + (bX - bx) * (bY - by) - w * h)
}

/** From 0, no match, to 2. Boxes that no longer overlap may still match when they are close and of similar size. */
function affinity(a: Box, b: Box): number {
  const iou = overlap(a, b)
  if (iou >= 0.2) return 1 + iou
  const ha = a[3] - a[1], hb = b[3] - b[1], size = Math.max(ha, hb, 1)
  const far = Math.hypot((a[0] + a[2] - b[0] - b[2]) / 2, (a[1] + a[3] - b[1] - b[3]) / 2) / size
  return far < 0.8 && Math.min(ha, hb) / size > 0.6 ? 1 - far : 0
}

/** Two networks can both report one vehicle. Keeps the more specific label. */
export function mergeDuplicates(found: readonly Detection[]): Detection[] {
  const named = found.filter((d) => d.label !== 'vehicle')
  return [...named, ...found.filter((d) => d.label === 'vehicle' && !named.some((n) => groupOf(n.label) === 'vehicle' && overlap(n.box, d.box) > 0.45))]
}

export class Tracker {
  private tracks: Track[] = []
  private count = 0

  /** Returns one entry per detection, in the same order. `t` is in seconds. */
  update(found: readonly Detection[], t: number): TrackInfo[] {
    this.tracks = this.tracks.filter((k) => t - k.seen <= LOST_AFTER_S && t >= k.seen)
    const pairs: { k: Track; i: number; score: number }[] = []
    for (const k of this.tracks) {
      const dt = t - k.seen, expected = k.box.map((x, j) => x + k.v[j]! * dt) as Box
      found.forEach((d, i) => {
        if (groupOf(d.label) !== k.group) return
        const score = Math.max(affinity(expected, d.box), 0.9 * affinity(k.box, d.box))
        if (score > 0) pairs.push({ k, i, score })
      })
    }
    const taken = new Set<Track>(), out: (Track | undefined)[] = new Array(found.length)
    for (const { k, i } of pairs.sort((a, b) => b.score - a.score)) {
      if (taken.has(k) || out[i]) continue
      const box = found[i]!.box, dt = Math.max(t - k.seen, 1e-3)
      k.v = box.map((x, j) => 0.5 * k.v[j]! + (0.5 * (x - k.box[j]!)) / dt) as Box
      Object.assign(k, { box, seen: t, hits: k.hits + 1 })
      taken.add(k)
      out[i] = k
    }
    return found.map((d, i) => {
      let k = out[i]
      if (!k) { k = { id: ++this.count, group: groupOf(d.label), box: d.box, v: [0, 0, 0, 0], born: t, seen: t, hits: 1 }; this.tracks.push(k) }
      return { id: k.id, state: k.hits > 1 ? 'tracked' : 'new', age_s: Math.round((t - k.born) * 10) / 10, hits: k.hits }
    })
  }

  /** Objects seen a moment ago and not in the latest frame. */
  lost(t: number): number { return this.tracks.filter((k) => k.seen < t).length }
}
