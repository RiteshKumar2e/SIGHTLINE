import { Link } from "react-router-dom";
import { Notice } from "../components/Notice";
import { PageHeader } from "../components/PageHeader";
import { Reading, Readings } from "../components/Readings";
import { RiskMark } from "../components/RiskMark";
import { useLoad } from "../hooks/useLoad";
import { api } from "../services/api";
import "../styles/overview.css";
import type { Analysis, Risk } from "../types";
import { advice, num, when } from "../utils/format";

const ORDER: Risk[] = ["critical", "high", "moderate", "low", "insufficient"];
const worst = (a: Analysis) => ORDER.find((r) => a.summary?.risk_counts[r]);

export function Overview() {
  const list = useLoad(api.analyses), models = useLoad(api.models), cfg = useLoad(api.settings);
  const latest = list.data?.find((a) => a.summary), sum = latest?.summary, cal = cfg.data?.calibration;
  const missing = models.data?.models.filter((m) => m.required && !["loaded", "ready"].includes(m.state)) ?? [];
  return <>
    <PageHeader title="How fast is safe for the road you can see?"
      intro="SIGHTLINE estimates the clear road ahead from one camera, subtracts what the estimate could be wrong by, and works out the speed from which a vehicle could still stop.">
      <Link to="/live" className="button button--primary">Analyse a video</Link>
    </PageHeader>
    {list.error && <p className="u-error" role="alert">{list.error}</p>}

    {latest && sum ? <div className="l-split">
      <Link to={`/inspect/${latest.id}`} className="overview__frame">
        <img src={api.imageUrl(latest.id, sum.worst_seq ?? 0)} alt={`Road frame from ${latest.name}`} width={latest.info.width} height={latest.info.height} />
      </Link>
      <div className="l-stack">
        <div><h2>Latest: {latest.name}</h2><p className="overview__when">{when(latest.created)}. {latest.status === "done" ? "Complete" : latest.error}</p></div>
        <Readings>
          <Reading label="Median recommended maximum" value={`${advice(sum.median_recommended_kmh)} km/h`} />
          <Reading label="Lowest advice, fallbacks included" value={`${advice(sum.min_recommended_kmh)} km/h`} />
          <Reading label="Frames with enough evidence" value={`${sum.valid_frames} of ${sum.frames}`} />
          {ORDER.filter((r) => sum.risk_counts[r]).map((r) => <Reading key={r} label={<RiskMark risk={r} />} value={`${sum.risk_counts[r]} frames`} />)}
        </Readings>
        <Link to={`/inspect/${latest.id}`} className="button overview__cta">Inspect frames</Link>
      </div>
    </div> : list.data && <Notice><h2>No analysis yet</h2>
      <p>Upload a forward-facing road video, or use one of the sample recordings, under <Link to="/live">Live analysis</Link>.</p></Notice>}

    {!!list.data?.length && <section className="l-section"><h2>Recent analyses</h2><div className="l-scroll"><table>
      <thead><tr><th>Recording</th><th>Started</th><th>Speed input</th><th>Highest risk</th><th className="u-num">Median advice, km/h</th></tr></thead>
      <tbody>{list.data.slice(0, 6).map((a) => { const w = worst(a); return <tr key={a.id}>
        <td><Link to={`/inspect/${a.id}`}>{a.name}</Link></td><td>{when(a.created)}</td>
        <td>{{ none: "None", simulated: "Simulated", log: "Measured" }[a.request.speed_source]}</td>
        <td>{w ? <RiskMark risk={w} /> : a.status}</td><td className="u-num">{advice(a.summary?.median_recommended_kmh)}</td></tr>; })}</tbody></table></div></section>}

    <section className="l-section"><h2>System status</h2>
      {missing.length > 0 && <p className="u-error">Required model files are missing: {missing.map((m) => m.file).join(", ")}. Run scripts/fetch_models.py.</p>}
      <div className="l-halves">
        <Readings>{models.data?.models.map((m) => <Reading key={m.key} label={m.role} value={m.state} from={`${m.file}, trained on ${m.trained_on}${m.required ? "" : ". Optional"}`} />)}</Readings>
        {cal && <Readings>
          <Reading label="Uncertainty margin" value={cal.calibrated ? "calibrated" : "hand-set"} from={cal.source} />
          <Reading label="Longest distance ever credited" value={`${num(cal.ceiling_m)} m`} from="However clear the view, the margin caps what the camera may claim." />
          <Reading label="Inference device" value={models.data?.providers.includes("CUDAExecutionProvider") ? "CUDA" : "CPU"} />
        </Readings>}
      </div></section>
  </>;
}
