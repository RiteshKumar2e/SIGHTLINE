import { useState, type ReactNode } from "react";
import "../styles/frame-view.css";
import type { Frame } from "../types";

export type View = "annotated" | "original" | "both";
const LAYERS = { road: "Road", lanes: "Lane lines", path: "Vehicle path", objects: "Objects" };
type Layer = keyof typeof LAYERS;
const ALL: Record<Layer, boolean> = { road: true, lanes: true, path: true, objects: true };

const points = (p: number[][]) => p.map((q) => q.join(",")).join(" ");

export function Annotations({ frame, on = ALL }: { frame: Pick<Frame, "overlay" | "objects">; on?: Record<Layer, boolean> }) {
  const o = frame.overlay, k = o.width / 960; // keeps strokes and text constant on any frame size
  // the lines can be a few pixels apart, so one label sits above and the other below
  const line = (row: number | null, label: string, dash: boolean) => row !== null && row < o.height && (
    <g>
      <line x1={o.width * 0.26} x2={o.width * 0.74} y1={row} y2={row} stroke={dash ? "#E0A030" : "#F4F1EA"} strokeWidth={2.5 * k}
        strokeDasharray={dash ? `${9 * k} ${5 * k}` : undefined} />
      <text x={o.width * 0.745} y={row + (dash ? 14 : -4) * k} fontSize={15 * k} fill={dash ? "#E0A030" : "#F4F1EA"} stroke="#1B2022"
        strokeWidth={4 * k} paintOrder="stroke" fontFamily="Overpass, sans-serif" fontWeight={600}>{label}</text>
    </g>);
  return (
    <svg className="frame-view__marks" viewBox={`0 0 ${o.width} ${o.height}`} aria-hidden="true">
      {on.road && o.road.map((c, i) => <polygon key={i} points={points(c)} fill="#1C8B7C" fillOpacity={0.34} />)}
      {on.lanes && o.lanes.map((c, i) => <polygon key={i} points={points(c)} fill="#F4F1EA" fillOpacity={0.75} />)}
      {on.path && <>
        {o.corridor.map((c, i) => <polyline key={i} points={points(c)} fill="none" stroke="#F4F1EA" strokeWidth={2 * k} />)}
        {line(o.point_row, "best estimate", false)}
        {line(o.lower_row, "credited", true)}
      </>}
      {on.objects && frame.objects.map((d, i) => {
        const [x1, y1, x2, y2] = d.box;
        return <g key={i}>
          <rect x={x1} y={y1} width={x2 - x1} height={y2 - y1} fill="none" stroke={d.in_path || d.near_path ? "#E0A030" : "#D5D8D2"} strokeWidth={(d.in_path ? 3.5 : 1.5) * k} />
          <text x={x1} y={Math.max(y1 - 6 * k, 14 * k)} fontSize={(d.in_path || d.near_path ? 15 : 12) * k} fill={d.in_path || d.near_path ? "#E0A030" : "#D5D8D2"} stroke="#1B2022" strokeWidth={4 * k}
            paintOrder="stroke" fontFamily="Overpass, sans-serif" fontWeight={600}>{d.label} {d.track.id}{(d.in_path || d.near_path) && `, ${d.score.toFixed(2)}, ${d.in_path ? "in path" : "near path"}`}</text>
        </g>;
      })}
    </svg>
  );
}

export function FrameView({ frame, src, waiting = "Waiting for the first frame.", children }:
  { frame: Frame | null; src: string | null; waiting?: string; children?: ReactNode }) {
  const [view, setView] = useState<View>("annotated");
  const [on, setOn] = useState(ALL);
  if (frame && !src) return <div className="frame-view"><div className="frame-view__empty">No picture was kept for this session. Switch on recording in Live Monitoring to keep them.</div>{children}</div>;
  if (!frame || !src) return <div className="frame-view"><div className="frame-view__empty">{waiting}</div></div>;
  const alt = `Road frame at ${frame.time_s.toFixed(1)} seconds`;
  return (
    <div className="frame-view">
      <div className={`frame-view__images${view === "both" ? " frame-view__images--both" : ""}`}>
        {view !== "annotated" && <figure className="frame-view__figure"><img src={src} alt={alt} /><figcaption>Original</figcaption></figure>}
        {view !== "original" && <figure className="frame-view__figure"><img src={src} alt={`${alt}, annotated`} /><Annotations frame={frame} on={on} /><figcaption>Annotated</figcaption></figure>}
      </div>
      {children}
      <div className="frame-view__bar">
        <span className="frame-view__modes" role="group" aria-label="View">
          {(["annotated", "original", "both"] as View[]).map((v) =>
            <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>{{ annotated: "Annotated", original: "Original", both: "Side by side" }[v]}</button>)}
        </span>
        {view !== "original" && (Object.keys(LAYERS) as Layer[]).map((l) =>
          <label key={l}><input type="checkbox" checked={on[l]} onChange={(e) => setOn({ ...on, [l]: e.target.checked })} />{LAYERS[l]}</label>)}
      </div>
    </div>
  );
}
