import "../styles/charts.css";
import type { Frame } from "../types";
import { niceTop, ticks } from "../utils/chart";
import { num } from "../utils/format";

const TEAL = "var(--teal)", INK = "var(--ink)";

/** Plan view of the estimated path on the flat-road model. */
export function PlanView({ frame }: { frame: Frame }) {
  const est = frame.clear_distance.value, low = frame.clear_distance.lower;
  if (est === null || low === null) return <p className="u-muted">There is no distance estimate for this frame.</p>;
  const top = niceTop(Math.min(est * 1.1, 160), 20), W = 340, H = 440, cx = W / 2, k = (H - 40) / top;
  const r = frame.curve_radius.value, c = frame.overlay.corridor;
  // direction comes from the drawn corridor: positive bends right
  const mid = c.length ? (i: number) => (c[0][i][0] + c[1][i][0]) / 2 : () => 0, n = c.length ? c[0].length - 1 : 0;
  const sign = Math.sign(mid(n) - frame.overlay.width / 2) || 1;
  const x = (z: number, off: number) => cx + (off + (r ? (sign * z * z) / (2 * r) : 0)) * k * 2; // lateral scale doubled
  const band = (a: number, b: number, o: number) => {
    const zs = Array.from({ length: 30 }, (_, i) => a + ((b - a) * i) / 29);
    return [...zs.map((z) => `${x(z, -o)},${H - 20 - z * k}`), ...zs.reverse().map((z) => `${x(z, o)},${H - 20 - z * k}`)].join(" ");
  };
  const end = Math.min(est, top), credit = Math.min(low, end);
  return (
    <svg className="chart chart--plan" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Plan view. ${num(low)} metres credited of ${num(est)} metres estimated.`}>
      <clipPath id="plan"><rect width={W} height={H} /></clipPath>
      {ticks(top, 20).map((z) => <g key={z}><line className="chart__grid" x1={30} x2={W} y1={H - 20 - z * k} y2={H - 20 - z * k} /><text x={0} y={H - 16 - z * k}>{z} m</text></g>)}
      <g clipPath="url(#plan)">
        <polygon points={band(credit, end, 1.2)} fill="none" stroke={TEAL} strokeDasharray="5 4" />
        <polygon points={band(0, credit, 1.2)} fill={TEAL} />
      </g>
      <rect x={cx - 5} y={H - 20} width="10" height="16" fill={INK} />
    </svg>
  );
}
