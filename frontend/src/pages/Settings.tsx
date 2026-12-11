import { useEffect, useState, useSyncExternalStore } from "react";
import { ConfirmDialog } from "../components/Dialog";
import { Notice } from "../components/Notice";
import { NumberField } from "../components/NumberField";
import { PageHeader } from "../components/PageHeader";
import { Reading, Readings } from "../components/Readings";
import { Loading, Tabs } from "../components/Status";
import { useToast } from "../components/Toasts";
import { useLoad } from "../hooks/useLoad";
import { useSystem } from "../hooks/useSystem";
import { api } from "../services/api";
import "../styles/settings.css";
import type { EngineSettings, SettingsResponse } from "../types";
import { getConsent } from "../utils/analytics";
import { capital, duration, fieldOk, num, parseNumber, SEVERITY, timeOfDay } from "../utils/format";
import { DEFAULTS, setPreferences, usePreferences, type Preferences } from "../utils/preferences";
import { playAlert, prepareSound, soundState, watchSound } from "../utils/sound";

type Spec = [key: string, label: string, unit?: string, optional?: boolean];
const CAMERA: Spec[] = [["camera_height_m", "Lens height", "m"], ["hfov_deg", "Horizontal field of view", "degrees"], ["focal_px", "Focal length", "px", true], ["horizon_frac", "Horizon position"]];
const ROAD: Spec[] = [["reaction_time_s", "Reaction time", "s"], ["grade", "Gradient"], ["lateral_friction", "Side friction in bends"], ["superelevation", "Superelevation"],
  ["standstill_margin_m", "Gap left after stopping", "m"], ["night_range_m", "Headlight range", "m"]];
const DECISION: Spec[] = [["alpha", "Allowed exceedance share"], ["domain_inflation", "Widening for other cameras"], ["min_confidence", "Minimum road score"],
  ["posted_limit_kmh", "Posted limit", "km/h", true], ["speed_ceiling_kmh", "Highest speed ever advised", "km/h"], ["fallback_kmh", "Cap while the view is lost", "km/h"]];
const ALL = [...CAMERA, ...ROAD, ...DECISION];
const TABS = [["camera", "Camera"], ["processing", "Processing"], ["performance", "Performance"], ["notifications", "Notifications"], ["privacy", "Privacy"], ["application", "Application"], ["diagnostics", "Diagnostics"]] as const;
type Tab = (typeof TABS)[number][0];
const ON_SERVER: Tab[] = ["camera", "processing"];
const SHARED = "Shared by everyone using this server", HERE = "For this browser only";
const WHERE: Record<Tab, string> = { camera: SHARED, processing: SHARED, performance: HERE, notifications: HERE, privacy: HERE, application: HERE, diagnostics: "Reported by the server, updated every 2 s" };
const CHOICES = ["horizon_mode", "camera_calibrated", "friction", "light_mode", "use_depth", "detail"];
const asText = (x: EngineSettings[string]) => (x === null || x === undefined ? "" : String(x));
const textOf = (s: EngineSettings) => Object.fromEntries([...ALL.map(([k]) => k), "custom_mu"].map((k) => [k, asText(s[k])]));
const choicesOf = (s: EngineSettings): EngineSettings => Object.fromEntries(CHOICES.map((k) => [k, s[k]]));

