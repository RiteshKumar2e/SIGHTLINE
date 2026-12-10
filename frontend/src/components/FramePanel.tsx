import { Advice, Reading, SpeedMode, Verdict } from "../components/ui";
import { MISSING, num } from "../services/format";
import type { Frame } from "../services/types";

/** The readings that go beside the road image, in order of importance. */
export function FramePanel({ frame, source }: { frame: Frame; source: "none" | "simulated" | "log" }) {
  return (
    <div className="stack">
      <Advice frame={frame} />
      <Verdict risk={frame.risk} text={frame.risk_text} />
      {frame.reasons.length > 0 && <div className="notice warn small">{frame.reasons.map((r) => <p key={r}>{r}</p>)}</div>}
      <SpeedMode source={source} />
      <dl className="readings">
        <Reading label="Vehicle speed" q={frame.speed} />
        <Reading label="Clear distance, best estimate" q={frame.clear_distance}>{frame.valid ? "One camera, flat-road model" : "Shown for reference. Too uncertain to use"}</Reading>
        <div><dt>Clear distance, credited</dt><dd>{num(frame.clear_distance.lower)}{frame.clear_distance.lower !== null && " m"}</dd>
          <p className="from">{frame.clear_distance.lower === null ? "Not available" : `Calculated. ${frame.clear_distance.note}`}</p></div>
        <Reading label="Stopping distance at vehicle speed" q={frame.stopping_distance} />
        <div><dt>Road recognition score</dt><dd>{frame.confidence.value === null ? MISSING : num(frame.confidence.value, 2)}</dd>
          <p className="from">Estimated. Network score along the vehicle path, from 0 to 1. It is not a probability of safety.</p></div>
      </dl>
    </div>
  );
}
