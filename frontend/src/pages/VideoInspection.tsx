import { useEffect, useRef, useState } from "react";
import { DistanceRuler, Timeline } from "../components/charts";
import { FrameView } from "../components/FrameView";
import { AnalysisPage } from "../features/current";
import { FramePanel } from "../features/FramePanel";
import { api } from "../services/api";
import { clock, num } from "../services/format";
import type { Analysis, Frame } from "../services/types";

export function Inspect() {
  return <AnalysisPage base="/inspect" title="Video inspection" intro="Step through each processed frame and see what the advice was based on.">
    {(a, f, at, setAt) => <Inspector a={a} frames={f} at={at} setAt={setAt} />}
  </AnalysisPage>;
}

export function Inspector({ a, frames, at, setAt }: { a: Analysis; frames: Frame[]; at: number; setAt: (i: number) => void }) {
  const f = frames[at], [play, setPlay] = useState(false);
  const pos = useRef(at);
  pos.current = at;
  useEffect(() => {
    if (!play) return;
    const gap = Math.max(1000 / a.request.rate_hz, 120);
    const t = window.setInterval(() => (pos.current + 1 < frames.length ? setAt(pos.current + 1) : setPlay(false)), gap);
    return () => window.clearInterval(t);
  }, [play, frames.length, a.request.rate_hz, setAt]);
  useEffect(() => { // preload so playback does not flash
    for (const n of frames.slice(at + 1, at + 4)) new Image().src = api.imageUrl(a.id, n.seq);
  }, [at, frames, a.id]);

  const react = f.speed.value === null ? null : (f.speed.value / 3.6) * Number(a.request.settings.reaction_time_s);
  const worst = a.summary?.worst_seq;
  return <>
    <div className="split">
      <FrameView frame={f} src={api.imageUrl(a.id, f.seq)}>
        <div className="bar">
          <button onClick={() => { if (!play && at === frames.length - 1) setAt(0); setPlay(!play); }}>{play ? "Pause" : "Play"}</button>
          <button onClick={() => setAt(at - 1)} disabled={at === 0} aria-label="Previous frame">Back</button>
          <button onClick={() => setAt(at + 1)} disabled={at === frames.length - 1} aria-label="Next frame">Next</button>
          <input type="range" min={0} max={frames.length - 1} value={at} onChange={(e) => setAt(Number(e.target.value))} aria-label="Frame" aria-valuetext={clock(f.time_s)} />
          <span className="num">{clock(f.time_s)} frame {f.index}</span>
        </div>
      </FrameView>
      <FramePanel frame={f} source={a.request.speed_source} />
    </div>
    <section><h2>Stopping distance against the road ahead</h2>
      <DistanceRuler stop={f.stopping_distance.value} react={react} credited={f.valid ? f.clear_distance.lower : null} estimate={f.clear_distance.value}
        margin={Number(a.request.settings.standstill_margin_m)} /></section>
    <section>
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 10 }}><h2>Over the whole recording</h2>
        {worst != null && <button onClick={() => setAt(worst)}>Go to highest-risk frame</button>}</div>
      <Timeline frames={frames} at={at} onSelect={setAt} /></section>
    <section><h2>Frame details</h2><div className="halves">
      <dl className="readings">
        <div><dt>Light</dt><dd>{f.light}{f.haze ? ", low contrast" : ""}</dd><p className="from">From image brightness and contrast. Rain and wet surfaces are not detected.</p></div>
        <div><dt>Horizon</dt><dd>row {num(f.horizon_row)}</dd><p className="from">Source: {f.horizon_source}</p></div>
        <div><dt>Path</dt><dd>{f.path_source}</dd></div>
        <div><dt>Processing time</dt><dd>{num(f.timings_ms.total)} ms</dd></div>
      </dl>
      <table><thead><tr><th>Object</th><th>In vehicle path</th><th className="num">Score</th></tr></thead><tbody>
        {f.objects.map((o, i) => <tr key={i}><td>{o.label}</td><td>{o.in_path ? "Yes, nearest" : ""}</td><td className="num">{num(o.score, 2)}</td></tr>)}
        {!f.objects.length && <tr><td colSpan={3}>No objects detected.</td></tr>}</tbody></table>
    </div></section>
  </>;
}
