import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { CameraCheck } from "../components/CameraCheck";
import { EventLog } from "../components/EventLog";
import { useBackendStatus, useDatabaseStatus, useMonitoringStatus } from "../components/Navbar";
import { Notice } from "../components/Notice";
import { Panel } from "../components/Panel";
import { RiskMark } from "../components/RiskMark";
import { Empty, Loading, Status, type StatusKind } from "../components/Status";
import { useCameras } from "../hooks/useCameras";
import { useLoad } from "../hooks/useLoad";
import { useSystem } from "../hooks/useSystem";
import { api } from "../services/api";
import "../styles/overview.css";
import type { Analysis, Risk, StoredEvent } from "../types";
import { advice, ANALYSIS_STATE, duration, MISSING, num, SPEED_SOURCE, when } from "../utils/format";
import { usePreferences } from "../utils/preferences";

const ORDER: Risk[] = ["critical", "high", "moderate", "low", "insufficient"];
const worst = (a: Analysis) => ORDER.find((r) => a.summary?.risk_counts[r]);

const Check = ({ name, kind, text, children }: { name: string; kind: StatusKind; text: string; children?: ReactNode }) =>
  <li className="overview__check"><span className="overview__check-name">{name}</span><Status kind={kind}>{text}</Status><p className="overview__check-note">{children}</p></li>;

/** One instrument of the strip. Without a measurement it says why, and shows no bar. */
function Dial({ label, value, unit, share, shareOf, note }: { label: string; shareOf?: string; value: string; unit: string; share?: number; note: ReactNode }) {
  const missing = value === MISSING;
  return <div className="overview__dial"><dt>{label}</dt>
    <dd className={`overview__figure${missing ? " overview__figure--missing" : ""}`}>{missing ? "No reading" : <>{value}<span className="overview__unit">{unit}</span></>}</dd>
    {share !== undefined && <dd className="overview__meter"><progress max={100} value={share} aria-label={shareOf ?? label} /></dd>}
    <dd className="overview__dial-note">{note}</dd></div>;
}

