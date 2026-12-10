import { useEffect, useRef, useState } from "react";
import { AnalysisPage } from "../components/AnalysisPage";
import { DistanceRuler } from "../components/DistanceRuler";
import { FramePanel } from "../components/FramePanel";
import { FrameView } from "../components/FrameView";
import { Reading, Readings } from "../components/Readings";
import { Timeline } from "../components/Timeline";
import { api } from "../services/api";
import "../styles/video-inspection.css";
import type { Analysis, Frame } from "../types";
import { clock, num } from "../utils/format";

export function VideoInspection() {
  return <AnalysisPage base="/inspect" title="Video inspection" intro="Step through each processed frame and see what the advice was based on.">
    {(a, frames, at, setAt) => <Inspector a={a} frames={frames} at={at} setAt={setAt} />}
  </AnalysisPage>;
}

function Inspector({ a, frames, at, setAt }: { a: Analysis; frames: Frame[]; at: number; setAt: (i: number) => void }) {
  const f = frames[at], [play, setPlay] = useState(false);
  const pos = useRef(at);
  pos.current = at;
  useEffect(() => {
    if (!play) return;
    const t = window.setInterval(() => (pos.current + 1 < frames.length ? setAt(pos.current + 1) : setPlay(false)), Math.max(1000 / a.request.rate_hz, 120));
    return () => window.clearInterval(t);
  }, [play, frames.length, a.request.rate_hz, setAt]);
  useEffect(() => { // preload so playback does not flash
    for (const n of frames.slice(at + 1, at + 4)) new Image().src = api.imageUrl(a.id, n.seq);
  }, [at, frames, a.id]);

  const react = f.speed.value === null ? null : (f.speed.value / 3.6) * Number(a.request.settings.reaction_time_s);
  const worst = a.summary?.worst_seq;
  const toggle = () => { if (!play && at === frames.length - 1) setAt(0); setPlay(!play); };
  return <>
    <div className="l-split">
      <FrameView frame={f} src={api.imageUrl(a.id, f.seq)}>
        <div className="frame-view__bar">
          <button onClick={toggle}>{play ? "Pause" : "Play"}</button>
          <button onClick={() => setAt(at - 1)} disabled={at === 0} aria-label="Previous frame">Back</button>
          <button onClick={() => setAt(at + 1)} disabled={at === frames.length - 1} aria-label="Next frame">Next</button>
          <input type="range" min={0} max={frames.length - 1} value={at} onChange={(e) => setAt(Number(e.target.value))} aria-label="Frame" aria-valuetext={clock(f.time_s)} />
          <span className="video-inspection__clock">{clock(f.time_s)} frame {f.index}</span>
        </div>
      </FrameView>
      <FramePanel frame={f} source={a.request.speed_source} />
    </div>
    <section className="l-section"><h2>Stopping distance against the road ahead</h2>
      <DistanceRuler stop={f.stopping_distance.value} react={react} credited={f.valid ? f.clear_distance.lower : null}
        estimate={f.clear_distance.value} margin={Number(a.request.settings.standstill_margin_m)} /></section>
    <section className="l-section">
      <div className="l-row l-row--between"><h2>Over the whole recording</h2>{worst != null && <button onClick={() => setAt(worst)}>Go to highest-risk frame</button>}</div>
      <Timeline frames={frames} at={at} onSelect={setAt} /></section>
    <section className="l-section"><h2>Frame details</h2><div className="l-halves">
      <Readings>
        <Reading label="Light" value={`${f.light}${f.haze ? ", low contrast" : ""}`} from="Judged from the image unless declared in Settings. Rain and wet surfaces are not detected." />
        <Reading label="Horizon" value={`row ${num(f.horizon_row)}`} from={`Source: ${f.horizon_source}`} />
        <Reading label="Path" value={f.path_source} />
        <Reading label="Processing time" value={`${num(f.timings_ms.total)} ms`} />
      </Readings>
      <table><thead><tr><th>Object</th><th>In vehicle path</th><th className="u-num">Score</th></tr></thead><tbody>
        {f.objects.map((o, i) => <tr key={i}><td>{o.label}</td><td>{o.in_path ? "Yes, nearest" : ""}</td><td className="u-num">{num(o.score, 2)}</td></tr>)}
        {!f.objects.length && <tr><td colSpan={3}>No objects detected.</td></tr>}</tbody></table>
    </div></section>
  </>;
}
