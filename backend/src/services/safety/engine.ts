/**
 * Safe-speed recommendation and risk state. The recommendation is the minimum of the speeds each constraint
 * permits, evaluated at the conservative end of that constraint's interval. There are no learned weights.
 */
import { msToKmh } from '../../utils/numbers.js'
import type { Margins } from './conformal.js'
import type { Friction } from './friction.js'
import { maxSpeedForCurvature, maxSpeedForDistance } from './stopping.js'

export type Risk = 'low' | 'moderate' | 'high' | 'critical' | 'insufficient'

const MODERATE_SHARE = 0.85 // above this share of the recommended speed, headroom is thin

export interface SafetyInputs {
  rho: number | null            // 1/m, inverse clear distance; null when perception could not produce it
  kappa: number | null          // 1/m
  mountHeight: number
  friction: Friction
  reactionTime: number
  grade: number
  marginM: number
  lateralFriction: number
  superelevation: number
  speedCap: number              // m/s
  capLabel: string
}

export interface SafetyResult {
  valid: boolean
  speed: number | null          // m/s, conservative recommendation
  point: number | null          // m/s, the same calculation without uncertainty margins
  dLower: number | null
  vSight: number | null
  vCurve: number | null
  limiting: string
  reasons: string[]
}

export function recommend(x: SafetyInputs, m: Margins): SafetyResult {
  if (x.rho === null || !Number.isFinite(x.rho) || x.rho < 0) {
    return { valid: false, speed: null, point: null, dLower: null, vSight: null, vCurve: null, limiting: 'none', reasons: ['Clear distance could not be estimated.'] }
  }
  const stop = (d: number): number => maxSpeedForDistance(d, x.reactionTime, x.friction, x.grade, x.marginM)
  const dLower = 1 / m.rhoUpper(x.rho, x.mountHeight)
  const vSight = stop(dLower)
  const pointOptions = [stop(x.rho === 0 ? Infinity : 1 / x.rho), x.speedCap]
  const options: [string, number][] = [['sight distance', vSight], [x.capLabel, x.speedCap]]
  const reasons: string[] = []
  let vCurve: number | null = null
  if (x.kappa === null || !Number.isFinite(x.kappa)) {
    // Unknown curvature is not a straight road. It is reported as unchecked.
    reasons.push('Curvature could not be estimated, so no bend limit was applied.')
  } else {
    vCurve = maxSpeedForCurvature(m.kappaUpper(x.kappa), x.lateralFriction, x.superelevation)
    options.push(['road curvature', vCurve])
    pointOptions.push(maxSpeedForCurvature(x.kappa, x.lateralFriction, x.superelevation))
  }
  const [limiting, speed] = options.reduce((a, b) => (b[1] < a[1] ? b : a))
  return { valid: true, speed, point: Math.max(Math.min(...pointOptions), speed), dLower, vSight, vCurve, limiting, reasons }
}

/**
 * Risk state from three comparisons.
 * critical: faster than even the best-guess estimate supports
 * high:     faster than the conservative bound supports
 * moderate: within 15 % of the conservative bound
 */
export function classify(v: number | null, r: SafetyResult): { risk: Risk; text: string } {
  if (v === null) return { risk: 'insufficient', text: 'Vehicle speed is unknown, so risk was not assessed.' }
  if (!Number.isFinite(v) || v < 0) throw new RangeError('speed must be a finite, non-negative number')
  if (!r.valid || r.speed === null || r.point === null) return { risk: 'insufficient', text: 'Perception was not reliable enough to assess risk.' }
  // limits round down, as everywhere else; the vehicle speed rounds to nearest
  const limit = (s: number): string => `${Math.floor(msToKmh(s) + 1e-6)} km/h`
  const now = `${msToKmh(v).toFixed(0)} km/h`
  if (v > r.point) return { risk: 'critical', text: `${now} is above ${limit(r.point)}, the speed supported by the best estimate before any uncertainty margin. Limiting factor: ${r.limiting}.` }
  if (v > r.speed) return { risk: 'high', text: `${now} is above the conservative limit of ${limit(r.speed)}. Limiting factor: ${r.limiting}.` }
  if (v > MODERATE_SHARE * r.speed) return { risk: 'moderate', text: `${now} is close to the conservative limit of ${limit(r.speed)}.` }
  return { risk: 'low', text: `${now} is below the conservative limit of ${limit(r.speed)}.` }
}