export function Overview() {
  const { status: y, link } = useSystem(), backend = useBackendStatus(), database = useDatabaseStatus(), monitoring = useMonitoringStatus(), cameras = useCameras(), prefs = usePreferences();
  const list = useLoad(api.analyses, [y?.database.state === "connected"]), models = useLoad(api.models); // again once the database is back
  const latest = list.data?.find((a) => a.summary);
  const events = useLoad<StoredEvent[]>(() => (latest ? api.events(latest.id) : Promise.resolve([])), [latest?.id]);
  const nets = models.data?.models, missing = nets?.filter((m) => m.required && m.state === "not downloaded") ?? [], usable = nets?.filter((m) => m.state === "loaded" || m.state === "ready").length ?? 0;
  const broken = nets?.some((m) => m.required && (m.state === "error" || m.state === "not downloaded"));
  const live = y?.live, last = latest?.summary?.median_ms ?? null, warnings = Object.entries(y?.problems ?? {});
  const stopped = "Measured while monitoring runs", total = y?.memory_mb.total ?? 0, inUse = y && total ? (1 - y.memory_mb.free / total) * 100 : undefined;

  return <>
    <h1 className="u-hidden">Overview</h1>
    {missing.length > 0 && <div className="overview__alert"><Notice bad title="Required model files are missing"><p>{missing.map((m) => m.file).join(", ")}. In the backend folder, run <code>npm run models</code>, then restart the server.</p></Notice></div>}
    {y?.database.message && <div className="overview__alert"><Notice warn title="History is not being saved"><p>{y.database.message} Live monitoring works without it.</p></Notice></div>}

    <div className="overview__top">
      <section className="overview__console" aria-label="Live monitoring">
        <div className="overview__console-head"><h2>Live monitoring</h2><Status kind={monitoring.kind}>{monitoring.text}</Status></div>
        {live ? <div className="overview__running">
          <p className="overview__running-text">{live.paused ? "Monitoring is paused" : "The road is being analysed"} in another window or on another device.</p>
          <p className="overview__running-note">The picture stays on the device that runs it. Only one session can run at a time.</p>
          <dl className="overview__session"><div><dt>Source</dt><dd>{live.source === "recording" ? "Recorded test footage" : "Device camera"}</dd></div>
            <div><dt>Frames received</dt><dd>{live.received}</dd></div><div><dt>Failed</dt><dd>{live.failed}</dd></div></dl>
          <div className="overview__running-action"><Link to="/live" className="button button--primary">Open Live Monitoring</Link></div>
        </div> : <CameraCheck available={(cameras ?? 0) > 0} actions={<Link to="/live" className="button button--primary">Open Live Monitoring</Link>}>
          <h2>No camera is being analysed</h2>
          <p>SIGHTLINE judges how much clear road a forward camera can see, allows for its own error, and advises a speed from which the vehicle could still stop.</p>
        </CameraCheck>}
      </section>

      <Panel title="Readiness" action={<Link to="/settings">Settings</Link>} className="overview__readiness">
        <ul className="overview__checks">
          <Check name="Backend" kind={backend.kind} text={backend.text.replace(/^Backend (.)/, (_, c: string) => c.toUpperCase())}>{y ? `Running for ${duration(y.uptime_s)}` : "No status received"}</Check>
          <Check name="Road networks" kind={!nets ? (models.error ? "off" : "wait") : broken ? "bad" : "good"} text={!nets ? (models.error ? "Unknown" : "Checking") : broken ? "Not ready" : "Ready"}>{nets ? `${usable} of ${nets.length} models usable. ${prefs.detail === "fast" ? "Fast" : "Full"} set selected` : "Model list not received"}</Check>
          <Check name="Turso database" kind={database.kind} text={database.text}>{y?.database.state === "connected" && y.database.latency_ms !== null ? `Answers in ${num(y.database.latency_ms)} ms` : "Sessions, events and settings"}</Check>
          <Check name="Camera" kind={cameras === null ? "wait" : cameras < 0 ? "bad" : cameras ? "good" : "off"} text={cameras === null ? "Checking" : cameras < 0 ? "Not allowed" : cameras ? `${cameras} available` : "None found"}>{cameras !== null && cameras < 0 ? "Browsers allow cameras on HTTPS or localhost only" : "On the device you are using now"}</Check>
          <Check name="Inference" kind={!y ? "off" : y.backend === "error" ? "bad" : y.backend === "loading" ? "wait" : "good"} text={!y ? "Unknown" : y.backend === "error" ? "Unavailable" : y.backend === "loading" ? "Loading" : live && !live.paused ? "Working" : "Idle"}>{y ? `On the processor, ${y.threads} threads, no GPU` : "No status received"}</Check>
        </ul>
      </Panel>
    </div>

    <dl className="overview__strip" aria-label="Performance on this server">
      <Dial label="Analysis rate" value={num(live?.analysed_fps, 1)} unit="fps" note={live ? "Counted over the last 5 s" : stopped} />
      <Dial label="Processing delay" value={num(live ? live.latency_ms : last)} unit="ms" note={live ? "Median, arrival to result" : last === null ? stopped : "Median per frame, last session"} />
      <Dial label="Frames skipped" value={live ? String(live.skipped) : MISSING} unit={live ? `of ${live.received}` : ""} note={live ? "Replaced by a newer frame" : stopped} />
      <Dial label="Server memory" value={num(y?.memory_mb.server)} unit="MB" share={inUse} shareOf="Memory in use on the whole machine" note={y ? `Bar: whole machine, ${num(y.memory_mb.free / 1024, 1)} of ${num(total / 1024, 1)} GB free` : "No status received"} />
      <Dial label="Processor load" value={num(y?.cpu_percent)} unit="%" share={y?.cpu_percent ?? undefined} note={y?.processor ?? "No status received"} />
    </dl>

    <div className="overview__activity">
      <Panel title="Risk events" note={latest && <>Latest session, {when(latest.created)}</>} action={latest && <Link to={`/risk/${latest.id}`}>All events</Link>}>
        {latest && events.data ? <EventLog events={events.data} limit={5} />
          : list.error && !y?.database.message ? <Notice bad title="Sessions could not be loaded"><p>{list.error}</p></Notice> : events.error ? <Notice bad title="Events could not be loaded"><p>{events.error}</p></Notice>
          : (!list.data && !list.error) || latest ? <Loading />
          : <Empty title="No events yet" action={<Link to="/inspect" className="button">Analyse a recording</Link>}><p>Events come from analysed recordings and monitoring sessions.</p></Empty>}
      </Panel>
      <Panel title="System warnings" note={y && "Since the server started"}>
        {!y ? <p className="u-muted">{link === "connecting" ? "Waiting for the first status." : "Not available without a connection to the backend."}</p>
          : warnings.length ? <ul className="overview__warnings">{warnings.slice(-5).reverse().map(([text, n]) => <li key={text}><span>{text}</span><span className="u-num">{n === 1 ? "once" : `${n} times`}</span></li>)}</ul>
          : <p className="u-muted">None in {duration(y.uptime_s)} of running.</p>}
      </Panel>
    </div>

    {!!list.data?.length && <Panel title="Recent sessions" action={<Link to="/reports">All reports</Link>} flush className="l-section"><div className="l-scroll"><table>
      <thead><tr><th>Session</th><th className="overview__wide">Speed input</th><th>Highest risk</th><th className="u-num overview__wide">Frames</th><th className="u-num">Median advice</th></tr></thead>
      <tbody>{list.data.slice(0, 6).map((a) => { const w = worst(a); return <tr key={a.id}>
        <td><Link to={`/inspect/${a.id}`}>{a.name}</Link><span className="overview__when">{a.request.live ? "Live session" : "Recording"}, {when(a.created)}</span></td><td className="overview__wide">{SPEED_SOURCE[a.request.speed_source]}</td>
        <td>{w ? <RiskMark risk={w} /> : ANALYSIS_STATE[a.status]}</td><td className="u-num overview__wide">{a.summary?.frames ?? MISSING}</td><td className="u-num">{advice(a.summary?.median_recommended_kmh)}{a.summary?.median_recommended_kmh != null && " km/h"}</td></tr>; })}</tbody></table></div></Panel>}
  </>;
}
