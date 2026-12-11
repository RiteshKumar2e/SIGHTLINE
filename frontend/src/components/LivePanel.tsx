import type { LiveResult, OutputState, Severity } from "../types";
import { advice, capital, MISSING, num } from "../utils/format";
import { DataState, FrameAdvice, QuantityReading, Reading, Readings } from "./Readings";
import { Verdict } from "./RiskMark";

const VULNERABLE = ["person", "bicycle", "motorcycle"], VEHICLES = ["car", "truck", "bus", "vehicle"];
const ANIMALS = ["cat", "dog", "horse", "sheep", "cow", "elephant"];
const WORST_FIRST: Severity[] = ["critical", "warning", "caution", "notice"];

/** Everything the latest analysed frame supports, most important first. */
export function LivePanel({ result, state }: { result: LiveResult | null; state: OutputState | null }) {
  if (!result) return <div className="l-stack"><h2>Assessment</h2>
    {state && <DataState state={state}><p>There is no current result, so there is no speed advice.</p></DataState>}
    <p className="u-muted">Speed advice, detected hazards and their evidence appear here while monitoring runs. Earlier results are cleared when it stops.</p></div>;
  const f = result.frame, range = result.safe_range;
  const count = (labels: string[]) => {
    const all = f.objects.filter((o) => labels.includes(o.label)), ahead = all.filter((o) => o.in_path).length;
    return { value: String(all.length), from: all.length ? `${ahead} in the vehicle path, ${all.filter((o) => o.near_path && !o.in_path).length} beside it` : "None detected. The detector can miss objects" };
  };
  const hazard = result.events.filter((e) => e.active).sort((a, b) => WORST_FIRST.indexOf(a.severity) - WORST_FIRST.indexOf(b.severity))[0];
  const obstacle = f.cues["raised object in depth map"];
  return <div className="l-stack">
    <FrameAdvice frame={f} note={range ? `Best estimate without the uncertainty margin: ${advice(range.high)} km/h. Limited by ${f.limiting}. ${f.guard_note}` : undefined} />
    <Verdict risk={f.risk} text={f.risk_text} />
    {hazard && hazard.detail !== f.risk_text && <p><strong>{hazard.title}.</strong> {hazard.detail}</p>}
    <Readings>
      <QuantityReading label="Vehicle speed" q={f.speed} />
      <QuantityReading label="Clear road, best estimate" q={f.clear_distance} note={f.valid ? "One camera, flat road assumed" : "Too uncertain to use"} />
      <Reading label="Clear road, credited" kind={f.clear_distance.lower === null ? "unavailable" : "derived"} value={f.clear_distance.lower === null ? MISSING : `${num(f.clear_distance.lower)} m`} from="After the uncertainty margin" />
      <Reading label="Visibility" kind="estimated" value={f.fog_range.value !== null ? `${num(f.fog_range.value)} m, fog` : f.haze ? "Low contrast" : capital(f.light)} from="Judged from image brightness and contrast" />
      <Reading label="Vehicles" kind="estimated" {...count(VEHICLES)} />
      <Reading label="Pedestrians, two-wheelers" kind="estimated" {...count(VULNERABLE)} />
      <Reading label="Animals" kind="estimated" {...count(ANIMALS)} />
      <QuantityReading label="Bend radius" q={f.curve_radius} note={f.curve_radius.value === null ? "No bend measured" : "Tight bends read gentler than they are"} />
      <Reading label="Other obstacles" kind={obstacle === undefined ? "unavailable" : "estimated"} value={obstacle === undefined ? "Not checked" : `${num(obstacle)} m`} from={obstacle === undefined ? "Potholes, debris and barriers are not recognised" : "From the depth check"} />
      <Reading label="Road recognition score" kind="estimated" value={num(f.confidence.value, 2)} from="Network score from 0 to 1, not a probability of safety" />
    </Readings>
  </div>;
}
