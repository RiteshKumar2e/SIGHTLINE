import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FramePanel } from "../components/FramePanel";
import { FrameView } from "../components/FrameView";
import { Notice } from "../components/Notice";
import { NumberField } from "../components/NumberField";
import { PageHeader } from "../components/PageHeader";
import { Timeline } from "../components/Timeline";
import { useAnalysis } from "../hooks/useAnalysis";
import { useLiveCamera } from "../hooks/useLiveCamera";
import { useLoad } from "../hooks/useLoad";
import { api } from "../services/api";
import "../styles/live-analysis.css";
import type { Sample, Video } from "../types";
import { setCurrentId } from "../utils/current";
import { fieldOk, num, parseNumber } from "../utils/format";

export function LiveAnalysis() {
  const [mode, setMode] = useState<"video" | "camera">("video");
  return <>
    <PageHeader title="Live analysis" intro="Watch results arrive frame by frame, from a recording or from a camera on this device." />
    <div className="live-analysis__modes" role="group" aria-label="Source">
      {(["video", "camera"] as const).map((m) =>
        <button key={m} aria-pressed={mode === m} className="live-analysis__mode" onClick={() => setMode(m)}>{m === "video" ? "Recording" : "Camera"}</button>)}
    </div>
    {mode === "video" ? <FromVideo /> : <FromCamera />}
  </>;
}

function FromVideo() {
  const [video, setVideo] = useState<Video | null>(null);
  const [running, setRunning] = useState<string | null>(null);
  if (running) return <Running id={running} onNew={() => { setRunning(null); setVideo(null); }} />;
  if (video) return <Configure video={video} onBack={() => setVideo(null)} onStart={setRunning} />;
  return <Choose onVideo={setVideo} />;
}

function Choose({ onVideo }: { onVideo: (v: Video) => void }) {
  const samples = useLoad(api.samples);
  const [file, setFile] = useState<File | null>(null), [log, setLog] = useState<File | null>(null);
  const [busy, setBusy] = useState(""), [error, setError] = useState("");
  const run = async (what: string, f: () => Promise<Video>) => {
    setBusy(what);
    setError("");
    try { onVideo(await f()); } catch (e) { setError((e as Error).message); setBusy(""); }
  };
  const pick = (s: Sample) => run(s.key, async () => ({ ...(await api.useSample(s.key)), sample: s }));
  return <div className="l-halves">
    <form className="l-stack" onSubmit={(e) => { e.preventDefault(); if (file) run("upload", () => api.upload(file, log)); }}>
      <h2>Your recording</h2>
      <div><label htmlFor="file">Road video</label>
        <input id="file" type="file" accept=".mp4,.mov,.avi,.mkv,.webm" required onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <p className="field__help">MP4, MOV, AVI, MKV or WebM. Camera fixed behind the windscreen, facing forward.</p></div>
      <div><label htmlFor="log">Vehicle speed log (optional)</label>
        <input id="log" type="file" accept=".csv" onChange={(e) => setLog(e.target.files?.[0] ?? null)} />
        <p className="field__help">CSV with columns time_s and speed_kmh, for example from a GPS logger. Without it you can enter a hypothetical speed.</p></div>
      {error && <p className="u-error" role="alert">{error}</p>}
      <div><button className="button--primary" disabled={!file || !!busy}>{busy === "upload" ? "Uploading" : "Continue"}</button></div>
    </form>
    <div><h2>Sample recordings</h2>
      {samples.data && !samples.data.length && <Notice><p>No samples are installed. Run <code>python scripts/fetch_samples.py</code>.</p></Notice>}
      {samples.error && <p className="u-error">{samples.error}</p>}
      {samples.data?.map((s) => <div className="live-analysis__sample" key={s.key}>
        <div><h3>{s.title}</h3><p>{s.description}</p>
          <p className="live-analysis__credit">{s.attribution}, {s.license}. <a href={s.source_url} target="_blank" rel="noreferrer">Source</a></p></div>
        <button onClick={() => pick(s)} disabled={!!busy} aria-label={`Use ${s.title}`}>{busy === s.key ? "Opening" : "Use"}</button></div>)}
    </div>
  </div>;
}

