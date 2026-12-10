import { PlanView, Timeline } from "../components/charts";
import { FrameView } from "../components/FrameView";
import { Reading } from "../components/ui";
import { AnalysisPage } from "../features/current";
import { api } from "../services/api";
import { clock, MISSING, num } from "../services/format";

export function Geometry() {
  return <AnalysisPage base="/geometry" title="Road geometry" intro="The bend, the horizon and the distance that could be seen, on a flat-road model.">
    {(a, frames, at, setAt) => {
      const f = frames[at];
      const tight = frames.map((x, i) => ({ i, r: x.curve_radius.value })).filter((x): x is { i: number; r: number } => x.r !== null && x.r < 150).sort((x, y) => x.r - y.r).slice(0, 5);
      const short = frames.map((x, i) => ({ i, d: x.clear_distance.value })).filter((x): x is { i: number; d: number } => x.d !== null).sort((x, y) => x.d - y.d).slice(0, 5);
      return <>
        <div className="split">
          <FrameView frame={f} src={api.imageUrl(a.id, f.seq)} />
          <div><h2 style={{ marginBottom: 8 }}>Plan view, {clock(f.time_s)}</h2><PlanView frame={f} />
            <p className="small muted" style={{ marginTop: 8 }}>Filled: credited road. Dashed: best estimate. Width is drawn at twice scale.</p></div>
        </div>
        <section><Timeline frames={frames} at={at} onSelect={setAt} /></section>
        <section className="halves">
          <dl className="readings">
            <Reading label="Bend radius, best estimate" q={f.curve_radius}>{f.curve_radius.note || `From ${f.path_source}`}</Reading>
            <div><dt>Bend radius, conservative</dt><dd>{f.curve_radius.lower === null ? MISSING : `${num(f.curve_radius.lower)} m`}</dd><p className="from">Tightest bend consistent with the calibrated error. Sets the bend speed.</p></div>
            <Reading label="Fog visibility" q={f.fog_range}>Only measured in daytime fog with a smooth brightness gradient</Reading>
            <Reading label="Apparent gradient" q={f.grade_hint} digits={1}>{f.grade_hint.value === null ? "Needs the optional depth model" : f.grade_hint.note}</Reading>
          </dl>
          <div className="stack">
            <div><h2>Tightest bends</h2>{tight.length ? <table><tbody>{tight.map((x) => <tr key={x.i}><td><button className="plain" onClick={() => setAt(x.i)}>{clock(frames[x.i].time_s)}</button></td><td className="num">radius {num(x.r)} m</td></tr>)}</tbody></table> : <p>No bend under 150 m radius was found.</p>}</div>
            <div><h2>Shortest views</h2><table><tbody>{short.map((x) => <tr key={x.i}><td><button className="plain" onClick={() => setAt(x.i)}>{clock(frames[x.i].time_s)}</button></td><td className="num">{num(x.d)} m, {frames[x.i].valid ? "used" : "rejected"}</td></tr>)}</tbody></table></div>
          </div>
        </section>
      </>;
    }}
  </AnalysisPage>;
}
