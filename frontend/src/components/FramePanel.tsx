import type { Frame, SpeedSource } from "../types";
import { MISSING, num } from "../utils/format";
import { Notice, SpeedMode } from "./Notice";
import { FrameAdvice, QuantityReading, Reading, Readings } from "./Readings";
import { Verdict } from "./RiskMark";

/** The readings that go beside the road image, in order of importance. */
export function FramePanel({ frame: f, source }: { frame: Frame; source: SpeedSource }) {
  const low = f.clear_distance.lower;
  return (
    <div className="l-stack">
      <FrameAdvice frame={f} />
      <Verdict risk={f.risk} text={f.risk_text} />
      {f.reasons.length > 0 && f.recommended_speed.value !== null && <Notice warn small>{f.reasons.map((r) => <p key={r}>{r}</p>)}</Notice>}
      <SpeedMode source={source} />
      <Readings>
        <QuantityReading label="Vehicle speed" q={f.speed} />
        <QuantityReading label="Clear distance, best estimate" q={f.clear_distance} note={f.valid ? "One camera, flat-road model" : "Shown for reference. Too uncertain to use"} />
        <Reading label="Clear distance, credited" value={low === null ? MISSING : `${num(low)} m`} kind={low === null ? "unavailable" : "derived"} from={f.clear_distance.note} />
        <QuantityReading label="Stopping distance at vehicle speed" q={f.stopping_distance} />
        <Reading label="Road recognition score" value={f.confidence.value === null ? MISSING : num(f.confidence.value, 2)}
          kind="estimated" from="Network score along the vehicle path, from 0 to 1. It is not a probability of safety." />
      </Readings>
    </div>
  );
}
