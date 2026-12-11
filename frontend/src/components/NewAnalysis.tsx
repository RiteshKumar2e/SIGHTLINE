import { useState } from "react";
import { Link } from "react-router-dom";
import { useLoad } from "../hooks/useLoad";
import { useSystem } from "../hooks/useSystem";
import { api } from "../services/api";
import "../styles/new-analysis.css";
import type { Sample, Video } from "../types";
import { ANALYSIS_STATE, fieldOk, num, parseNumber, when } from "../utils/format";
import { Notice } from "./Notice";
import { NumberField } from "./NumberField";
import { Panel } from "./Panel";
import { useToast } from "./Toasts";

const MAX_MB = 500;
const ALLOWED_EXT = /\.(mp4|mov|avi|mkv|webm)$/i;

/** Two steps: choose a recording, then say what is known about the vehicle's speed. */
export function NewAnalysis({ onStart }: { onStart: (id: string) => void }) {
  const [video, setVideo] = useState<Video | null>(null);
  return video ? <Configure video={video} onBack={() => setVideo(null)} onStart={onStart} /> : <Choose onVideo={setVideo} />;
}

function Choose({ onVideo }: { onVideo: (v: Video) => void }) {
  const samples = useLoad(api.samples), list = useLoad(api.analyses), toast = useToast(), away = useSystem().status?.database.message;
  const done = list.data?.filter((a) => !a.request.live) ?? [];
  const [file, setFile] = useState<File | null>(null), [log, setLog] = useState<File | null>(null);
  const [busy, setBusy] = useState(""), [error, setError] = useState("");
  const run = async (what: string, f: () => Promise<Video>) => {
    setBusy(what);
    setError("");
    try {
      const v = await f();
      toast({ title: "Recording ready", detail: v.name });
      onVideo(v);
    } catch (e) { setError((e as Error).message); setBusy(""); }
  };
  const pick = (s: Sample) => run(s.key, async () => ({ ...(await api.useSample(s.key)), sample: s }));
  const onFile = (f: File | null) => {
    setError("");
    if (f && !ALLOWED_EXT.test(f.name)) { setError("Choose an MP4, MOV, AVI, MKV, or WebM video file."); setFile(null); return; }
    if (f && f.size > MAX_MB * 1024 * 1024) { setError(`Video file must be under ${MAX_MB} MB.`); setFile(null); return; }
    setFile(f);
  };
  return <>
    {error && <div className="new-analysis__alert"><Notice bad title="The recording could not be opened"><p>{error}</p></Notice></div>}
    {away && <div className="new-analysis__alert"><Notice warn title="Recordings cannot be analysed now"><p>{away} Their results have nowhere to be kept. Live monitoring works without the database.</p></Notice></div>}
    <div className="new-analysis">
      <Panel title="Your recording"><form className="l-stack" onSubmit={(e) => { e.preventDefault(); if (!file) { setError("Select a road video file first."); return; } void run("upload", () => api.upload(file, log)); }}>
        <div><label htmlFor="file" className="field__label">Road video</label>
          <input id="file" type="file" accept=".mp4,.mov,.avi,.mkv,.webm" required onChange={(e) => onFile(e.target.files?.[0] ?? null)} />
          <p className="field__help">MP4, MOV, AVI, MKV or WebM. Camera fixed behind the windscreen, facing forward.</p></div>
        <div><label htmlFor="log" className="field__label">Vehicle speed log, optional</label>
          <input id="log" type="file" accept=".csv" onChange={(e) => setLog(e.target.files?.[0] ?? null)} />
          <p className="field__help">CSV with columns time_s and speed_kmh, for example from a GPS logger.</p></div>
        <div><button className="button--primary" disabled={!file || !!busy || !!away} aria-busy={busy === "upload"}>{busy === "upload" ? "Uploading" : "Upload and continue"}</button></div>
      </form></Panel>
      <Panel title="Sample recordings" note="Openly licensed"><div className="new-analysis__samples">
        {samples.error && <p className="u-error">{samples.error}</p>}
        {samples.data && !samples.data.length && <Notice><p>No samples are installed. In the backend folder, run <code>npm run samples</code>.</p></Notice>}
        {samples.data?.map((s) => <div className="new-analysis__sample" key={s.key}>
          <div><h3>{s.title}</h3><p className="u-small">{s.description}</p>
            <p className="new-analysis__credit">{s.attribution}, {s.license}. <a href={s.source_url} target="_blank" rel="noreferrer">Source</a></p></div>
          <button onClick={() => void pick(s)} disabled={!!busy || !!away} aria-label={`Use ${s.title}`}>{busy === s.key ? "Opening" : "Use"}</button></div>)}
      </div></Panel>
    </div>
    {done.length > 0 && <Panel title="Analysed recordings" action={<Link to="/reports">All reports</Link>} flush className="l-section">
      <div className="l-scroll"><table><thead><tr><th>Recording</th><th>Started</th><th className="new-analysis__wide">Status</th><th className="u-num">Frames</th></tr></thead>
        <tbody>{done.slice(0, 8).map((a) => <tr key={a.id}><td><Link to={`/inspect/${a.id}`}>{a.name}</Link></td><td className="new-analysis__when">{when(a.created)}</td><td className="new-analysis__wide">{ANALYSIS_STATE[a.status]}</td><td className="u-num">{a.summary?.frames ?? "n/a"}</td></tr>)}</tbody></table></div></Panel>}
  </>;
}

