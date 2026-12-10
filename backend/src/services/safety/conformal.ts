/**
 * One-sided split-conformal margins in inverse distance.
 *
 * For a flat-ground camera, rho = 1/d is nearly linear in image row, so pitch, horizon and segmentation errors act
 * on rho almost additively. Calibration scores are s = h (rho_true - rho_hat), the equivalent pitch error in
 * radians. With q the ceil((n+1)(1-alpha))-th smallest score, d_true >= 1 / (rho_hat + q/h) holds with probability
 * at least 1 - alpha when calibration and use are exchangeable. On unseen recordings they were not: see `check`.
 */
import raw from '../../config/calibration.json' with { type: 'json' }

interface Scores { scores_theta_rad: number[]; scores_kappa_per_m: number[] }
export interface Check { target: number; held: number; low: number; high: number }
export interface CalibrationData extends Scores { source: string; check?: Check; fast: Scores }
export type Detail = 'full' | 'fast'

const DATA = raw as CalibrationData

/** Finite-sample-corrected upper quantile. Infinite when there are too few scores for alpha. */
export function conformalQuantile(scores: readonly number[], alpha: number): number {
  if (!scores.length || !(alpha > 0 && alpha < 1)) throw new RangeError('need scores and 0 < alpha < 1')
  if (!scores.every(Number.isFinite)) throw new RangeError('scores must be finite')
  const s = Float64Array.from(scores).sort()
  const k = Math.ceil((s.length + 1) * (1 - alpha) - 1e-9)
  return k > s.length ? Infinity : s[k - 1]!
}

export class Margins {
  constructor(
    readonly qTheta: number, // radians
    readonly qKappa: number, // 1/m
    readonly inflation: number,
    readonly calibrated: boolean,
    readonly source: string,
    readonly n: number,
    readonly check: Check | null = null,
  ) {}

  rhoUpper(rho: number, mountHeight: number): number {
    if (!Number.isFinite(rho) || rho < 0) throw new RangeError('inverse distance must be finite and non-negative')
    return rho + (this.inflation * this.qTheta) / mountHeight
  }

  kappaUpper(kappa: number): number {
    return Math.abs(kappa) + this.inflation * this.qKappa
  }

  /** Even an apparently endless road is credited with at most this distance. */
  ceiling(mountHeight: number): number {
    return mountHeight / (this.inflation * this.qTheta)
  }
}

export const NO_MARGIN = new Margins(1e-9, 0, 1, false, 'no margin requested', 0)

/** Splits alpha equally between sight distance and curvature (union bound). */
export function loadMargins(alpha: number, inflation: number, detail: Detail = 'full', data: CalibrationData = DATA): Margins {
  if (inflation < 1) throw new RangeError('inflation below 1 would shrink a calibrated margin')
  try {
    const q = (s: Scores): [number, number] => [conformalQuantile(s.scores_theta_rad, alpha / 2), conformalQuantile(s.scores_kappa_per_m, alpha / 2)]
    let [t, k] = q(data)
    if (detail === 'fast') { // its own scores, but a cheaper mode never earns a smaller margin
      const [ft, fk] = q(data.fast)
      t = Math.max(t, ft)
      k = Math.max(k, fk)
    }
    if (!Number.isFinite(t) || !Number.isFinite(k)) throw new RangeError('too few calibration scores for this alpha')
    // a negative quantile would mean extending the estimate; never do that
    return new Margins(Math.max(t, 1e-4), Math.max(k, 0), inflation, true, data.source, data.scores_theta_rad.length, data.check ?? null)
  } catch (e) {
    // about 1 degree of pitch and a 250 m radius
    return new Margins(0.0175, 0.004, inflation, false, `hand-set fallback (${(e as Error).message})`, 0)
  }
}
