/**
 * Stopping distance and its inverse:  d(v) = v t + v^2 / (2 g (mu + G))
 *
 * G is the road gradient as a decimal, negative downhill. d is strictly increasing in v whenever mu + G > 0, so a
 * lower bound on distance becomes a bound on speed (docs/ALGORITHM.md).
 */
import { G } from '../../utils/numbers.js'
import { muAt, type Friction } from './friction.js'

export const V_MAX = 60 // m/s, search ceiling only

/** Deceleration in m/s^2. An uphill grade is not credited; downhill is always charged. */
export const effectiveDecel = (mu: number, grade: number): number => G * (mu + Math.min(grade, 0))

/** Metres needed to stop from v (m/s). Infinite when the tyres cannot hold the grade. */
export function stoppingDistance(v: number, t: number, f: Friction, grade = 0): number {
  if (!Number.isFinite(v) || v < 0) throw new RangeError('speed must be a finite, non-negative number')
  if (!Number.isFinite(t) || t <= 0) throw new RangeError('reaction time must be positive')
  const a = effectiveDecel(muAt(f, v), grade)
  if (a <= 0) return v === 0 ? 0 : Infinity
  return v * t + (v * v) / (2 * a)
}

/** Largest v (m/s) whose stopping distance plus margin fits in d. */
export function maxSpeedForDistance(d: number, t: number, f: Friction, grade = 0, margin = 0): number {
  if (Number.isNaN(d) || d < 0 || margin < 0) throw new RangeError('distance and margin must be non-negative numbers')
  const usable = d - margin
  if (usable <= 0) return 0
  if (f.mu !== null) {
    const a = effectiveDecel(f.mu, grade)
    if (a <= 0) return 0
    return usable === Infinity ? V_MAX : Math.min(V_MAX, -a * t + Math.sqrt((a * t) ** 2 + 2 * a * usable))
  }
  let lo = 0, hi = V_MAX // speed-dependent friction: bisection on a monotone function
  if (stoppingDistance(hi, t, f, grade) <= usable) return hi
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2
    if (stoppingDistance(mid, t, f, grade) <= usable) lo = mid
    else hi = mid
  }
  return lo
}

/** v = sqrt(g (e + f) / kappa), kappa in 1/m. */
export function maxSpeedForCurvature(kappa: number, lateralFriction: number, superelevation = 0): number {
  if (Number.isNaN(kappa)) throw new RangeError('curvature is NaN')
  const k = Math.abs(kappa)
  return k < 1e-9 ? V_MAX : Math.min(V_MAX, Math.sqrt((G * Math.max(lateralFriction + superelevation, 0)) / k))
}
