import { useWidth } from "../hooks/useWidth";
import "../styles/charts.css";
import type { Frame, Risk } from "../types";
import { niceTop, ticks } from "../utils/chart";
import { clock } from "../utils/format";

const TEAL = "var(--teal)", AMBER = "var(--amber)", INK = "var(--ink)";

const RISK_FILL: Record<Risk, string> = { low: "var(--green)", moderate: "var(--amber-fill)", high: "var(--orange)", critical: "var(--red)", insufficient: "none" };

/** Recommended speed and speed input over time, with the risk state underneath. Click or use the slider to move. */
export function Timeline({ frames, at, onSelect }: { frames: Frame[]; at: number; onSelect?: (i: number) => void }) {
  const [box, W] = useWidth(900);
  if (!frames.length) return null;
  const L = 34, R = 8, T = 14, B = 150;
  const t0 = frames[0].time_s, t1 = Math.max(frames[frames.length - 1].time_s, t0 + 0.001);
  const top = niceTop(Math.max(20, ...frames.flatMap((f) => [f.recommended_speed.value ?? 0, f.speed.value ?? 0])), 20);
  const X = (t: number) => L + ((t - t0) / (t1 - t0)) * (W - L - R), Y = (v: number) => B - (v / top) * (B - T);
  const path = (get: (f: Frame) => number | null) => {
    let d = "", pen = false; // a missing value lifts the pen instead of dropping to zero
    for (const f of frames) {
      const v = get(f);
      if (v === null) { pen = false; continue; }
      d += `${pen ? "L" : "M"}${X(f.time_s).toFixed(1)} ${Y(v).toFixed(1)}`;
      pen = true;
    }
    return d;
  };
  const cell = (W - L - R) / Math.max(frames.length - 1, 1);
  const pick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!onSelect) return;
    const r = e.currentTarget.getBoundingClientRect(), t = t0 + (((e.clientX - r.left) / r.width) * W - L) / (W - L - R) * (t1 - t0);
    onSelect(frames.reduce((b, f, i) => (Math.abs(f.time_s - t) < Math.abs(frames[b].time_s - t) ? i : b), 0));
  };
  const hasSpeed = frames.some((f) => f.speed.value !== null);
  return (
    <div>
      <div className="chart-legend">
        <span className="chart-legend__item"><svg width="26" height="8" aria-hidden="true"><line x2="26" y1="4" y2="4" stroke={TEAL} strokeWidth="3" /></svg> Recommended maximum, km/h</span>
        {hasSpeed && <span className="chart-legend__item"><svg width="26" height="8" aria-hidden="true"><line x2="26" y1="4" y2="4" stroke={AMBER} strokeWidth="3" strokeDasharray="6 4" /></svg> Vehicle speed input, km/h</span>}
        <span className="u-muted">Strip: risk state. Outlined cells have insufficient information.</span>
      </div>
      <svg ref={box} className={`chart${onSelect ? " chart--clickable" : ""}`} viewBox={`0 0 ${W} 196`} onClick={pick} role="img" aria-label="Recommended speed and vehicle speed over time">
        {ticks(top, 20).map((v) => <g key={v}><line className="chart__grid" x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} /><text x={L - 7} y={Y(v) + 4} textAnchor="end">{v}</text></g>)}
        <path d={path((f) => f.speed.value)} fill="none" stroke={AMBER} strokeWidth="2.5" strokeDasharray="7 5" />
        <path d={path((f) => f.recommended_speed.value)} fill="none" stroke={TEAL} strokeWidth="2.5" />
        {frames.map((f, i) => <rect key={f.seq} x={Math.max(X(f.time_s) - cell / 2, L)} y={158} width={Math.max(Math.min(X(f.time_s) + cell / 2, W - R) - Math.max(X(f.time_s) - cell / 2, L) - 0.6, 1)} height={12}
          fill={RISK_FILL[f.risk]} stroke={f.risk === "insufficient" ? "var(--line-strong)" : "none"} strokeWidth="0.7"><title>{`${clock(f.time_s)} ${i}`}</title></rect>)}
        {frames[at] && <line x1={X(frames[at].time_s)} x2={X(frames[at].time_s)} y1={T} y2={172} stroke={INK} strokeWidth="1.5" />}
        <text x={L} y={190}>{clock(t0)}</text><text x={W - R} y={190} textAnchor="end">{clock(t1)}</text>
      </svg>
    </div>
  );
}
