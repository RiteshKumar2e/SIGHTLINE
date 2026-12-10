import { Link } from "react-router-dom";
import { RiskMark } from "../components/ui";
import { api } from "../services/api";
import { advice, num, when } from "../services/format";
import { useLoad } from "../services/hooks";
import type { Analysis, Risk } from "../services/types";

const ORDER: Risk[] = ["critical", "high", "moderate", "low", "insufficient"];
const worst = (a: Analysis) => ORDER.find((r) => a.summary?.risk_counts[r]);

export function Overview() {
  const list = useLoad(api.analyses), models = useLoad(api.models), cfg = useLoad(api.settings);
  const latest = list.data?.find((a) => a.summary);
  const missing = models.data?.models.filter((m) => m.required && !["loaded", "ready"].includes(m.state)) ?? [];
  return <>
    <header className="page-head">
      <div><h1>How fast is safe for the road you can see?</h1>
        <p>SIGHTLINE estimates the clear road ahead from one camera, subtracts what the estimate could be wrong by, and works out the speed from which a vehicle could still stop.</p></div>
      <Link to="/live" className="button primary">Analyse a video</Link>
    </header>
    {list.error && <p className="error">{list.error}</p>}

    {latest?.summary ? <section className="split">
      <Link to={`/inspect/${latest.id}`} className="stage" style={{ display: "block" }}>
        <img src={api.imageUrl(latest.id, latest.summary.worst_seq ?? 0)} alt={`Road frame from ${latest.name}`} style={{ width: "100%", display: "block" }} />
      </Link>
      <div className="stack">
        <div><h2>Latest: {latest.name}</h2><p className="muted small">{when(latest.created)}. {latest.status === "done" ? "Complete" : latest.error}</p></div>
        <dl className="readings">
          <div><dt>Median recommended maximum</dt><dd>{advice(latest.summary.median_recommended_kmh)} km/h</dd></div>
          <div><dt>Lowest advice, fallbacks included</dt><dd>{advice(latest.summary.min_recommended_kmh)} km/h</dd></div>
          <div><dt>Frames with enough evidence</dt><dd>{latest.summary.valid_frames} of {latest.summary.frames}</dd></div>
          {ORDER.filter((r) => latest.summary!.risk_counts[r]).map((r) => <div key={r}><dt><RiskMark risk={r} /></dt><dd>{latest.summary!.risk_counts[r]} frames</dd></div>)}
        </dl>
        <Link to={`/inspect/${latest.id}`} className="button">Inspect frames</Link>
      </div>
    </section> : list.data && <section className="notice"><h2>No analysis yet</h2>
      <p>Upload a forward-facing road video, or use one of the sample recordings, under <Link to="/live">Live analysis</Link>.</p></section>}

    {!!list.data?.length && <section><h2>Recent analyses</h2><div className="scroll-x"><table>
      <thead><tr><th>Recording</th><th>Started</th><th>Speed input</th><th>Highest risk</th><th className="num">Median advice</th></tr></thead>
      <tbody>{list.data.slice(0, 6).map((a) => { const w = worst(a); return <tr key={a.id}>
        <td><Link to={`/inspect/${a.id}`}>{a.name}</Link></td><td>{when(a.created)}</td>
        <td>{{ none: "None", simulated: "Simulated", log: "Measured" }[a.request.speed_source]}</td>
        <td>{w ? <RiskMark risk={w} /> : a.status}</td>
        <td className="num">{advice(a.summary?.median_recommended_kmh)} km/h</td></tr>; })}</tbody></table></div></section>}

    <section><h2>System status</h2>
      {missing.length > 0 && <p className="error">Required model files are missing: {missing.map((m) => m.file).join(", ")}. Run scripts/fetch_models.py.</p>}
      <div className="halves">
        <dl className="readings">{models.data?.models.map((m) => <div key={m.key}><dt>{m.role}</dt><dd>{m.state}</dd>
          <p className="from">{m.file}, trained on {m.trained_on}{m.required ? "" : ". Optional"}</p></div>)}</dl>
        {cfg.data && <dl className="readings">
          <div><dt>Uncertainty margin</dt><dd>{cfg.data.calibration.calibrated ? "calibrated" : "hand-set"}</dd><p className="from">{cfg.data.calibration.source}</p></div>
          <div><dt>Longest distance ever credited</dt><dd>{num(cfg.data.calibration.ceiling_m)} m</dd><p className="from">However clear the view, the margin caps what the camera may claim.</p></div>
          <div><dt>Inference device</dt><dd>{models.data?.providers.includes("CUDAExecutionProvider") ? "CUDA" : "CPU"}</dd></div>
        </dl>}
      </div></section>
  </>;
}
