/** Aggregates over frames. Averages use valid frames only and are null when there are none. */
import type { FrameResult } from './types.js'

export interface Summary {
  frames: number; valid_frames: number; state_counts: Record<string, number>; risk_counts: Record<string, number>; limiting_counts: Record<string, number>
  min_recommended_kmh: number | null; median_recommended_kmh: number | null; median_lower_distance_m: number | null; median_ms: number | null; worst_seq: number | null
}

const ORDER = ['low', 'moderate', 'high', 'critical']
const middle = (xs: (number | null | undefined)[]): number | null => {
  const s = xs.filter((x): x is number => typeof x === 'number').sort((a, b) => a - b)
  return s[s.length >> 1] ?? null
}
const count = (xs: string[]): Record<string, number> => xs.reduce<Record<string, number>>((a, x) => ({ ...a, [x]: (a[x] ?? 0) + 1 }), {})

/** Keeps only what the summary needs, so a long recording does not stay in memory. */
export class Summariser {
  private readonly rows: { valid: boolean; state: string; risk: string; limiting: string; advice: number | null; lower: number | null; ms: number | undefined; excess: number }[] = []

  add(r: FrameResult): void {
    this.rows.push({
      valid: r.valid, state: r.state, risk: r.risk, limiting: r.limiting, advice: r.recommended_speed.value, lower: r.clear_distance.lower, ms: r.timings_ms['total'],
      excess: (r.speed.value ?? 0) - (r.recommended_speed.value ?? 0),
    })
  }

  get length(): number { return this.rows.length }

  /** `indexed`: whether every frame was kept, so that the worst one can be pointed at. */
  result(indexed = true): Summary {
    const valid = this.rows.filter((r) => r.valid)
    let worst: number | null = null
    this.rows.forEach((r, i) => {
      if (!ORDER.includes(r.risk)) return
      const w = worst === null ? null : this.rows[worst]!
      const gap = w ? ORDER.indexOf(r.risk) - ORDER.indexOf(w.risk) : 1
      if (gap > 0 || (gap === 0 && w && r.excess > w.excess)) worst = i
    })
    const advice = this.rows.map((r) => r.advice).filter((x): x is number => x !== null)
    return {
      frames: this.rows.length, valid_frames: valid.length, risk_counts: count(this.rows.map((r) => r.risk)), limiting_counts: count(valid.map((r) => r.limiting)),
      min_recommended_kmh: advice.length ? advice.reduce((a, b) => Math.min(a, b)) : null, median_recommended_kmh: middle(valid.map((r) => r.advice)),
      median_lower_distance_m: middle(valid.map((r) => r.lower)), median_ms: middle(this.rows.map((r) => r.ms)), worst_seq: indexed ? worst : null, state_counts: count(this.rows.map((r) => r.state)),
    }
  }
}
