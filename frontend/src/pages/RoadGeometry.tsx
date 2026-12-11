import { AnalysisPage } from "../components/AnalysisPage";
import { FrameView } from "../components/FrameView";
import { Panel } from "../components/Panel";
import { PlanView } from "../components/PlanView";
import { QuantityReading, Reading, Readings } from "../components/Readings";
import { Timeline } from "../components/Timeline";
import { pictureOf } from "../services/api";
import "../styles/road-geometry.css";
import type { Analysis, Frame } from "../types";
import { clock, MISSING, num } from "../utils/format";

const lowest = (frames: Frame[], get: (f: Frame) => number | null) =>
  frames.map((f, i) => ({ i, v: get(f) })).filter((x): x is { i: number; v: number } => x.v !== null).sort((a, b) => a.v - b.v).slice(0, 5);

export function RoadGeometry() {
  return <AnalysisPage base="/geometry" title="Road Geometry" intro="Bend, gradient and visible distance, estimated from one camera on a flat-road model. None of these are surveyed values.">
    {(a, frames, at, setAt) => <Body a={a} frames={frames} at={at} setAt={setAt} />}
  </AnalysisPage>;
}

function Body({ a, frames, at, setAt }: { a: Analysis; frames: Frame[]; at: number; setAt: (i: number) => void }) {
  const f = frames[at];
  const bends = lowest(frames, (x) => (x.curve_radius.value !== null && x.curve_radius.value < 150 ? x.curve_radius.value : null));
  const shortest = lowest(frames, (x) => x.clear_distance.value);
  const jump = (i: number) => <button className="button--plain" onClick={() => setAt(i)}>{clock(frames[i].time_s)}</button>;
  return <>
    <div className="road-geometry__sheet">
      <section className="road-geometry__view" aria-label="Frame"><FrameView frame={f} src={pictureOf(a, f)} />
        <Panel title="Clear road over the recording" note="Select a point to see its frame"><Timeline frames={frames} at={at} onSelect={setAt} show="distance" /></Panel></section>
      <Panel title="Plan view" note={`Frame at ${clock(f.time_s)}`} className="road-geometry__plan"><PlanView frame={f} />
        <p className="road-geometry__key">Filled: credited road. Dashed: best estimate. Width is drawn at twice scale.</p></Panel>
    </div>
    <Panel title="Readings of this frame" note="Flat road assumed" className="l-section"><div className="road-geometry__groups">
      <section><h3>Distance</h3><Readings>
        <QuantityReading label="Clear road, best estimate" q={f.clear_distance} note={f.valid ? "From one camera" : "Too uncertain to use"} />
        <Reading label="Clear road, credited" value={f.clear_distance.lower === null ? MISSING : `${num(f.clear_distance.lower)} m`} kind={f.clear_distance.lower === null ? "unavailable" : "derived"} from="After the uncertainty margin" />
        <QuantityReading label="Fog visibility" q={f.fog_range} note="Only measured in daytime fog with a smooth brightness gradient" />
      </Readings></section>
      <section><h3>Shape</h3><Readings>
        <QuantityReading label="Bend radius, best estimate" q={f.curve_radius} note={f.curve_radius.note || `From ${f.path_source}`} />
        <Reading label="Bend radius, conservative" value={f.curve_radius.lower === null ? MISSING : `${num(f.curve_radius.lower)} m`}
          kind={f.curve_radius.lower === null ? "unavailable" : "derived"} from="Tightest bend consistent with the calibrated error. Sets the bend speed." />
        <QuantityReading label="Apparent gradient" q={f.grade_hint} digits={1} note={f.grade_hint.value === null ? "Needs the optional depth model" : f.grade_hint.note} />
      </Readings></section>
      <section><h3>Evidence</h3><Readings>
        <Reading label="Road recognition score" value={num(f.confidence.value, 2)} kind="estimated" from="From 0 to 1 along the vehicle path. Geometry is rejected when it is low." />
        <Reading label="Horizon" value={`row ${num(f.horizon_row)}`} from={`Source: ${f.horizon_source}`} />
        <Reading label="Vehicle path" value={f.path_source} />
      </Readings></section>
    </div></Panel>
    <div className="l-section l-halves">
      <Panel title="Tightest bends" note="Estimated">
        <p className="road-geometry__key">On a check with laser and GPS reference data, bends tighter than 300 m were read at about a third of their true sharpness.</p>
        {bends.length ? <table><tbody>{bends.map((x) => <tr key={x.i}><td>{jump(x.i)}</td><td className="u-num">radius {num(x.v)} m</td></tr>)}</tbody></table> : <p>No bend under 150 m radius was found.</p>}
      </Panel>
      <Panel title="Shortest views" note="Estimated">
        {shortest.length ? <table><tbody>{shortest.map((x) => <tr key={x.i}><td>{jump(x.i)}</td><td className="u-num">{num(x.v)} m, {frames[x.i].valid ? "used" : "rejected"}</td></tr>)}</tbody></table> : <p>No frame has a distance estimate.</p>}
      </Panel>
    </div>
  </>;
}
