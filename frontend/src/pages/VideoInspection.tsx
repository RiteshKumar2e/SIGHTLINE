import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ConfirmDialog } from "../components/Dialog";
import { DistanceRuler } from "../components/DistanceRuler";
import { EventLog } from "../components/EventLog";
import { ExportLinks } from "../components/ExportLinks";
import { FramePanel } from "../components/FramePanel";
import { FrameView } from "../components/FrameView";
import { Icon } from "../components/Icon";
import { NewAnalysis } from "../components/NewAnalysis";
import { Notice } from "../components/Notice";
import { PageHeader } from "../components/PageHeader";
import { Panel } from "../components/Panel";
import { Reading, Readings } from "../components/Readings";
import { Empty, Loading, Status, Tabs } from "../components/Status";
import { Timeline } from "../components/Timeline";
import { useAnalysis } from "../hooks/useAnalysis";
import { api, pictureOf } from "../services/api";
import "../styles/video-inspection.css";
import type { Analysis, Frame, StoredEvent } from "../types";
import { clearCurrentId, currentId, setCurrentId } from "../utils/current";
import { ANALYSIS_STATE, capital, clock, isBusy, num, when } from "../utils/format";

const TABS = [["events", "Events"], ["distance", "Stopping distance"], ["objects", "Objects"], ["frame", "Frame details"]] as const;

export function VideoInspection() {
  const { id } = useParams(), go = useNavigate();
  return id ? <Session key={id} id={id} /> : <>
    <PageHeader title="Video Inspection" intro="Analyse a forward-facing road recording and step through what the advice was based on." />
    <NewAnalysis onStart={(x) => go(`/inspect/${x}`)} /></>;
}

function Session({ id }: { id: string }) {
  const go = useNavigate(), { analysis: a, frames, events, error } = useAnalysis(id);
  const [at, setAt] = useState(0), [follow, setFollow] = useState(true);
  const [ask, setAsk] = useState(false), [problem, setProblem] = useState(""), [waiting, setWaiting] = useState(false);
  useEffect(() => { if (a) setCurrentId(id); else if (error && id === currentId()) clearCurrentId(); }, [a, error, id]);
  const busy = !!a && isBusy(a), paused = a?.status === "paused";
  const position = busy && follow ? Math.max(frames.length - 1, 0) : Math.min(at, Math.max(frames.length - 1, 0));
  const select = (i: number) => { setFollow(false); setAt(i); };
  const command = async (f: () => Promise<unknown>) => {
    setWaiting(true);
    try { await f(); setProblem(""); } catch (e) { setProblem((e as Error).message); } finally { setWaiting(false); setAsk(false); }
  };
  return <>
    <PageHeader title={a?.name ?? "Video Inspection"} intro={a ? `${when(a.created)}. ${a.request.live ? "Monitoring session" : `${a.info.width} by ${a.info.height} px, ${num(a.info.duration_s, 1)} s`}.` : undefined}>
      <div className="page-header__actions"><Link className="button" to="/inspect">New analysis</Link></div>
    </PageHeader>
    {error && <Notice bad title="The analysis could not be loaded"><p>{error} <Link to="/reports">See all sessions</Link></p></Notice>}
    {!a && !error && <Loading>Loading the analysis</Loading>}
    {a && <div className="video-inspection__progress">
      <Status kind={busy ? (a.status === "running" ? "good" : "wait") : a.status === "failed" ? "bad" : "off"}>{ANALYSIS_STATE[a.status]}</Status>
      {busy ? <><progress max={1} value={a.progress} aria-label="Progress" /><span className="u-num">{num(a.progress * 100)} %</span>
        <span className="video-inspection__buttons">
          {!a.request.live && <button disabled={waiting || a.status === "queued"} onClick={() => void command(() => (paused ? api.resume(id) : api.pause(id)))}>{paused ? "Resume" : "Pause"}</button>}
          {!a.request.live && <button className="button--danger" disabled={waiting} onClick={() => setAsk(true)}>Cancel</button>}</span></>
        : <><span className="u-muted">{a.summary?.frames ?? frames.length} {(a.summary?.frames ?? frames.length) === 1 ? "frame" : "frames"} analysed{a.summary?.median_ms ? `, ${num(a.summary.median_ms)} ms each` : ""}</span>
          {frames.length > 0 && <span className="video-inspection__buttons"><ExportLinks id={id} /></span>}</>}
    </div>}
    {(problem || a?.error) && <Notice bad title={problem ? "The command failed" : "The analysis stopped"}><p>{problem || a?.error}</p></Notice>}
    {a && !frames.length && (busy ? <Loading>The first frame will appear here</Loading> : <Empty title="No frame was analysed" action={<button onClick={() => go("/inspect")}>Start another analysis</button>} />)}
    {a && frames.length > 0 && <Inspector a={a} frames={frames} events={events} at={position} setAt={select} busy={busy} follow={follow} onFollow={() => setFollow(true)} />}
    <ConfirmDialog open={ask} danger title="Cancel this analysis?" text="Frames analysed so far are kept. The rest of the recording will not be analysed." action="Cancel analysis" busy={waiting}
      onClose={() => setAsk(false)} onConfirm={() => void command(() => api.cancel(id))} />
  </>;
}

