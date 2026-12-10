import { useWidth } from "../hooks/useWidth";
import "../styles/charts.css";
import type { SafeSpeedResult } from "../types";
import { niceTop, ticks } from "../utils/chart";
import { num } from "../utils/format";

const TEAL = "var(--teal)", AMBER = "var(--amber)", INK = "var(--ink)";

/** Stopping distance against speed, with the credited distance as the limit. */
export function StoppingCurve({ calc, speed, margin }: { calc: SafeSpeedResult; speed: number | null; margin: number }) {
  const [box, W] = useWidth(540);
  const H = 330, L = 46, R = 12, T = 14, B = 290;
  const pts = calc.curve.filter((p): p is { speed_kmh: number; distance_m: number } => p.distance_m !== null);
  if (!pts.length) return <p className="u-muted">With these assumptions the vehicle cannot stop at any speed.</p>;
  const top = niceTop(Math.min(Math.max(calc.credited_distance_m * 1.6, 60, speed !== null && speed <= 120 ? ((calc.stopping_distance_m ?? 0) + margin) * 1.15 : 0), 300), 20), step = top > 160 ? 50 : 20;
  const X = (v: number) => L + (v / 120) * (W - L - R), Y = (d: number) => B - (Math.min(d, top) / top) * (B - T);
  const d = pts.filter((p) => p.distance_m + margin <= top).map((p, i) => `${i ? "L" : "M"}${X(p.speed_kmh)} ${Y(p.distance_m + margin)}`).join("");
  const lim = calc.credited_distance_m;
  return (
    <svg className="chart" ref={box} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Stopping distance by speed. Credited distance ${num(lim)} metres allows ${num(calc.sight_kmh)} km/h.`}>
      {ticks(Math.floor(top / step) * step, step).map((t) => <g key={t}><line className="chart__grid" x1={L} x2={W - R} y1={Y(t)} y2={Y(t)} /><text x={L - 7} y={Y(t) + 4} textAnchor="end">{t}</text></g>)}
      {[0, 20, 40, 60, 80, 100, 120].map((v) => <text key={v} x={X(v)} y={B + 18} textAnchor="middle">{v}</text>)}
      <text x={W - R} y={B + 36} textAnchor="end">Speed, km/h</text><text x={L} y={10}>Distance, m</text>
      <path d={d} fill="none" stroke={INK} strokeWidth="2.5" />
      <line x1={L} x2={W - R} y1={Y(lim)} y2={Y(lim)} stroke={TEAL} strokeWidth="2.5" />
      <text x={W - R} y={Y(lim) - 7} textAnchor="end" className="chart__label chart__label--teal chart__on-line">Credited sight distance {num(lim)} m</text>
      <line x1={X(calc.recommended_kmh)} x2={X(calc.recommended_kmh)} y1={T} y2={B} stroke={TEAL} strokeDasharray="4 4" />
      <text x={X(calc.recommended_kmh) + 6} y={B - 8} className="chart__label chart__label--teal">advice</text>
      {speed !== null && speed <= 120 && calc.stopping_distance_m !== null && <>
        <line x1={X(speed)} x2={X(speed)} y1={T} y2={B} stroke={AMBER} strokeWidth="2" />
        <circle cx={X(speed)} cy={Y(calc.stopping_distance_m + margin)} r="5" fill="var(--amber-fill)" stroke={AMBER} strokeWidth="2" />
        <text x={X(speed) + (speed > 95 ? -8 : 8)} textAnchor={speed > 95 ? "end" : "start"} y={T + 12} className="chart__label chart__label--amber">your speed</text></>}
    </svg>
  );
}
