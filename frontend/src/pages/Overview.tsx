import { Link } from "react-router-dom";
import { EpisodeList } from "../components/EpisodeList";
import { useBackendStatus } from "../components/Navbar";
import { Notice } from "../components/Notice";
import { PageHeader } from "../components/PageHeader";
import { Reading, Readings } from "../components/Readings";
import { RiskMark } from "../components/RiskMark";
import { Empty, Loading, Status } from "../components/Status";
import { useCameras } from "../hooks/useCameras";
import { useLoad } from "../hooks/useLoad";
import { useSystem } from "../hooks/useSystem";
import { api } from "../services/api";
import "../styles/overview.css";
import type { Analysis, Frame, Risk } from "../types";
import { advice, ANALYSIS_STATE, duration, num, SPEED_SOURCE, when } from "../utils/format";
import { usePreferences } from "../utils/preferences";

const ORDER: Risk[] = ["critical", "high", "moderate", "low", "insufficient"];
const worst = (a: Analysis) => ORDER.find((r) => a.summary?.risk_counts[r]);

export function Overview() {
  const { status: y } = useSystem(), backend = useBackendStatus(), cameras = useCameras(), prefs = usePreferences();
  const list = useLoad(api.analyses), models = useLoad(api.models);
  const latest = list.data?.find((a) => a.summary);
  const frames = useLoad<Frame[]>(() => (latest ? api.frames(latest.id) : Promise.resolve([])), [latest?.id]);
  const missing = models.data?.models.filter((m) => m.required && m.state === "not downloaded") ?? [];
  const camera = cameras === null ? { kind: "wait" as const, text: "Checking" } : cameras < 0 ? { kind: "bad" as const, text: "Needs HTTPS or localhost" }
    : cameras ? { kind: "good" as const, text: `${cameras} available` } : { kind: "off" as const, text: "None found" };
  return <>
    <PageHeader title="Overview" intro="SIGHTLINE estimates how much clear road a camera can see, allows for how wrong that estimate may be, and works out a speed from which a vehicle could still stop.">
      <div className="page-header__actions"><Link to="/inspect" className="button">Analyse a video</Link><Link to="/live" className="button button--primary">Open Live Monitoring</Link></div>
    </PageHeader>
    {missing.length > 0 && <Notice bad title="Required model files are missing"><p>{missing.map((m) => m.file).join(", ")}. In the backend folder, run <code>npm run models</code>, then restart the server.</p></Notice>}

    <section className="overview__system" aria-label="System status">
      <div className="overview__cell"><h2>Backend</h2><Status kind={backend.kind}>{backend.text}</Status><p>{y ? `Running for ${duration(y.uptime_s)}` : "No status received"}</p></div>
      <div className="overview__cell"><h2>Camera</h2><Status kind={camera.kind}>{camera.text}</Status><p>On the device you are using now</p></div>
      <div className="overview__cell"><h2>Monitoring</h2><Status kind={y?.live ? (y.live.paused ? "wait" : "good") : "off"}>{y?.live ? (y.live.paused ? "Paused" : y.live.source === "recording" ? "Test recording running" : "Running") : "Not running"}</Status>
        <p>{y?.live?.analysed_fps ? `${num(y.live.analysed_fps, 1)} frames analysed per second` : "Start it on the Live Monitoring page"}</p></div>
      <div className="overview__cell"><h2>Processing</h2><strong className="overview__mode">CPU, {prefs.detail === "fast" ? "fast" : "full"} live mode</strong><p>{y ? `${y.threads} inference threads` : "No GPU is used"}</p></div>
    </section>

    <section className="l-section l-split">
      <div className="l-stack">
        <div className="l-row l-row--between overview__head"><h2>Recent risk events</h2>{latest && <Link to={`/risk/${latest.id}`}>All events in this session</Link>}</div>
        {latest && frames.data?.length ? <><p className="u-small u-muted">From {latest.name}, {when(latest.created)}. Times are positions in the recording.</p><EpisodeList frames={frames.data} limit={5} /></>
          : list.error ? <Notice bad title="Sessions could not be loaded"><p>{list.error}</p></Notice> : !list.data || (latest && !frames.data && !frames.error) ? <Loading />
          : <Empty title="No events yet"><p>Events come from analysed recordings and recorded monitoring sessions.</p></Empty>}
      </div>
      <div className="l-stack"><h2>Performance on this server</h2>
        <Readings>
          <Reading label="Live analysis rate" value={y?.live?.analysed_fps ? `${num(y.live.analysed_fps, 1)} fps` : "n/a"} from={y?.live ? "Measured now" : "Measured while monitoring runs"} />
          <Reading label="Last video analysis" value={latest?.summary?.median_ms ? `${num(latest.summary.median_ms)} ms` : "n/a"} from="Median processing time per frame" />
          <Reading label="Server memory" value={y ? `${num(y.memory_mb.server)} MB` : "n/a"} from={y && `${num(y.memory_mb.free / 1024, 1)} GB of ${num(y.memory_mb.total / 1024, 1)} GB free on the machine`} />
          <Reading label="Processor load" value={y?.cpu_percent != null ? `${num(y.cpu_percent)} %` : "n/a"} from={y?.processor} />
        </Readings></div>
    </section>

    {!!list.data?.length && <section className="l-section"><div className="l-row l-row--between"><h2>Recent sessions</h2><Link to="/reports">All reports</Link></div><div className="l-scroll"><table>
      <thead><tr><th>Session</th><th>Started</th><th>Speed input</th><th>Highest risk</th><th className="u-num">Median advice, km/h</th></tr></thead>
      <tbody>{list.data.slice(0, 6).map((a) => { const w = worst(a); return <tr key={a.id}>
        <td><Link to={`/inspect/${a.id}`}>{a.name}</Link></td><td className="overview__when">{when(a.created)}</td><td>{SPEED_SOURCE[a.request.speed_source]}</td>
        <td>{w ? <RiskMark risk={w} /> : ANALYSIS_STATE[a.status]}</td><td className="u-num">{advice(a.summary?.median_recommended_kmh)}</td></tr>; })}</tbody></table></div></section>}
  </>;
}