export function Settings() {
  const cfg = useLoad(api.settings), toast = useToast();
  const [tab, setTab] = useState<Tab>("camera"), [r, setR] = useState<SettingsResponse | null>(null);
  const [text, setText] = useState<Record<string, string>>({}), [other, setOther] = useState<EngineSettings>({});
  const [error, setError] = useState(""), [busy, setBusy] = useState(false), [askReset, setAskReset] = useState(false);
  const fill = (s: EngineSettings) => { setText(textOf(s)); setOther(choicesOf(s)); };
  useEffect(() => { if (cfg.data) { setR(cfg.data); fill(cfg.data.settings); } }, [cfg.data]);
  if (!r) return <><PageHeader title="Settings" />{cfg.error ? <Notice bad title="Settings could not be loaded"><p>{cfg.error}</p></Notice> : <Loading />}</>;

  const limits = (k: string) => {
    const p = r.schema[k], q = p?.anyOf?.find((x) => x.maximum !== undefined) ?? p;
    return { min: q?.minimum ?? q?.exclusiveMinimum, max: q?.maximum };
  };
  const good = ALL.every(([k, , , opt]) => fieldOk(text[k], limits(k).min, limits(k).max, opt)) && (other.friction !== "custom" || fieldOk(text.custom_mu, 0.05, 0.9));
  const dirty = JSON.stringify([text, other]) !== JSON.stringify([textOf(r.settings), choicesOf(r.settings)]);
  const choose = (k: string, x: string | boolean) => setOther({ ...other, [k]: x });
  const save = async () => {
    setError("");
    setBusy(true);
    const body: EngineSettings = { ...r.settings, ...other, ...Object.fromEntries(Object.entries(text).map(([k, x]) => [k, parseNumber(x)])) };
    if (body.friction !== "custom") body.custom_mu = null;
    try {
      const x = await api.saveSettings(body);
      setR(x);
      fill(x.settings);
      toast(x.saved ? { title: "Settings saved", detail: "New analyses and monitoring sessions will use them." }
        : { title: "Settings in use, not saved yet", detail: "The database is not reachable. They are written once it is back, and lost if the server stops before that.", kind: "warn" });
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const fields = (specs: Spec[]) => specs.map(([k, label, unit, opt]) => <NumberField key={k} id={k} label={label} unit={unit} optional={opt} {...limits(k)}
    value={text[k]} onChange={(x) => setText({ ...text, [k]: x })} help={r.schema[k]?.description} />);

  return <>
    <PageHeader title="Settings" />
    <div className="settings__layout">
    <Tabs id="settings" label="Settings groups" tabs={TABS} at={tab} onChange={setTab} side />
    <div id="settings-panel" role="tabpanel" aria-labelledby={`settings-${tab}`} className="settings__panel">
      <div className="settings__title"><h2>{TABS.find(([k]) => k === tab)![1]}</h2><p>{WHERE[tab]}</p></div>
      {ON_SERVER.includes(tab) && <form onSubmit={(e) => { e.preventDefault(); if (good) void save(); }}>
        {tab === "camera" && <section className="l-stack">
          <p className="u-muted">Distances depend on these more than on anything else. Measure the lens height, and use a calibrated focal length if you have one.</p>
          <div className="fields">{fields(CAMERA)}</div>
          <div><label className="choice"><input type="checkbox" checked={other.horizon_mode === "auto"} onChange={(e) => choose("horizon_mode", e.target.checked ? "auto" : "fixed")} />Correct the horizon from lane lines when two are visible</label>
            <label className="choice"><input type="checkbox" checked={!!other.camera_calibrated} onChange={(e) => choose("camera_calibrated", e.target.checked)} />These camera values were measured, not guessed</label></div>
        </section>}
        {tab === "processing" && <>
          <section className="l-stack"><div><h3>Driver and road</h3><p className="u-muted">Assumptions, not measurements. Friction in particular cannot be read from an image.</p></div>
            <div className="fields">{fields(ROAD)}
              <div><label htmlFor="light_mode" className="field__label">Time of day</label><select id="light_mode" value={String(other.light_mode)} onChange={(e) => choose("light_mode", e.target.value)}>
                <option value="auto">Judge from the image</option><option value="day">Day</option><option value="night">Night</option></select>
                <p className="field__help">Choose night after dark. Street lights can make a night scene look like day.</p></div>
              <div><label htmlFor="friction" className="field__label">Friction scenario</label><select id="friction" value={String(other.friction)} onChange={(e) => choose("friction", e.target.value)}>
                {r.friction.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}<option value="custom">Enter a value</option></select></div>
              {other.friction === "custom" && <NumberField id="custom_mu" label="Friction coefficient" min={0.05} max={0.9} value={text.custom_mu} onChange={(x) => setText({ ...text, custom_mu: x })} />}</div></section>
          <section className="settings__group l-stack"><div><h3>Caution</h3><p className="u-muted">A smaller exceedance share or a larger widening factor gives lower speeds.</p></div><div className="fields">{fields(DECISION)}</div></section>
          <section className="settings__group l-stack"><h3>Networks for video analysis</h3>
            <div className="fields"><div><label htmlFor="detail" className="field__label">Detail</label><select id="detail" value={String(other.detail)} onChange={(e) => choose("detail", e.target.value)}>
              <option value="full">Full, two looks at the road</option><option value="fast">Fast, one look with smaller networks</option></select>
              <p className="field__help">Only the full networks were checked against reference distances.</p></div></div>
            <label className="choice"><input type="checkbox" checked={!!other.use_depth} onChange={(e) => choose("use_depth", e.target.checked)} />
              <span>Run the depth cross-check. It needs an optional model, gave no measurable gain on KITTI, and adds over a second per frame.</span></label></section>
        </>}
        {error && <Notice bad title="Settings were not saved"><p>{error}</p></Notice>}
        <div className="settings__actions"><button className="button--primary" disabled={!good || !dirty || busy} aria-busy={busy}>{busy ? "Saving" : "Save settings"}</button>
          <button type="button" disabled={!dirty} onClick={() => fill(r.settings)}>Discard changes</button>
          <button type="button" className="button--plain" onClick={() => setAskReset(true)}>Restore defaults</button>
          <span className="u-small u-muted" role="status">{!good ? "Correct the marked values to save." : dirty ? "Unsaved changes" : ""}</span></div>
      </form>}
      {tab === "camera" && <Margin r={r} />}
      {tab === "processing" && <Models />}
      {tab === "performance" && <Performance />}
      {tab === "notifications" && <Notifications />}
      {tab === "privacy" && <Privacy />}
      {tab === "application" && <Application />}
      {tab === "diagnostics" && <Diagnostics />}
    </div></div>
    <ConfirmDialog open={askReset} title="Fill in the default values?" text="All camera and processing values return to their defaults in this form. Nothing changes on the server until you save." action="Fill in defaults"
      onClose={() => setAskReset(false)} onConfirm={() => { fill(r.defaults); setAskReset(false); }} />
  </>;
}

function Margin({ r }: { r: SettingsResponse }) {
  const c = r.calibration;
  return <section className="settings__group l-stack"><h3>Uncertainty margin in use</h3><Readings>
    <Reading label="Camera tilt error covered" value={`${num(c.q_theta_mrad, 1)} mrad`} from={c.calibrated ? `From ${c.frames} frames. ${c.source}. Multiplied by the widening factor.` : c.source} />
    <Reading label="Curvature error covered" value={`${num(c.q_kappa_per_km, 1)} per km`} />
    <Reading label="Longest distance ever credited" value={`${num(c.ceiling_m)} m`} from="Lens height divided by the widened tilt error" />
    {c.check && <Reading label="Held on unseen recordings" value={`${num(c.check.held * 100)} %`} from={`The target was ${num(c.check.target * 100)} %. The 95 % interval runs from ${num(c.check.low * 100)} % to ${num(c.check.high * 100)} %. The margin missed its target, so treat advice as indicative.`} />}
  </Readings></section>;
}

function Models() {
  const models = useLoad(api.models);
  return <section className="settings__group l-stack"><h3>Models</h3>
    {models.error && <p className="u-error">{models.error}</p>}
    <div className="l-scroll"><table className="settings__models"><thead><tr><th>Model</th><th>Used for</th><th>Trained on</th><th>Licence</th><th>State</th></tr></thead><tbody>
      {models.data?.models.map((m) => <tr key={m.key}><td><code>{m.file}</code></td><td>{m.role}<p className="field__help">{m.caveat}</p></td><td>{m.trained_on}</td><td>{m.license}</td><td>{m.error ?? m.state}</td></tr>)}</tbody></table></div></section>;
}

const Switch = ({ name, children }: { name: { [K in keyof Preferences]: Preferences[K] extends boolean ? K : never }[keyof Preferences]; children: React.ReactNode }) => {
  const p = usePreferences();
  return <label className="choice"><input type="checkbox" checked={p[name]} onChange={(e) => setPreferences({ [name]: e.target.checked })} /><span>{children}</span></label>;
};

function Performance() {
  const p = usePreferences();
  return <section className="l-stack"><p className="u-muted">These apply the next time monitoring starts on this device. What is reached depends on the server's processor, and the measured rate is shown while monitoring runs.</p>
    <div className="fields">
      <div><label htmlFor="resolution" className="field__label">Frame height sent</label><select id="resolution" value={p.resolution} onChange={(e) => setPreferences({ resolution: Number(e.target.value) as Preferences["resolution"] })}>
        <option value={360}>360 px</option><option value={480}>480 px, recommended</option><option value={720}>720 px</option></select></div>
      <div><label htmlFor="hz" className="field__label">Target analysis rate</label><select id="hz" value={p.targetHz} onChange={(e) => setPreferences({ targetHz: Number(e.target.value) })}>
        {[1, 2, 3, 5, 8, 10].map((n) => <option key={n} value={n}>{n} frames per second</option>)}</select><p className="field__help">A limit, not a promise</p></div>
      <div><label htmlFor="live-detail" className="field__label">Networks for live monitoring</label><select id="live-detail" value={p.detail} onChange={(e) => setPreferences({ detail: e.target.value as Preferences["detail"] })}>
        <option value="fast">Fast, smaller networks</option><option value="full">Full, about three times slower</option></select><p className="field__help">The fast networks have not been checked against reference distances.</p></div>
    </div><Switch name="adaptive">Send smaller frames when results arrive late</Switch></section>;
}

/** What the server reports about itself, for finding out why something does not work. */
function Diagnostics() {
  const { link, status: y } = useSystem(), d = y?.database;
  if (!y || !d) return <Notice bad title="The backend is not connected"><p>{link === "connecting" ? "Waiting for the first status." : "Start the server, then this page fills in by itself."}</p></Notice>;
  const problems = Object.entries(y.problems);
  return <><div className="l-halves">
    <section className="l-stack"><h3>Database</h3><Readings>
      <Reading label="Turso" value={capital(d.state)} from={d.message ?? "Sessions, readings, events, settings and model versions are saved here"} />
      <Reading label="Schema version" value={num(d.schema)} /><Reading label="Last answer took" value={d.latency_ms === null ? "n/a" : `${num(d.latency_ms)} ms`} /></Readings></section>
    <section className="l-stack"><h3>Inference</h3><Readings>
      <Reading label="State" value={capital(y.backend)} from={y.message} /><Reading label="Runs on" value="CPU" from={`${y.processor}, ${y.threads} threads, ONNX Runtime ${y.provider}`} />
      <Reading label="Frames analysed since the start" value={num(y.frames)} from={y.last_frame ? `Latest at ${timeOfDay(y.last_frame)}` : "None yet"} />
      <Reading label="Frames waiting" value={num(y.waiting_frames)} />
      {y.models.map((m) => <Reading key={m.key} label={`Model ${m.key}`} value={m.state} />)}</Readings></section></div>
    <section className="settings__group l-halves"><div className="l-stack"><h3>Machine</h3><Readings>
      <Reading label="Processor load" value={y.cpu_percent === null ? "n/a" : `${num(y.cpu_percent)} %`} /><Reading label="Server memory" value={`${num(y.memory_mb.server)} MB`} />
      <Reading label="Free memory" value={`${num(y.memory_mb.free / 1024, 1)} GB of ${num(y.memory_mb.total / 1024, 1)} GB`} /><Reading label="Running for" value={duration(y.uptime_s)} /></Readings></div>
      <div className="l-stack"><h3>Warnings and errors since the start</h3>{problems.length ? <Readings>{problems.map(([k, n]) => <Reading key={k} label={k} value={num(n)} />)}</Readings> : <p className="u-muted">None. The server log has the details when there are any.</p>}</div></section></>;
}

function Notifications() {
  const p = usePreferences(), sound = useSyncExternalStore(watchSound, soundState);
  return <section className="l-stack"><p className="u-muted">A warning is announced once when it begins, or when it becomes more severe. It is not repeated for every frame, and a critical one never waits for a lesser one.</p>
    <div className="fields"><div><label htmlFor="from" className="field__label">Announce from</label><select id="from" value={p.alertFrom} onChange={(e) => setPreferences({ alertFrom: e.target.value as Preferences["alertFrom"] })}>
      {(["caution", "warning", "critical"] as const).map((s) => <option key={s} value={s}>{SEVERITY[s]}</option>)}</select></div>
      <div><label htmlFor="volume" className="field__label">Tone volume, {Math.round(p.volume * 100)} %</label><input id="volume" type="range" min={0.1} max={1} step={0.1} value={p.volume} disabled={!p.sound}
        onChange={(e) => setPreferences({ volume: Number(e.target.value) })} /><p className="field__help">On top of the volume of this device</p></div></div>
    <div><Switch name="popups">Show a message on screen</Switch>
      <label className="choice"><input type="checkbox" checked={p.sound} onChange={(e) => { if (e.target.checked) prepareSound(); setPreferences({ sound: e.target.checked }); }} />Play two short tones</label></div>
    {p.sound && sound !== "ready" && <p className="u-small">{sound === "unsupported" ? "This browser cannot play tones." : "The browser is holding sound back. It is released when you press a button, for example the one below or Start monitoring."}</p>}
    <div><button disabled={!p.sound} onClick={() => { prepareSound(); window.setTimeout(() => playAlert("warning"), 60); }}>Play a test tone</button></div></section>;
}

function Privacy() {
  return <section className="l-stack"><div><Switch name="history">Keep a history of monitoring sessions: summary, events and one reading every 5 seconds. No pictures.</Switch>
    <Switch name="record">Also keep every analysed picture, so a session can be inspected frame by frame. Off by default.</Switch></div>
    <Readings>
      <Reading label="Camera frames" value="Not stored" from="Analysed in memory on your own SIGHTLINE server, then discarded, unless recording is on" />
      <Reading label="Session results" value="Until deleted" from="Kept in the Turso cloud database of the server owner: names, times, readings and events. Delete them on the Reports page" />
      <Reading label="Recorded pictures" value="Until deleted" from="In a folder on the SIGHTLINE server. They are never sent to the database" />
      <Reading label="Uploaded videos" value="24 hours" from="Then deleted, unless the server owner changed the period" />
      <Reading label="Location" value="Speed only" from="Used only when GPS speed is chosen. The position itself is never sent" />
      <Reading label="Page-view counts" value={getConsent() === "all" ? "On" : "Off"} from="Your choice in the storage notice. Kept in this browser only" />
      <Reading label="Other services" value="None" from="No footage, position or usage data is sent to anyone" />
    </Readings><p className="u-small u-muted">Road footage can show faces and number plates. SIGHTLINE does not read or blur them, so check before sharing a report.</p></section>;
}

function Application() {
  const toast = useToast(), [ask, setAsk] = useState(false);
  return <section className="l-stack">
    <div><Switch name="sidebarCollapsed">Start with the side menu collapsed on large screens</Switch><Switch name="keepAwake">Keep the screen on while monitoring, where the browser allows it</Switch></div>
    <p className="u-small u-muted">On a phone, use the browser's "Add to Home screen" to open SIGHTLINE like an app. It still needs a connection to your server.</p>
    <div><button className="button--danger" onClick={() => setAsk(true)}>Reset preferences on this device</button></div>
    <ConfirmDialog open={ask} danger title="Reset preferences?" text="Performance, notification, privacy and application choices in this browser return to their defaults. Server settings and reports are not affected." action="Reset"
      onClose={() => setAsk(false)} onConfirm={() => { setPreferences(DEFAULTS); setAsk(false); toast({ title: "Preferences reset" }); }} />
  </section>;
}
