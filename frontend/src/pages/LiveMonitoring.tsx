import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import { ConfirmDialog, Sheet } from "../components/Dialog";
import { EventList } from "../components/EventList";
import { Annotations } from "../components/FrameView";
import { Icon } from "../components/Icon";
import { LivePanel } from "../components/LivePanel";
import { Notice, SpeedMode } from "../components/Notice";
import { NumberField } from "../components/NumberField";
import { Panel } from "../components/Panel";
import { Reading, Readings } from "../components/Readings";
import { RiskMark } from "../components/RiskMark";
import { Status, Tabs, type StatusKind } from "../components/Status";
import { useToast } from "../components/Toasts";
import { useLoad } from "../hooks/useLoad";
import { PHONE, useMedia } from "../hooks/useMedia";
import { useSystem } from "../hooks/useSystem";
import { api } from "../services/api";
import { LiveMonitor, type LiveEvent, type LiveState } from "../services/liveMonitor";
import type { SpeedMode as Mode } from "../services/socket";
import "../styles/live-monitoring.css";
import type { OutputState, Spread } from "../types";
import { advice, capital, duration, fieldOk, num, parseNumber, SEVERITY, STATE, timeOfDay } from "../utils/format";
import { preferences, setPreferences, usePreferences } from "../utils/preferences";
import { playAlert, prepareSound, soundState, watchSound } from "../utils/sound";

const LATE_AFTER_MS = 2500;
const RANK = { notice: 0, caution: 1, warning: 2, critical: 3 };
const TABS = [["events", "Event timeline"], ["detections", "Detections"], ["performance", "Performance"], ["session", "Session"]] as const;
type Tab = (typeof TABS)[number][0];

const MODE_HELP: Record<Mode, string> = {
  none: "Advice is given, but risk cannot be assessed.", sensor: "Needs location permission. Most laptops have no speed reading.",
  manual: "For testing. It is never shown as a measurement.",
};
const SENSOR_TEXT: Record<LiveState["sensor"], string> = {
  off: "", waiting: "Waiting for a position", receiving: "Receiving speed", "no-speed": "The receiver reports no speed",
  denied: "Location permission was refused", unavailable: "No position is available",
};

/** Ticks twice a second, so "delayed" and the running time stay right even when no result arrives. */
function useClock(on: boolean): number {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (!on) return;
    const t = window.setInterval(() => setNow(performance.now()), 500);
    return () => window.clearInterval(t);
  }, [on]);
  return now;
}

function processing(s: LiveState, now: number): { kind: StatusKind; text: string } {
  switch (s.phase) {
    case "idle": return { kind: "off", text: "Not monitoring" };
    case "starting": return { kind: "wait", text: "Starting" };
    case "paused": return { kind: "off", text: "Paused" };
    case "suspended": return { kind: "off", text: "Suspended in background" };
    case "reconnecting": return { kind: "bad", text: "Connection lost, reconnecting" };
    case "running":
      if (!s.result) return { kind: "wait", text: "Waiting for the first result" };
      return now - s.resultAt > LATE_AFTER_MS ? { kind: "wait", text: "Processing delayed" } : { kind: "good", text: "Analysing" };
  }
}

/** The speed reading from this device, with how good and how old it is. Old readings are not used by the server either. */
function sensorText(s: LiveState, now: number): string {
  const age = (now - s.sensorAt) / 1000;
  if (!s.sensorAt || s.sensor === "denied" || s.sensor === "unavailable") return SENSOR_TEXT[s.sensor];
  if (age > 3) return `Last reading ${num(age)} s ago, too old to use`;
  const near = s.sensorAccuracy === null ? "" : `, position within ${num(s.sensorAccuracy)} m${s.sensorAccuracy > 50 ? ", too vague to use" : ""}`;
  return `${SENSOR_TEXT[s.sensor]}${s.sensorKmh === null ? "" : `, ${num(s.sensorKmh)} km/h`}${near}`;
}

