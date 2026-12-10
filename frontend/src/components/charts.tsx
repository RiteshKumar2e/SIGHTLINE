import { clock, num } from "../services/format";
import type { Frame, Risk, SafeSpeed } from "../services/types";

const TEAL = "var(--teal)", AMBER = "var(--amber)", INK = "var(--ink)";
const niceTop = (v: number, step: number) => Math.max(step, Math.ceil(v / step) * step);
const ticks = (top: number, step: number) => Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);

/** Road measured from the bumper: what is needed to stop against what can be credited. */
export function DistanceRuler({ stop, react, credited, estimate, margin }:
  { stop: number | null; react: number | null; credited: number | null; estimate: number | null; margin: number }) {
  const known = [stop, credited, estimate].filter((x): x is number => x !== null);
  if (!known.length) return <p className="muted">No distances are available for this frame.</p>;
  const step = Math.max(...known) > 120 ? 50 : 20, top = niceTop(Math.min(Math.max(...known) * 1.05, 250), step);
  const L = 4, W = 712, X = (d: number) => L + (Math.min(d, top) / top) * W;
  const short = stop !== null && credited !== null && stop + margin > credited;
  const text = `Stopping needs ${num(stop)} m plus ${margin} m margin. Credited sight distance is ${num(credited)} m, best estimate ${num(estimate)} m.`;
  const label = (x: number, w: number) => (x + w > 716 ? { x: 716, textAnchor: "end" as const } : { x, textAnchor: "start" as const });
  return (
    <svg className="chart" viewBox="0 0 720 150" role="img" aria-label={text}>
      {ticks(top, step).map((t) => <g key={t}><line className="grid" x1={X(t)} x2={X(t)} y1={20} y2={128} />
        <text x={X(t)} y={146} textAnchor={t === 0 ? "start" : t === top ? "end" : "middle"}>{t} m</text></g>)}
      <text {...label(L, 0)} y={14} className="strong">Road you can count on</text>
      {estimate !== null && <rect x={L} y={22} width={X(estimate) - L} height={24} fill="none" stroke={TEAL} strokeDasharray="5 4" />}
      {credited !== null && <rect x={L} y={22} width={X(credited) - L} height={24} fill={TEAL} />}
      {estimate !== null && credited !== null && <text {...label(X(credited) + 8, 190)} y={39} className="strong">{num(credited)} m credited, {num(estimate)} m estimated</text>}
      <text {...label(L, 0)} y={72} className="strong">Road needed to stop</text>
      {stop === null ? <text x={L} y={97}>Enter or supply a vehicle speed to compare.</text> : <>
        <rect x={L} y={80} width={X(react ?? 0) - L} height={24} fill={short ? "var(--amber-fill)" : "#B8B2A0"} />
        <rect x={X(react ?? 0)} y={80} width={X(stop) - X(react ?? 0)} height={24} fill={short ? "var(--amber)" : INK} />
        <rect x={X(stop)} y={80} width={X(stop + margin) - X(stop)} height={24} fill="none" stroke={INK} />
        <text x={L} y={121}>{react !== null && `Reaction ${num(react)} m, braking ${num(stop - react)} m, margin ${num(margin)} m`}</text>
      </>}
    </svg>
  );
}

const RISK_FILL: Record<Risk, string> = { low: "var(--teal)", moderate: "#8D8877", high: "var(--amber-fill)", critical: "var(--brick)", insufficient: "none" };

/** Recommended speed and speed input over time, with the risk state underneath. Click or use the slider to move. */
export function Timeline({ frames, at, onSelect }: { frames: Frame[]; at: number; onSelect: (i: number) => void }) {
  if (!frames.length) return null;
  const W = 900, L = 34, R = 8, T = 14, B = 150;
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
    const r = e.currentTarget.getBoundingClientRect(), t = t0 + (((e.clientX - r.left) / r.width) * W - L) / (W - L - R) * (t1 - t0);
    onSelect(frames.reduce((b, f, i) => (Math.abs(f.time_s - t) < Math.abs(frames[b].time_s - t) ? i : b), 0));
  };
  const hasSpeed = frames.some((f) => f.speed.value !== null);
  return (
    <div>
      <div className="row small" style={{ gap: 22, marginBottom: 6 }}>
        <span><svg width="26" height="8" aria-hidden="true"><line x2="26" y1="4" y2="4" stroke={TEAL} strokeWidth="3" /></svg> Recommended maximum, km/h</span>
        {hasSpeed && <span><svg width="26" height="8" aria-hidden="true"><line x2="26" y1="4" y2="4" stroke={AMBER} strokeWidth="3" strokeDasharray="6 4" /></svg> Vehicle speed input, km/h</span>}
        <span className="muted">Strip: risk state. Outlined cells have insufficient information.</span>
      </div>
      <svg className="chart" viewBox={`0 0 ${W} 196`} onClick={pick} style={{ cursor: "pointer" }} role="img" aria-label="Recommended speed and vehicle speed over time">
        {ticks(top, 20).map((v) => <g key={v}><line className="grid" x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} /><text x={L - 7} y={Y(v) + 4} textAnchor="end">{v}</text></g>)}
        <path d={path((f) => f.speed.value)} fill="none" stroke={AMBER} strokeWidth="2.5" strokeDasharray="7 5" />
        <path d={path((f) => f.recommended_speed.value)} fill="none" stroke={TEAL} strokeWidth="2.5" />
        {frames.map((f, i) => <rect key={f.seq} x={Math.max(X(f.time_s) - cell / 2, L)} y={158} width={Math.max(cell - 0.6, 1)} height={12}
          fill={RISK_FILL[f.risk]} stroke={f.risk === "insufficient" ? "#8D8877" : "none"} strokeWidth="0.7"><title>{`${clock(f.time_s)} ${i}`}</title></rect>)}
        {frames[at] && <line x1={X(frames[at].time_s)} x2={X(frames[at].time_s)} y1={T} y2={172} stroke={INK} strokeWidth="1.5" />}
        <text x={L} y={190}>{clock(t0)}</text><text x={W - R} y={190} textAnchor="end">{clock(t1)}</text>
      </svg>
    </div>
  );
}

