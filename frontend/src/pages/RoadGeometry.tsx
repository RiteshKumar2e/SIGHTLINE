import { AnalysisPage } from "../components/AnalysisPage";
import { FrameView } from "../components/FrameView";
import { PlanView } from "../components/PlanView";
import { QuantityReading, Reading, Readings } from "../components/Readings";
import { Timeline } from "../components/Timeline";
import { api } from "../services/api";
import "../styles/road-geometry.css";
import type { Analysis, Frame } from "../types";
import { clock, MISSING, num } from "../utils/format";

const lowest = (frames: Frame[], get: (f: Frame) => number | null) =>
  frames.map((f, i) => ({ i, v: get(f) })).filter((x): x is { i: number; v: number } => x.v !== null).sort((a, b) => a.v - b.v).slice(0, 5);

export function RoadGeometry() {
  return <AnalysisPage base="/geometry" title="Road geometry" intro="The bend, the horizon and the distance that could be seen, on a flat-road model.">
    {(a, frames, at, setAt) => <Body a={a} frames={frames} at={at} setAt={setAt} />}
  </AnalysisPage>;
}

function Body({ a, frames, at, setAt }: { a: Analysis; frames: Frame[]; at: number; setAt: (i: number) => void }) {
  const f = frames[at];
  const bends = lowest(frames, (x) => (x.curve_radius.value !== null && x.curve_radius.value < 150 ? x.curve_radius.value : null));
  const jump = (i: number) => <button className="button--plain road-geometry__jump" onClick={() => setAt(i)}>{clock(frames[i].time_s)}</button>;
  return <>
    <div className="l-split">
      <div className="l-stack"><FrameView frame={f} src={api.imageUrl(a.id, f.seq)} />
      <Readings>
        <QuantityReading label="Bend radius, best estimate" q={f.curve_radius} note={f.curve_radius.note || `From ${f.path_source}`} />
        <Reading label="Bend radius, conservative" value={f.curve_radius.lower === null ? MISSING : `${num(f.curve_radius.lower)} m`}
          from="Tightest bend consistent with the calibrated error. Sets the bend speed." />
        <QuantityReading label="Fog visibility" q={f.fog_range} note="Only measured in daytime fog with a smooth brightness gradient" />
        <QuantityReading label="Apparent gradient" q={f.grade_hint} digits={1} note={f.grade_hint.value === null ? "Needs the optional depth model" : f.grade_hint.note} />
      </Readings></div>
      <div className="road-geometry__plan"><h2>Plan view, {clock(f.time_s)}</h2><PlanView frame={f} />
        <p className="road-geometry__key">Filled: credited road. Dashed: best estimate. Width is drawn at twice scale.</p></div>
    </div>
    <section className="l-section"><Timeline frames={frames} at={at} onSelect={setAt} /></section>
    <section className="l-section l-halves">
      <div><h2>Tightest bends</h2>
        {bends.length ? <table><tbody>{bends.map((x) => <tr key={x.i}><td>{jump(x.i)}</td><td className="u-num">radius {num(x.v)} m</td></tr>)}</tbody></table> : <p>No bend under 150 m radius was found.</p>}
      </div>
      <div><h2>Shortest views</h2>
        <table><tbody>{lowest(frames, (x) => x.clear_distance.value).map((x) => <tr key={x.i}><td>{jump(x.i)}</td><td className="u-num">{num(x.v)} m, {frames[x.i].valid ? "used" : "rejected"}</td></tr>)}</tbody></table>
      </div>
    </section>
  </>;
}
