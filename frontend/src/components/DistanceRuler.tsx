import { useWidth } from "../hooks/useWidth";
import "../styles/charts.css";
import { niceTop, ticks } from "../utils/chart";
import { num } from "../utils/format";

const TEAL = "var(--teal)", INK = "var(--ink)";

/** Road measured from the bumper: what is needed to stop against what can be credited. */
export function DistanceRuler({ stop, react, credited, estimate, margin }:
  { stop: number | null; react: number | null; credited: number | null; estimate: number | null; margin: number }) {
  const [box, full] = useWidth();
  const known = [stop, credited, estimate].filter((x): x is number => x !== null);
  if (!known.length) return <p className="u-muted">No distances are available for this frame.</p>;
  const step = Math.max(...known) > 120 || (full < 480 && Math.max(...known) > 80) ? 50 : 20, top = niceTop(Math.min(Math.max(...known) * 1.05, 250), step);
  const L = 1, W = full - 2, X = (d: number) => L + (Math.min(d, top) / top) * W;
  const short = stop !== null && credited !== null && stop + margin > credited;
  const text = `Stopping needs ${num(stop)} m plus ${margin} m margin. Credited sight distance is ${num(credited)} m, best estimate ${num(estimate)} m.`;
  const label = (x: number, w: number) => (x + w > full - 4 ? { x: full - 4, textAnchor: "end" as const } : { x, textAnchor: "start" as const });
  return (
    <svg className="chart" ref={box} viewBox={`0 0 ${full} 150`} role="img" aria-label={text}>
      {ticks(top, step).map((t) => <g key={t}><line className="chart__grid" x1={X(t)} x2={X(t)} y1={106} y2={132} />
        <text x={X(t)} y={146} textAnchor={t === 0 ? "start" : t === top ? "end" : "middle"}>{t} m</text></g>)}
      <text {...label(L, 0)} y={14} className="chart__label">Road you can count on</text>
      {estimate !== null && <rect x={L} y={22} width={X(estimate) - L} height={24} fill="none" stroke={TEAL} strokeDasharray="5 4" />}
      {credited !== null && <rect x={L} y={22} width={X(credited) - L} height={24} fill={TEAL} />}
      {estimate !== null && credited !== null && <text {...label((X(estimate) + 210 < full ? Math.max(X(estimate), X(credited)) : X(credited)) + 8, 190)} y={39} className="chart__label chart__on-line">{num(credited)} m credited, {num(estimate)} m estimated</text>}
      <text {...label(L, 0)} y={72} className="chart__label">Road needed to stop</text>
      {stop === null ? <text x={L} y={97}>Enter or supply a vehicle speed to compare.</text> : <>
        <rect x={L} y={80} width={X(react ?? 0) - L} height={24} fill={short ? "var(--amber-fill)" : "var(--line-strong)"} />
        <rect x={X(react ?? 0)} y={80} width={X(stop) - X(react ?? 0)} height={24} fill={short ? "var(--amber)" : INK} />
        <rect x={X(stop)} y={80} width={X(stop + margin) - X(stop)} height={24} fill="none" stroke={INK} />
        <text x={L} y={121} className="chart__on-line">{react !== null && `Reaction ${num(react)} m, braking ${num(stop - react)} m, margin ${num(margin)} m`}</text>
      </>}
    </svg>
  );
}