function Inspector({ a, frames, events, at, setAt, busy, follow, onFollow }:
  { a: Analysis; frames: Frame[]; events: StoredEvent[]; at: number; setAt: (i: number) => void; busy: boolean; follow: boolean; onFollow: () => void }) {
  const f = frames[at], [play, setPlay] = useState(false), [tab, setTab] = useState<(typeof TABS)[number][0]>("events");
  const pos = useRef({ at, setAt });
  pos.current = { at, setAt };
  useEffect(() => {
    if (!play) return;
    const t = window.setInterval(() => (pos.current.at + 1 < frames.length ? pos.current.setAt(pos.current.at + 1) : setPlay(false)), Math.max(1000 / a.request.rate_hz, 120));
    return () => window.clearInterval(t);
  }, [play, frames.length, a.request.rate_hz]);
  useEffect(() => { // preload so playback does not flash
    for (const n of frames.slice(at + 1, at + 4)) { const src = pictureOf(a, n); if (src) new Image().src = src; }
  }, [at, frames, a]);

  const react = f.speed.value === null ? null : (f.speed.value / 3.6) * Number(a.request.settings.reaction_time_s);
  const worst = a.summary?.worst_seq;
  const toggle = () => { if (!play && at === frames.length - 1) setAt(0); setPlay(!play); };
  return <>
    <div className="video-inspection__body">
      <div className="video-inspection__view">
      <FrameView frame={f} src={pictureOf(a, f)}>
        <div className="frame-view__bar">
          <button onClick={toggle}><Icon name={play ? "pause" : "play"} size={16} />{play ? "Pause" : "Play"}</button>
          <button onClick={() => setAt(at - 1)} disabled={at === 0} aria-label="Previous frame">Back</button>
          <button onClick={() => setAt(at + 1)} disabled={at === frames.length - 1} aria-label="Next frame">Next</button>
          <input type="range" min={0} max={frames.length - 1} value={at} onChange={(e) => setAt(Number(e.target.value))} aria-label="Frame" aria-valuetext={clock(f.time_s)} />
          <span className="video-inspection__clock">{clock(f.time_s)} frame {f.index}</span>
          {busy && !follow && <button onClick={onFollow}>Follow newest</button>}
        </div>
      </FrameView>
      <Panel title="Speed and risk over the recording" action={worst != null && <button className="button--plain" onClick={() => setAt(Math.max(frames.findIndex((x) => x.seq === worst), 0))}>Go to highest-risk frame</button>}>
        <Timeline frames={frames} at={at} onSelect={setAt} /></Panel>
      </div>
      <Panel title="Assessment" note={`Frame at ${clock(f.time_s)}`}><FramePanel frame={f} source={a.request.speed_source} /></Panel>
    </div>
    <section className="video-inspection__more" aria-label="More about this recording">
      <Tabs id="inspect" label="More about this recording" tabs={TABS} at={tab} onChange={setTab} />
      <div id="inspect-panel" role="tabpanel" aria-labelledby={`inspect-${tab}`} className="video-inspection__tab">
        {tab === "events" && <EventLog events={events} frames={frames} onSelect={setAt} />}
        {tab === "distance" && <><h2>Stopping distance against the road ahead, {clock(f.time_s)}</h2><DistanceRuler stop={f.stopping_distance.value} react={react} credited={f.valid ? f.clear_distance.lower : null}
          estimate={f.clear_distance.value} margin={Number(a.request.settings.standstill_margin_m)} /></>}
        {tab === "objects" && <div className="l-scroll"><table><thead><tr><th>Object</th><th className="u-num">Track</th><th>Position</th><th className="u-num">Distance, estimated</th><th className="u-num">Score</th></tr></thead><tbody>
          {f.objects.map((o, i) => <tr key={i}><td>{capital(o.label)}</td><td className="u-num">{o.track.id}</td><td>{o.in_path ? "In the vehicle path" : o.near_path ? "Beside the path" : "Elsewhere"}</td>
            <td className="u-num">{o.distance_m == null ? "n/a" : `${num(o.distance_m)} m`}</td><td className="u-num">{num(o.score, 2)}</td></tr>)}
          {!f.objects.length && <tr><td colSpan={5}>No objects were detected in this frame. Objects can be missed.</td></tr>}</tbody></table></div>}
        {tab === "frame" && <div className="video-inspection__facts"><Readings>
          <Reading label="Light" kind="estimated" value={`${capital(f.light)}${f.haze ? ", low contrast" : ""}`} from="Judged from the image unless declared in Settings. Rain and wet surfaces are not detected." />
          <Reading label="Horizon" value={`row ${num(f.horizon_row)}`} from={`Source: ${f.horizon_source}`} />
          <Reading label="Path" value={f.path_source} />
          <Reading label="Processing time" kind="measured" value={`${num(f.timings_ms.total)} ms`} />
        </Readings></div>}
      </div>
    </section>
  </>;
}