function Configure({ video, onBack, onStart }: { video: Video; onBack: () => void; onStart: (id: string) => void }) {
  const cfg = useLoad(api.settings), toast = useToast(), s = video.sample, d = video.info.duration_s;
  const [source, setSource] = useState<"none" | "simulated" | "log">(video.has_speed_log ? "log" : "none");
  const [speed, setSpeed] = useState(String(s?.simulated_speed_kmh ?? ""));
  const [rate, setRate] = useState(String(s?.rate_hz ?? 2)), [start, setStart] = useState("0"), [end, setEnd] = useState("");
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const known = Object.entries(video.suggested ?? {});
  const ok = !!cfg.data && fieldOk(rate, 0.2, 15) && fieldOk(start, 0, d || undefined) && fieldOk(end, 0.1, undefined, true)
    && (source !== "simulated" || fieldOk(speed, 0, 200));
  const launch = async () => {
    const rate_hz = parseNumber(rate), start_s = parseNumber(start);
    if (!cfg.data || rate_hz === null || start_s === null) return;
    setBusy(true);
    setError("");
    try {
      const { id } = await api.start({
        video_id: video.id, rate_hz, start_s, end_s: parseNumber(end), speed_source: source,
        simulated_speed_kmh: source === "simulated" ? parseNumber(speed) : null, settings: { ...cfg.data.settings, ...video.suggested },
      });
      toast({ title: "Analysis started", detail: video.name });
      onStart(id);
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };
  return <Panel title={video.name} note={`${video.info.width} by ${video.info.height} px, ${num(d, 1)} s at ${num(video.info.fps)} frames per second`}><form className="l-stack new-analysis__configure" onSubmit={(e) => { e.preventDefault(); if (ok) void launch(); }}>
    {known.length > 0 && <Notice small><p>This sample comes with its own settings: {known.map(([k, v]) => `${k.replaceAll("_", " ")} ${v}`).join(", ")}.</p></Notice>}
    <fieldset><legend>Vehicle speed</legend>
      {video.has_speed_log && <label className="choice"><input type="radio" name="src" checked={source === "log"} onChange={() => setSource("log")} />Measured, from the supplied speed log</label>}
      <label className="choice"><input type="radio" name="src" checked={source === "none"} onChange={() => setSource("none")} />Not known. Advice is given, risk is not assessed</label>
      <label className="choice"><input type="radio" name="src" checked={source === "simulated"} onChange={() => setSource("simulated")} />Hypothetical speed that I enter</label>
    </fieldset>
    <div className="fields">
      {source === "simulated" && <NumberField id="speed" label="Hypothetical speed" unit="km/h" min={0} max={200} value={speed} onChange={setSpeed} />}
      <NumberField id="rate" label="Frames per second to analyse" min={0.2} max={15} value={rate} onChange={setRate} help={d ? `About ${Math.ceil(d * (parseNumber(rate) ?? 0))} frames in total` : undefined} />
      <NumberField id="start" label="Start" unit="s" min={0} max={Math.floor(d * 10) / 10 || undefined} value={start} onChange={setStart} />
      <NumberField id="end" label="End" unit="s" min={0.1} optional value={end} onChange={setEnd} help="Blank means the end of the video" />
    </div>
    <p className="u-small">Camera height, field of view and friction come from <Link to="/settings">Settings</Link>. Wrong camera values give wrong distances.</p>
    {(error || cfg.error) && <Notice bad title="The analysis could not start"><p>{error || cfg.error}</p></Notice>}
    <div className="l-row"><button className="button--primary" disabled={!ok || busy} aria-busy={busy}>{busy ? "Starting" : "Start analysis"}</button><button type="button" onClick={onBack}>Choose another video</button></div>
  </form></Panel>;
}