function Configure({ video, onBack, onStart }: { video: Video; onBack: () => void; onStart: (id: string) => void }) {
  const cfg = useLoad(api.settings), s = video.sample, d = video.info.duration_s;
  const [source, setSource] = useState<"none" | "simulated" | "log">(video.has_speed_log ? "log" : "simulated");
  const [speed, setSpeed] = useState(String(s?.simulated_speed_kmh ?? 60));
  const [rate, setRate] = useState(String(s?.rate_hz ?? 2)), [start, setStart] = useState("0"), [end, setEnd] = useState("");
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const known = Object.entries(video.suggested ?? {});
  const ok = !!cfg.data && fieldOk(rate, 0.2, 15) && fieldOk(start, 0, d || undefined) && fieldOk(end, 0.1, undefined, true)
    && (source !== "simulated" || fieldOk(speed, 0, 200));
  const launch = async () => {
    setBusy(true);
    setError("");
    try {
      const { id } = await api.start({
        video_id: video.id, rate_hz: parseNumber(rate)!, start_s: parseNumber(start)!, end_s: parseNumber(end), speed_source: source,
        simulated_speed_kmh: source === "simulated" ? parseNumber(speed) : null, settings: { ...cfg.data!.settings, ...video.suggested },
      });
      setCurrentId(id);
      onStart(id);
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };
  return <form className="l-stack" onSubmit={(e) => { e.preventDefault(); if (ok) launch(); }}>
    <div><h2>{video.name}</h2><p className="u-muted">{video.info.width} by {video.info.height} px, {num(d, 1)} s at {num(video.info.fps)} frames per second</p></div>
    {known.length > 0 && <Notice><p>This sample comes with its own settings: {known.map(([k, v]) => `${k.replaceAll("_", " ")} ${v}`).join(", ")}.</p></Notice>}
    <fieldset><legend>Vehicle speed</legend>
      {video.has_speed_log && <label className="choice"><input type="radio" name="src" checked={source === "log"} onChange={() => setSource("log")} />Measured, from the supplied speed log</label>}
      <label className="choice"><input type="radio" name="src" checked={source === "simulated"} onChange={() => setSource("simulated")} />Simulation mode: I enter a hypothetical speed</label>
      <label className="choice"><input type="radio" name="src" checked={source === "none"} onChange={() => setSource("none")} />No speed. Advice is given, risk is not assessed</label>
    </fieldset>
    <div className="fields">
      {source === "simulated" && <NumberField id="speed" label="Hypothetical speed" unit="km/h" min={0} max={200} value={speed} onChange={setSpeed} />}
      <NumberField id="rate" label="Frames analysed per second of video" min={0.2} max={15} value={rate} onChange={setRate} help={d ? `About ${Math.ceil(d * (parseNumber(rate) ?? 0))} frames` : undefined} />
      <NumberField id="start" label="Start" unit="s" min={0} max={Math.floor(d * 10) / 10 || undefined} value={start} onChange={setStart} />
      <NumberField id="end" label="End" unit="s" min={0.1} optional value={end} onChange={setEnd} help="Blank means the end of the video" />
    </div>
    <p>Camera height, field of view and friction come from <Link to="/settings">Settings</Link>. Wrong camera values give wrong distances.</p>
    {(error || cfg.error) && <p className="u-error" role="alert">{error || cfg.error}</p>}
    <div className="l-row"><button className="button--primary" disabled={!ok || busy}>Start analysis</button><button type="button" onClick={onBack}>Choose another video</button></div>
  </form>;
}

const STATUS = { queued: "Waiting for an earlier analysis", running: "Analysing", done: "Complete", failed: "Failed", cancelled: "Cancelled" };

function Running({ id, onNew }: { id: string; onNew: () => void }) {
  const { analysis: a, frames, error } = useAnalysis(id);
  const [cancelling, setCancelling] = useState(false);
  const f = frames.at(-1) ?? null, busy = !a || a.status === "queued" || a.status === "running", problem = error || a?.error;
  const cancel = () => { setCancelling(true); api.cancel(id).catch(() => setCancelling(false)); };
  return <>
    <div className="live-analysis__progress">
      <span role="status">{a ? STATUS[a.status] : "Starting"}</span>
      <progress max={1} value={a?.progress ?? 0} aria-label="Progress" />
      {busy ? <button disabled={cancelling} onClick={cancel}>{cancelling ? "Stopping" : "Cancel"}</button>
        : <>{frames.length > 0 && <Link className="button button--primary" to={`/inspect/${id}`}>Inspect frames</Link>}<button onClick={onNew}>New analysis</button></>}
    </div>
    {problem && <p className="u-error" role="alert">{problem}</p>}
    <div className="l-split">
      <FrameView frame={f} src={f && api.imageUrl(id, f.seq)} waiting={busy ? undefined : "No frame was processed."} />
      {f && a && <FramePanel frame={f} source={a.request.speed_source} />}
    </div>
    {frames.length > 1 && <section className="l-section"><h2>So far</h2><Timeline frames={frames} at={frames.length - 1} /></section>}
  </>;
}

function FromCamera() {
  const [text, setText] = useState(""), [speed, setSpeed] = useState<number | null>(null);
  const ok = fieldOk(text, 0, 200, true);
  useEffect(() => { if (ok) setSpeed(parseNumber(text)); }, [text, ok]);
  const cam = useLiveCamera(speed), f = cam.shot?.frame ?? null;
  return <div className="l-split">
    <div className="l-stack">
      <video ref={cam.video} muted playsInline className="live-analysis__source" aria-hidden="true" tabIndex={-1} />
      <FrameView frame={f} src={cam.shot?.src ?? null} waiting={cam.state === "off" ? "The camera is off." : "Waiting for the first result."} />
      {cam.error && <p className="u-error" role="alert">{cam.error}</p>}
      <div className="l-row">
        {cam.state === "off" ? <button className="button--primary" onClick={cam.start}>Start camera</button> : <button onClick={cam.stop}>Stop camera</button>}
        {f && <span className="u-muted">{num(f.timings_ms.total)} ms per frame</span>}
      </div>
    </div>
    <div className="l-stack">
      <NumberField id="live-speed" label="Hypothetical speed" unit="km/h" min={0} max={200} optional value={text} onChange={setText}
        help="There is no speed sensor in a browser. Leave blank to get advice without a risk state." />
      {f ? <FramePanel frame={f} source={f.speed.value === null ? "none" : "simulated"} />
        : <p>Frames go to the backend you are running and are not stored. Point the camera at a road, or at a screen playing road footage, with the camera level.</p>}
    </div>
  </div>;
}
