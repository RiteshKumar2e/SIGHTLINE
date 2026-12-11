import { useState } from "react";
import { AnalysisPage } from "../components/AnalysisPage";
import { Bars } from "../components/Bars";
import { EventLog } from "../components/EventLog";
import { SpeedMode } from "../components/Notice";
import { RiskMark, Verdict } from "../components/RiskMark";
import { Timeline } from "../components/Timeline";
import { FrameView } from "../components/FrameView";
import { pictureOf } from "../services/api";
import "../styles/risk-analysis.css";
import type { Analysis, Frame, Risk, StoredEvent } from "../types";
import { advice, capital, clock, num, RISK, SEVERITY } from "../utils/format";

const tally = (keys: string[]): [string, number][] => {
  const m = new Map<string, number>();
  for (const k of keys) m.set(k, (m.get(k) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]);
};

export function RiskAnalysis() {
  return <AnalysisPage base="/risk" title="Risk Analysis" intro="Where the recording needed attention, which constraint set the speed, and how often the evidence was too weak.">
    {(a, frames, at, setAt, events) => <Body a={a} frames={frames} at={at} setAt={setAt} events={events} />}
  </AnalysisPage>;
}

function Body({ a, frames, at, setAt, events }: { a: Analysis; frames: Frame[]; at: number; setAt: (i: number) => void; events: StoredEvent[] }) {
  const [level, setLevel] = useState("all");
  // a live session keeps one reading in many, so its counts come from the summary
  const counts = a.summary?.risk_counts, total = a.summary?.frames ?? frames.length;
  const f = frames[at], valid = frames.filter((x) => x.valid);
  const warnings = tally(frames.flatMap((x) => x.reasons).map((r) => r.replace(/confidence [\d.]+ is/, "confidence is")));
  const steps: [string, number | null, string][] = [
    ["Best estimate, no margin", f.point_speed.value, "Speed if every estimate were exactly right"],
    ["Limit from sight distance", f.sight_speed.value, "Uses the credited distance"],
    ["Limit from road curvature", f.curve_speed.value, "Uses the tightest bend the estimate allows"],
    ["Advice after smoothing over time", f.recommended_speed.value, f.guard_note || "Falls at once, rises slowly"],
  ];
  return <>
    <div className="risk-analysis__levels">{(Object.keys(RISK) as Risk[]).map((r) => <div key={r} className="risk-analysis__level">
      <RiskMark risk={r} /><p><strong className="risk-analysis__count">{counts ? counts[r] ?? 0 : frames.filter((x) => x.risk === r).length}</strong> of {total} frames</p><p className="risk-analysis__note">{RISK[r].rule}</p></div>)}</div>
    <section className="l-section">
      <div className="l-row l-row--between"><h2>Risk events</h2>
        <div className="risk-analysis__filter"><label htmlFor="severity" className="u-hidden">Show events</label><select id="severity" value={level} onChange={(e) => setLevel(e.target.value)}>
          <option value="all">All levels</option>{(["critical", "warning", "caution"] as const).map((s) => <option key={s} value={s}>{SEVERITY[s]}</option>)}<option value="notice">{SEVERITY.notice}</option></select></div></div>
      <EventLog events={events} frames={frames} onSelect={(i) => { setAt(i); document.getElementById("frame")?.scrollIntoView({ block: "start" }); }} keep={(e) => level === "all" || e.severity === level} />
      {a.request.speed_source === "none" && <p className="risk-analysis__note">No vehicle speed was supplied, so risk could not be assessed. Events about speed cannot appear.</p>}
    </section>
    <section className="l-section"><h2>Speed and risk over the recording</h2><Timeline frames={frames} at={at} onSelect={setAt} /></section>
    <section className="l-section l-halves" id="frame">
      <div className="l-stack"><h2>Selected frame, {clock(f.time_s)}</h2>
        <FrameView frame={f} src={pictureOf(a, f)} />
        <Verdict risk={f.risk} text={f.risk_text} /><SpeedMode source={a.request.speed_source} />
      </div>
      <div className="l-stack"><h2>How the speed was reached</h2>
        <table><thead><tr><th>Step</th><th className="u-num">km/h</th></tr></thead><tbody>
          {steps.map(([k, v, note]) => <tr key={k}><td>{k}<div className="risk-analysis__note">{note}</div></td><td className="u-num">{advice(v)}</td></tr>)}</tbody></table>
        {f.valid ? <p>Limiting factor: <strong>{f.limiting}</strong>.</p> : f.reasons.map((r) => <p key={r}>{r}</p>)}
        <h2>What limited the view</h2>
        {Object.keys(f.cues).length ? <><table><thead><tr><th>Evidence</th><th className="u-num">Distance, estimated</th></tr></thead><tbody>
          {Object.entries(f.cues).sort((x, y) => x[1] - y[1]).map(([k, v]) => <tr key={k}><td>{capital(k)}</td><td className="u-num">{num(v)} m</td></tr>)}</tbody></table>
          <p className="risk-analysis__note">The nearest one is used.</p></> : <p>No distance evidence was available for this frame.</p>}
      </div>
    </section>
    <section className="l-section l-halves">
      <div className="l-stack"><h2>Limiting factor, {total === frames.length ? "all frames" : `${frames.length} kept readings`}</h2>{valid.length ? <Bars data={tally(valid.map((x) => x.limiting))} /> : <p>No frame had enough evidence.</p>}</div>
      <div className="l-stack"><h2>Reasons evidence was rejected</h2>{warnings.length ? <Bars data={warnings} /> : <p>No frame was rejected.</p>}</div>
    </section>
  </>;
}
