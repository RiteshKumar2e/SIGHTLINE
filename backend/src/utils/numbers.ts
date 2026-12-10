/** Small numeric helpers. Internals are SI; km/h exists only at the edges. */
export const G = 9.81 // m/s^2

export const kmhToMs = (v: number): number => v / 3.6
export const msToKmh = (v: number): number => v * 3.6
export const clip = (x: number, lo: number, hi: number): number => Math.min(Math.max(x, lo), hi)
export const radians = (deg: number): number => (deg * Math.PI) / 180

/** Rounds half to even, so image sizes match the reference implementation. */
export function roundEven(x: number): number {
  const f = Math.floor(x)
  const d = x - f
  return d < 0.5 ? f : d > 0.5 ? f + 1 : f % 2 === 0 ? f : f + 1
}

export const round = (x: number, digits = 0): number => {
  const k = 10 ** digits
  return Math.round(x * k) / k
}

export const mean = (xs: ArrayLike<number>): number => {
  let s = 0
  for (let i = 0; i < xs.length; i++) s += xs[i]!
  return s / xs.length
}

/** Percentile with linear interpolation, p in 0 to 100. */
export function percentile(xs: ArrayLike<number>, p: number): number {
  if (xs instanceof Uint8Array) return bytePercentile(xs, p)
  const s = Float64Array.from(xs).sort()
  if (!s.length) return NaN
  const at = ((s.length - 1) * p) / 100
  const i = Math.floor(at)
  return s[i]! + (s[Math.min(i + 1, s.length - 1)]! - s[i]!) * (at - i)
}

/** The same for 8-bit pixels, by counting instead of sorting. */
function bytePercentile(xs: Uint8Array, p: number): number {
  if (!xs.length) return NaN
  const count = new Uint32Array(256)
  for (let i = 0; i < xs.length; i++) count[xs[i]!]!++
  const value = (k: number): number => { let v = 0, seen = count[0]!; while (seen <= k) seen += count[++v]!; return v }
  const at = ((xs.length - 1) * p) / 100, i = Math.floor(at), lo = value(i)
  return at === i ? lo : lo + (value(i + 1) - lo) * (at - i)
}

export const median = (xs: ArrayLike<number>): number => percentile(xs, 50)

export const span = (xs: ArrayLike<number>): number => {
  let lo = Infinity, hi = -Infinity
  for (let i = 0; i < xs.length; i++) {
    lo = Math.min(lo, xs[i]!)
    hi = Math.max(hi, xs[i]!)
  }
  return hi - lo
}

/** Piecewise linear interpolation, constant outside the table. */
export function interp(x: number, xs: readonly number[], ys: readonly number[]): number {
  if (x <= xs[0]!) return ys[0]!
  for (let i = 1; i < xs.length; i++) {
    if (x <= xs[i]!) return ys[i - 1]! + ((ys[i]! - ys[i - 1]!) * (x - xs[i - 1]!)) / (xs[i]! - xs[i - 1]!)
  }
  return ys[ys.length - 1]!
}

/** Least-squares line y = slope x + intercept, with the correlation coefficient. */
export function fitLine(xs: readonly number[], ys: readonly number[]): { slope: number; intercept: number; r: number } {
  const mx = mean(xs), my = mean(ys)
  let sxx = 0, sxy = 0, syy = 0
  for (let i = 0; i < xs.length; i++) {
    const dx = xs[i]! - mx, dy = ys[i]! - my
    sxx += dx * dx
    sxy += dx * dy
    syy += dy * dy
  }
  const slope = sxy / sxx
  return { slope, intercept: my - slope * mx, r: sxy / Math.sqrt(sxx * syy) }
}

/** Solves A x = b in place by Gaussian elimination with partial pivoting. */
export function solve(A: number[][], b: number[]): number[] {
  const n = b.length
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r]![c]!) > Math.abs(A[p]![c]!)) p = r
    ;[A[c], A[p]] = [A[p]!, A[c]!]
    ;[b[c], b[p]] = [b[p]!, b[c]!]
    for (let r = c + 1; r < n; r++) {
      const f = A[r]![c]! / A[c]![c]!
      if (f === 0) continue
      for (let k = c; k < n; k++) A[r]![k]! -= f * A[c]![k]!
      b[r]! -= f * b[c]!
    }
  }
  const x = new Array<number>(n).fill(0)
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r]!
    for (let k = r + 1; k < n; k++) s -= A[r]![k]! * x[k]!
    x[r] = s / A[r]![r]!
  }
  return x
}
