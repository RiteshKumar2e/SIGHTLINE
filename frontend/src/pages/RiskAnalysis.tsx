import { AnalysisPage } from "../components/AnalysisPage";
import { Bars } from "../components/Bars";
import { RiskMark, Verdict } from "../components/RiskMark";
import { Timeline } from "../components/Timeline";
import "../styles/risk-analysis.css";
import type { Analysis, Frame, Risk } from "../types";
import { advice, clock, num, RISK } from "../utils/format";

const tally = (keys: string[]): [string, number][] =>
  Object.entries(keys.reduce<Record<string, number>>((m, k) => ({ ...m, [k]: (m[k] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);

export function RiskAnalysis() {
  return <AnalysisPage base="/risk" title="Risk analysis" intro="Which constraint set the speed, how much the uncertainty margin cost, and how often there was not enough evidence.">
    {(a, frames, at, setAt) => <Body a={a} frames={frames} at={at} setAt={setAt} />}
  </AnalysisPage>;
}

function Body({ a, frames, at, setAt }: { a: Analysis; frames: Frame[]; at: number; setAt: (i: number) => void }) {
  const f = frames[at], valid = frames.filter((x) => x.valid);
  const warnings = tally(frames.flatMap((x) => x.reasons).map((r) => r.replace(/confidence [\d.]+ is/, "confidence is")));
  const steps: [string, number | null, string][] = [
    ["Best estimate, no margin", f.point_speed.value, "Speed if every estimate were exactly right"],
    ["Limit from sight distance", f.sight_speed.value, "Uses the credited distance"],
    ["Limit from road curvature", f.curve_speed.value, "Uses the tightest bend the estimate allows"],
    ["Advice after the temporal guard", f.recommended_speed.value, f.guard_note || "Falls at once, rises slowly"],
  ];
  return <>
    <Timeline frames={frames} at={at} onSelect={setAt} />
    <section className="l-section l-halves">
      <div className="l-stack"><h2>Selected frame, {clock(f.time_s)}</h2>
        <Verdict risk={f.risk} text={f.risk_text} />
        <table><thead><tr><th>Step</th><th className="u-num">km/h</th></tr></thead><tbody>
          {steps.map(([k, v, note]) => <tr key={k}><td>{k}<div className="risk-analysis__step-note">{note}</div></td><td className="u-num">{advice(v)}</td></tr>)}</tbody></table>
        {f.valid ? <p>Limiting factor: <strong>{f.limiting}</strong>.</p> : f.reasons.map((r) => <p key={r}>{r}</p>)}
      </div>
      <div className="l-stack"><h2>What limited the view</h2>
        {Object.keys(f.cues).length ? <><table><thead><tr><th>Cue</th><th className="u-num">Distance</th></tr></thead><tbody>
          {Object.entries(f.cues).sort((x, y) => x[1] - y[1]).map(([k, v]) => <tr key={k}><td>{k}</td><td className="u-num">{num(v)} m</td></tr>)}</tbody></table>
          <p className="risk-analysis__step-note">The nearest cue wins. An extra cue can only shorten the distance.</p></> : <p>No cue was available for this frame.</p>}
      </div>
    </section>
    <section className="l-section l-halves">
      <div className="l-stack"><h2>Frames by risk state</h2><table><thead><tr><th>State</th><th>Rule</th><th className="u-num">Frames</th></tr></thead><tbody>
        {(Object.keys(RISK) as Risk[]).map((r) => <tr key={r}><td><RiskMark risk={r} /></td><td className="risk-analysis__rule">{RISK[r].rule}</td>
          <td className="u-num">{frames.filter((x) => x.risk === r).length}</td></tr>)}</tbody></table></div>
      <div className="l-stack"><h2>Limiting factor, all frames</h2>
        {valid.length ? <Bars data={tally(valid.map((x) => x.limiting))} /> : <p>No frame had enough evidence.</p>}
        {warnings.length > 0 && <><h2>Warnings raised</h2><Bars data={warnings} /></>}
        <p className="risk-analysis__step-note">Speed input: {{ none: "none", simulated: "simulated", log: "measured log" }[a.request.speed_source]}.</p></div>
    </section>
  </>;
}