export function LiveMonitoring() {
  const toast = useToast(), { link, status: system } = useSystem(), prefs = usePreferences(), phone = useMedia(PHONE);
  const monitor = useMemo(() => new LiveMonitor((e: LiveEvent) => {
    const p = preferences();
    if (RANK[e.severity] < RANK[p.alertFrom]) return;
    if (p.popups) toast({ title: e.title, detail: e.detail, kind: e.severity === "critical" ? "critical" : "warn" });
    if (p.sound) playAlert(e.severity);
  }), [toast]);
  const s = useSyncExternalStore(monitor.subscribe, monitor.snapshot), sound = useSyncExternalStore(watchSound, soundState);
  useEffect(() => monitor.mount(), [monitor]);

  const samples = useLoad(api.samples);
  const [source, setSource] = useState<"device" | "recording">("device"), [sample, setSample] = useState("");
  const [mode, setMode] = useState<Mode>("none"), [speedText, setSpeedText] = useState("");
  const [view, setView] = useState<"live" | "analysed">("analysed"), [tab, setTab] = useState<Tab>("events");
  const [sheet, setSheet] = useState(false), [askClear, setAskClear] = useState(false);
  const running = s.phase === "running", active = s.phase !== "idle", now = useClock(active);
  const state = processing(s, now), fresh = running && s.result && now - s.resultAt <= LATE_AFTER_MS ? s.result : null;
  const noResult: OutputState | null = fresh ? null : s.problem && active ? "PROCESSING_ERROR" : running && s.source === "device" && !s.cameraOn ? "SENSOR_UNAVAILABLE" : active && s.phase !== "starting" ? "INSUFFICIENT_DATA" : null;
  const speedOk = mode !== "manual" || fieldOk(speedText, 0, 200);
  const chosen = sample || samples.data?.[0]?.key || "";
  const testing = active ? s.source === "recording" : source === "recording";
  const still = testing || (view === "analysed" && !!s.picture); // markings fit this picture exactly; the moving preview has already changed

  useEffect(() => { if (speedOk) monitor.setSpeed(mode, parseNumber(speedText)); }, [monitor, mode, speedText, speedOk]);
  useEffect(() => { if (s.saved) toast({ title: "Session saved", detail: <Link to={s.savedPictures ? `/inspect/${s.saved}` : `/reports/${s.saved}`}>Open it</Link> }); }, [s.saved, s.savedPictures, toast]);
  useEffect(() => { if (s.notice) { toast({ title: s.notice }); monitor.dismissNotice(); } }, [s.notice, toast, monitor]);
  useEffect(() => { if (!active) setSheet(false); }, [active]);

  const begin = () => {
    if (prefs.sound) prepareSound();
    void monitor.start(source, source === "recording" ? chosen : "");
  };
  const cannot = active ? "" : link === "connecting" ? "Connecting to the backend." : link === "lost" ? "The backend is not connected."
    : system?.backend === "error" ? `The road models are not available. ${system.message}`
    : system?.live ? "Monitoring is already running in another window or on another device."
    : !speedOk ? "Enter the hypothetical speed, or choose another speed source." : "";

  const setup = <div className="live-monitoring__setup">
    {!active && <fieldset><legend>Source</legend>
      <label className="choice"><input type="radio" name="source" checked={source === "device"} onChange={() => setSource("device")} />Camera on this device</label>
      <label className="choice"><input type="radio" name="source" checked={source === "recording"} disabled={!samples.data?.length} onChange={() => setSource("recording")} />
        <span>Recorded test footage<span className="field__help"> {samples.data?.length === 0 ? "None installed. Run npm run samples in the backend folder." : "For trying the system indoors."}</span></span></label>
    </fieldset>}
    {!testing && <div><label htmlFor="camera" className="field__label">Camera</label>
      <select id="camera" value={s.cameraId} disabled={s.phase === "starting"} onChange={(e) => void monitor.chooseCamera(e.target.value)}>
        <option value="">Automatic, rear camera if present</option>{s.cameras.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></div>}
    {testing && !active && <div><label htmlFor="sample" className="field__label">Recording</label>
      <select id="sample" value={chosen} onChange={(e) => setSample(e.target.value)}>{samples.data?.map((x) => <option key={x.key} value={x.key}>{x.title}</option>)}</select></div>}
    <div><label htmlFor="mode" className="field__label">Vehicle speed</label>
      <select id="mode" value={mode} onChange={(e) => setMode(e.target.value as Mode)}>
        <option value="none">Not available</option><option value="sensor">Measured by this device (GPS)</option><option value="manual">Hypothetical, typed in</option></select>
      <p className="field__help">{MODE_HELP[mode]}</p></div>
    {mode === "manual" && <NumberField id="speed" label="Hypothetical speed" unit="km/h" min={0} max={200} value={speedText} onChange={setSpeedText} />}
    {mode !== "none" && <div className="l-row"><SpeedMode source={mode} />{mode === "sensor" && active && <span className="u-small">{sensorText(s, now)}</span>}</div>}
    <div className="live-monitoring__keep">
      <label className="choice"><input type="checkbox" checked={prefs.record} disabled={active} onChange={(e) => setPreferences({ record: e.target.checked })} />
        <span>Keep every analysed picture<span className="field__help"> Off by default. {prefs.history ? "A summary and the events are kept either way." : "Session history is off in Settings, so nothing else is kept."}</span></span></label>
      <label className="choice"><input type="checkbox" checked={prefs.sound} onChange={(e) => { if (e.target.checked) prepareSound(); setPreferences({ sound: e.target.checked }); }} />
        <span>Sound for new warnings{prefs.sound && active && sound !== "ready" && <span className="field__help"> {sound === "blocked" ? "The browser is holding sound back. Switch this off and on again." : "This browser cannot play tones."}</span>}</span></label>
    </div>
  </div>;

  const shown: Tab = tab === "session" && !active ? "events" : tab;
  const details = <>
    <Tabs id="live" label="Monitoring details" tabs={active ? TABS : TABS.filter(([k]) => k !== "session")} at={shown} onChange={setTab} />
    <div id="live-panel" role="tabpanel" aria-labelledby={`live-${shown}`} className="live-monitoring__tab">
      {shown === "events" && <Events events={s.events} onClear={() => setAskClear(true)} />}
      {shown === "detections" && <Detections result={fresh} />}
      {shown === "performance" && <Performance s={s} fresh={fresh} />}
      {shown === "session" && setup}
    </div>
  </>;

  return <div className={`live-monitoring${active ? " live-monitoring--active" : ""}`}>
    <h1 className="u-hidden">Live Monitoring</h1>
    <div className="live-monitoring__layout">
      <div className="live-monitoring__main">
        <section className="live-monitoring__console" aria-label="Camera">
          <div className="live-monitoring__hud">
            <span role="status"><Status kind={state.kind}>{state.text}</Status></span>
            {active && s.startedAt && <span className="live-monitoring__time">{duration((Date.now() - s.startedAt) / 1000)}</span>}
            {testing ? <span className="live-monitoring__testing">Test footage, not the road ahead</span>
              : <span className="live-monitoring__camera"><Status kind={s.cameraOn ? "good" : "off"}>{s.cameraOn ? "Camera on" : "Camera off"}</Status></span>}
            {active && <span className="live-monitoring__stamp">{fresh ? `Frame of ${timeOfDay(fresh.captured_at)}` : "No current frame"}</span>}
          </div>
          <div className={`live-monitoring__stage${s.result && s.result.frame.overlay.width > s.result.frame.overlay.height ? " live-monitoring__stage--wide" : ""}`}>
            <video ref={monitor.attach} muted playsInline autoPlay aria-label="Camera preview"
              className={`live-monitoring__video${still || !s.cameraOn ? " live-monitoring__video--hidden" : ""}`} />
            {still && s.picture && <img className="live-monitoring__picture" src={s.picture} alt="Latest analysed frame" />}
            {fresh && <Annotations frame={fresh.frame} />}
            {!s.picture && !s.cameraOn && <div className="live-monitoring__empty">
              {s.phase === "starting" && !testing ? <p>Waiting for the camera. Your browser may ask for permission.</p>
                : active ? <p>Waiting for the first analysed frame.</p>
                : testing ? <><p className="live-monitoring__empty-title">Ready for a test</p><p>The chosen recording is analysed as if it came from a camera.</p></>
                : <><p className="live-monitoring__empty-title">The camera is off</p><p>Fix the device behind the windscreen with a level, unobstructed view of the road. Pictures go to your own SIGHTLINE server and are not stored unless you choose to keep them.</p></>}</div>}
            {active && !running && s.phase !== "starting" && <div className="live-monitoring__halt"><p><strong>{state.text}.</strong> The road is not being analysed.</p></div>}
          </div>
          {active && <dl className="live-monitoring__figures">
            <div><dt>Analysed</dt><dd>{num(fresh?.metrics.analysed_fps, 1)}{fresh?.metrics.analysed_fps != null && " fps"}</dd></div>
            <div><dt>Inference</dt><dd>{num(fresh?.metrics.inference_ms)}{fresh && " ms"}</dd></div>
            <div><dt>Delay to screen</dt><dd>{fresh && s.roundTrip !== null ? `${num(s.roundTrip / 1000, 1)} s` : "n/a"}</dd></div>
            <div><dt>Skipped</dt><dd>{fresh ? `${fresh.metrics.skipped} of ${fresh.metrics.received}` : "n/a"}</dd></div>
          </dl>}
          <div className="live-monitoring__controls">
            {!active ? <button className="button--primary live-monitoring__start" disabled={!!cannot || (testing && !chosen)} onClick={begin}><Icon name="play" />{testing ? "Start test" : "Start monitoring"}</button> : <>
              {s.phase === "paused" ? <button className="button--primary" onClick={() => void monitor.resume()}><Icon name="play" />Resume</button>
                : <button className="live-monitoring__key" disabled={!running} onClick={() => void monitor.pause()}><Icon name="pause" />Pause</button>}
              <button className="live-monitoring__key live-monitoring__stop" onClick={() => void monitor.stop()}><Icon name="stop" />Stop</button></>}
            {!testing && s.cameras.length > 1 && <button className="live-monitoring__key" disabled={s.phase === "starting"} onClick={() => void monitor.flip()} aria-label="Switch camera">
              <Icon name="flip" /><span className="live-monitoring__wide">Switch camera</span></button>}
            {active && !testing && !phone && <div role="group" aria-label="Preview" className="live-monitoring__views">
              <button className="live-monitoring__key" aria-pressed={view === "analysed"} onClick={() => setView("analysed")} title="The exact frame each result belongs to">Analysed frame</button>
              <button className="live-monitoring__key" aria-pressed={view === "live"} onClick={() => setView("live")} title="Moving picture. The markings trail behind it">Live picture</button></div>}
            {phone && active && <button className="live-monitoring__key" aria-haspopup="dialog" onClick={() => setSheet(true)}>Details</button>}
          </div>
        </section>

        {phone && active && <div className="live-monitoring__glance">
          {fresh ? <>{fresh.frame.recommended_speed.value === null ? <p><strong>No speed advice</strong><br /><span className="u-small u-muted">{STATE[fresh.frame.state]}</span></p>
            : <p className="live-monitoring__glance-speed"><strong>{advice(fresh.frame.recommended_speed.value)}</strong> km/h<br />
              <span>{fresh.safe_range ? "recommended maximum" : "held from the last clear view"}, {STATE[fresh.frame.state].toLowerCase()}</span></p>}<RiskMark risk={fresh.frame.risk} /><p className="live-monitoring__glance-text">{fresh.frame.risk_text}</p></>
            : <p className="u-muted">{state.text}</p>}
        </div>}
        {cannot && <p className="u-muted u-small">{cannot}</p>}
        {s.problem && <Notice bad title={s.problem.title}><p>{s.problem.detail}</p></Notice>}
        {system?.database.message && (prefs.history || prefs.record) && <Notice warn small title={fresh?.history === "waiting" ? "Results are waiting for the database" : "This session is not being saved"}><p>{system.database.message}</p></Notice>}
        {active && view === "live" && !testing && <p className="u-small u-muted">Markings trail the moving picture{s.roundTrip ? ` by about ${num(s.roundTrip / 1000, 1)} s` : ""}. Choose the analysed frame to see them in place.</p>}
        {phone && !active && <Panel title="Session setup">{setup}</Panel>}
        {!(phone && active) && (active || s.events.length > 0) && <section className="live-monitoring__details" aria-label="Session details">{details}</section>}
        {!active && !s.events.length && <section className="live-monitoring__before"><h2>Before you start</h2><ul>
          <li>Enter the height of the camera and its angle in <Link to="/settings">Settings</Link>. Distances depend on both.</li>
          <li>Keep this page open and in front. Monitoring stops when you leave it and is held while it is in the background.</li>
          <li>Set it up when parked, or let a passenger use it. Do not operate this page while driving.</li></ul></section>}
      </div>
      {!phone && (active ? <Panel title="Assessment" className="live-monitoring__side"><LivePanel result={fresh} state={noResult} /></Panel>
        : <Panel title="Session setup" className="live-monitoring__side">{setup}</Panel>)}
    </div>
    {active && <p className="live-monitoring__safety">Do not operate this page while driving. Distances and speeds are estimates from one camera.</p>}

    <Sheet open={sheet} title="Details" onClose={() => setSheet(false)}><div className="l-stack"><LivePanel result={fresh} state={noResult} />{details}</div></Sheet>
    <ConfirmDialog open={askClear} title="Clear finished events?" text="Events that have ended are removed from this list. Saved sessions are not affected." action="Clear events"
      onClose={() => setAskClear(false)} onConfirm={() => { monitor.clearEvents(); setAskClear(false); }} />
  </div>;
}

function Events({ events, onClear }: { events: LiveEvent[]; onClear: () => void }) {
  const [level, setLevel] = useState("all"), shown = events.filter((e) => level === "all" || (level === "active" ? e.active : e.severity === level));
  return <>
    <div className="l-row l-row--between">
      <div className="live-monitoring__filter"><label htmlFor="level" className="u-hidden">Show events</label>
        <select id="level" value={level} onChange={(e) => setLevel(e.target.value)}><option value="all">All events</option><option value="active">Active now</option>
          {(["critical", "warning", "caution", "notice"] as const).map((x) => <option key={x} value={x}>{SEVERITY[x]}</option>)}</select></div>
      <button className="button--plain" disabled={!events.some((e) => !e.active)} onClick={onClear}>Clear finished events</button>
    </div>
    <EventList none={events.length ? "No event matches this filter." : "No events in this session."} rows={shown.map((e) => ({
      key: e.uid, time: timeOfDay(e.started), severity: e.severity, title: e.title, detail: e.detail,
      meta: <>{e.state === "confirmed" ? "New" : e.active ? "Active" : `Ended ${timeOfDay(e.updated)}`}{e.confidence !== null && <><br /> Score {num(e.confidence, 2)}</>}</>,
    }))} />
  </>;
}

function Detections({ result }: { result: LiveState["result"] }) {
  const list = result?.frame.objects ?? [], lost = result?.frame.lost_objects ?? 0;
  if (!list.length) return <p className="u-muted">{result ? "Nothing was detected in the latest frame. Objects can be missed." : "Detections from the latest analysed frame appear here."}</p>;
  return <div className="l-scroll"><table><thead><tr><th>Object</th><th>Track</th><th>Position</th><th className="u-num">Distance, estimated</th><th className="u-num">Score</th></tr></thead>
    <tbody>{list.map((o) => <tr key={o.track.id}><td>{capital(o.label)}</td><td>{o.track.id}{o.track.state === "new" ? ", new" : `, followed for ${num(o.track.age_s, 1)} s`}</td><td>{o.in_path ? "In the vehicle path" : o.near_path ? "Beside the path" : "Elsewhere"}</td>
      <td className="u-num">{o.distance_m === null ? "n/a" : `${num(o.distance_m)} m`}</td><td className="u-num">{num(o.score, 2)}</td></tr>)}</tbody></table>
    {lost > 0 && <p className="u-small u-muted">{lost} {lost === 1 ? "object" : "objects"} seen a moment ago {lost === 1 ? "is" : "are"} not in the latest frame.</p>}</div>;
}

function Performance({ s, fresh }: { s: LiveState; fresh: LiveState["result"] }) {
  const { status: y } = useSystem(), m = fresh?.metrics;
  const times: [string, Spread | null | undefined][] = [["Waiting for the networks", m?.spread.queue], ["Networks and geometry", m?.spread.inference], ["On the server, arrival to result", m?.spread.total], ["In this browser, capture to result", fresh ? s.roundTrips : null]];
  return <div className="l-stack">
    <div className="l-scroll"><table><caption className="u-hidden">Measured times in milliseconds</caption><thead><tr><th>Time, ms</th><th className="u-num">Median</th><th className="u-num">Mean</th><th className="u-num">P95</th><th className="u-num">P99</th><th className="u-num">Frames</th></tr></thead>
      <tbody>{times.map(([k, t]) => <tr key={k}><td>{k}</td>{[t?.p50, t?.mean, t?.p95, t?.p99, t?.n].map((x, i) => <td key={i} className="u-num">{num(x)}</td>)}</tr>)}</tbody></table></div>
    <p className="u-small u-muted">Measured over the latest 300 frames of this session. P99 needs at least 100.</p>
    <div className="l-halves">
    <Readings>
      <Reading label="Analysed frames per second" value={num(m?.analysed_fps, 1)} from="Counted by the server over the last 5 s" />
      <Reading label="Frames received per second" value={num(m?.source_fps, 1)} />
      <Reading label="Session history" value={{ saving: "Saving", waiting: "Waiting for the database", off: "Not saved" }[fresh?.history ?? "off"]} />
    </Readings>
    <Readings>
      <Reading label="Frames analysed, skipped, failed" value={m ? `${m.analysed}, ${m.skipped}, ${m.failed}` : "n/a"} from="A waiting frame is replaced by a newer one instead of queueing" />
      <Reading label="Frame height sent" value={s.phase !== "idle" && s.source === "device" ? `${s.height} px` : "n/a"} />
      <Reading label="Server memory" value={y ? `${num(y.memory_mb.server)} MB` : "n/a"} from={y && `${num(y.memory_mb.free / 1024, 1)} GB of ${num(y.memory_mb.total / 1024, 1)} GB free on the machine`} />
      <Reading label="Processor load" value={y?.cpu_percent != null ? `${num(y.cpu_percent)} %` : "n/a"} from={y && `${y.processor}, ${y.threads} inference threads, no GPU`} />
    </Readings></div>
  </div>;
}
