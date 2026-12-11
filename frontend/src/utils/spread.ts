import type { Spread } from "../types";

/** Mean and percentiles of measured times, or null while there are too few to mean anything. */
export function spread(list: readonly number[]): Spread | null {
  const s = [...list].sort((a, b) => a - b), n = s.length;
  if (n < 5) return null;
  const q = (p: number) => Math.round(s[Math.min(n - 1, Math.ceil(p * n) - 1)]);
  return { n, mean: Math.round(s.reduce((a, b) => a + b, 0) / n), p50: q(0.5), p95: q(0.95), p99: n >= 100 ? q(0.99) : null };
}