/** Stopping distance against speed, with the credited distance as the limit. */
export function StoppingCurve({ calc, speed, margin }: { calc: SafeSpeed; speed: number | null; margin: number }) {
  const W = 720, H = 330, L = 46, R = 12, T = 14, B = 290;
  const pts = calc.curve.filter((p): p is { speed_kmh: number; distance_m: number } => p.distance_m !== null);
  if (!pts.length) return <p className="muted">With these assumptions the vehicle cannot stop at any speed.</p>;
  const top = niceTop(Math.min(Math.max(calc.credited_distance_m * 1.6, 60), 300), 20), step = top > 160 ? 50 : 20;
  const X = (v: number) => L + (v / 120) * (W - L - R), Y = (d: number) => B - (Math.min(d, top) / top) * (B - T);
  const d = pts.filter((p) => p.distance_m + margin <= top).map((p, i) => `${i ? "L" : "M"}${X(p.speed_kmh)} ${Y(p.distance_m + margin)}`).join("");
  const lim = calc.credited_distance_m;
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Stopping distance by speed. Credited distance ${num(lim)} metres allows ${num(calc.sight_kmh)} km/h.`}>
      {ticks(Math.floor(top / step) * step, step).map((t) => <g key={t}><line className="grid" x1={L} x2={W - R} y1={Y(t)} y2={Y(t)} /><text x={L - 7} y={Y(t) + 4} textAnchor="end">{t}</text></g>)}
      {[0, 20, 40, 60, 80, 100, 120].map((v) => <text key={v} x={X(v)} y={B + 18} textAnchor="middle">{v}</text>)}
      <text x={W - R} y={B + 36} textAnchor="end">Speed, km/h</text><text x={L} y={10}>Distance, m</text>
      <path d={d} fill="none" stroke={INK} strokeWidth="2.5" />
      <line x1={L} x2={W - R} y1={Y(lim)} y2={Y(lim)} stroke={TEAL} strokeWidth="2.5" />
      <text x={L + 8} y={Y(lim) - 7} className="strong" style={{ fill: TEAL }}>Credited sight distance {num(lim)} m</text>
      <line x1={X(calc.recommended_kmh)} x2={X(calc.recommended_kmh)} y1={T} y2={B} stroke={TEAL} strokeDasharray="4 4" />
      <text x={X(calc.recommended_kmh) + 6} y={B - 8} className="strong" style={{ fill: TEAL }}>advice</text>
      {speed !== null && speed <= 120 && calc.stopping_distance_m !== null && <>
        <line x1={X(speed)} x2={X(speed)} y1={T} y2={B} stroke={AMBER} strokeWidth="2" />
        <circle cx={X(speed)} cy={Y(calc.stopping_distance_m + margin)} r="5" fill="var(--amber-fill)" stroke={AMBER} strokeWidth="2" />
        <text x={X(speed) + (speed > 95 ? -8 : 8)} textAnchor={speed > 95 ? "end" : "start"} y={T + 12} className="strong" style={{ fill: AMBER }}>your speed</text></>}
    </svg>
  );
}

/** Plan view of the estimated path on the flat-road model. */
export function PlanView({ frame }: { frame: Frame }) {
  const est = frame.clear_distance.value, low = frame.clear_distance.lower;
  if (est === null || low === null) return <p className="muted">There is no distance estimate for this frame.</p>;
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
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} style={{ maxWidth: 400 }} role="img" aria-label={`Plan view. ${num(low)} metres credited of ${num(est)} metres estimated.`}>
      <clipPath id="plan"><rect width={W} height={H} /></clipPath>
      {ticks(top, 20).map((z) => <g key={z}><line className="grid" x1={30} x2={W} y1={H - 20 - z * k} y2={H - 20 - z * k} /><text x={0} y={H - 16 - z * k}>{z} m</text></g>)}
      <g clipPath="url(#plan)">
        <polygon points={band(credit, end, 1.2)} fill="none" stroke={TEAL} strokeDasharray="5 4" />
        <polygon points={band(0, credit, 1.2)} fill={TEAL} />
      </g>
      <rect x={cx - 5} y={H - 20} width="10" height="16" fill={INK} />
    </svg>
  );
}

export function Bars({ data, unit }: { data: [string, number][]; unit: string }) {
  const max = Math.max(...data.map((d) => d[1]), 1e-9);
  return <table><tbody>{data.map(([k, v]) => <tr key={k}><td>{k}</td>
    <td style={{ width: "45%" }}><div style={{ height: 12, width: `${(v / max) * 100}%`, minWidth: 2, background: TEAL }} /></td>
    <td className="num">{num(v)}{unit}</td></tr>)}</tbody></table>;
}
