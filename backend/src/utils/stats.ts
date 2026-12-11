/** Percentiles over the latest measurements. Null until there are enough of them to mean anything. */
export interface Spread { n: number; mean: number; p50: number; p95: number; p99: number | null }

export class Samples {
  private readonly xs: number[] = []
  private at = 0
  constructor(private readonly size = 300) {}
  add(x: number | undefined): void {
    if (x === undefined || !Number.isFinite(x)) return
    this.xs[this.at] = x
    this.at = (this.at + 1) % this.size
  }
  read(): Spread | null {
    const s = [...this.xs].sort((a, b) => a - b), n = s.length
    if (n < 5) return null
    const q = (p: number): number => Math.round(s[Math.min(n - 1, Math.ceil(p * n) - 1)]!)
    return { n, mean: Math.round(s.reduce((a, b) => a + b, 0) / n), p50: q(0.5), p95: q(0.95), p99: n >= 100 ? q(0.99) : null }
  }
}
