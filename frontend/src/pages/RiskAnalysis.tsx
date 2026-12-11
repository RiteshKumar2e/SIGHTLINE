import { useState } from "react";
import { AnalysisPage } from "../components/AnalysisPage";
import { Bars } from "../components/Bars";
import { EventLog } from "../components/EventLog";
import { SpeedMode } from "../components/Notice";
import { Panel } from "../components/Panel";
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
  const share = (Object.keys(RISK) as Risk[]).map((r) => ({ r, n: counts ? counts[r] ?? 0 : frames.filter((x) => x.risk === r).length }));
  const parts = share.map(({ r, n }, i) => ({ r, x: (share.slice(0, i).reduce((t, s) => t + s.n, 0) / Math.max(total, 1)) * 100, w: (n / Math.max(total, 1)) * 100 }));
  const show = (i: number) => { setAt(i); document.getElementById("frame")?.scrollIntoView({ block: "nearest" }); };
  return <>
    <section className="risk-analysis__spread" aria-label="Frames by risk level">
      <svg className="risk-analysis__bar" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">{parts.map(({ r, x, w }) => <rect key={r} x={x} width={w} height="10" className={`risk-analysis__part risk-analysis__part--${r}`} />)}</svg>
      <ul className="risk-analysis__legend">{share.map(({ r, n }) => <li key={r}><RiskMark risk={r} /><span className="u-num">{n}</span></li>)}<li className="risk-analysis__total">{total} frames</li></ul>
    </section>
    <div className="risk-analysis__desk">
      <Panel title="Events" note={`${events.length} in this session`} action={<div className="risk-analysis__filter"><label htmlFor="severity" className="u-hidden">Show events</label><select id="severity" value={level} onChange={(e) => setLevel(e.target.value)}>
          <option value="all">All levels</option>{(["critical", "warning", "caution"] as const).map((s) => <option key={s} value={s}>{SEVERITY[s]}</option>)}<option value="notice">{SEVERITY.notice}</option></select></div>}>
        <div className="risk-analysis__list"><EventLog events={events} frames={frames} onSelect={show} keep={(e) => level === "all" || e.severity === level} /></div>
        {a.request.speed_source === "none" && <p className="risk-analysis__note">No vehicle speed was supplied, so risk could not be assessed. Events about speed cannot appear.</p>}
      </Panel>
      <Panel title="Evidence" note={`Frame at ${clock(f.time_s)}`} id="frame">
        <FrameView frame={f} src={pictureOf(a, f)} />
        <Verdict risk={f.risk} text={f.risk_text} />
        <div className="l-row"><SpeedMode source={a.request.speed_source} />{f.valid && <span className="u-small">Limited by {f.limiting}</span>}</div>
        {!f.valid && f.reasons.map((r) => <p key={r} className="u-small">{r}</p>)}
      </Panel>
    </div>
    <Panel title="Speed and risk over the recording" className="l-section"><Timeline frames={frames} at={at} onSelect={setAt} /></Panel>
    <div className="l-section l-halves">
      <Panel title="How the speed was reached" note={`Frame at ${clock(f.time_s)}`} flush>
        <table><thead><tr><th>Step</th><th className="u-num">km/h</th></tr></thead><tbody>
          {steps.map(([k, v, note]) => <tr key={k}><td>{k}<div className="risk-analysis__note">{note}</div></td><td className="u-num">{advice(v)}</td></tr>)}</tbody></table>
      </Panel>
      <Panel title="What limited the view" note="The nearest one is used" flush>
        {Object.keys(f.cues).length ? <table><thead><tr><th>Evidence</th><th className="u-num">Distance, estimated</th></tr></thead><tbody>
          {Object.entries(f.cues).sort((x, y) => x[1] - y[1]).map(([k, v]) => <tr key={k}><td>{capital(k)}</td><td className="u-num">{num(v)} m</td></tr>)}</tbody></table>
          : <p className="risk-analysis__none">No distance evidence was available for this frame.</p>}
      </Panel>
    </div>
    <div className="l-section l-halves">
      <Panel title="Limiting factors" note={total === frames.length ? "All frames" : `${frames.length} kept readings`} flush>{valid.length ? <Bars data={tally(valid.map((x) => x.limiting))} /> : <p className="risk-analysis__none">No frame had enough evidence.</p>}</Panel>
      <Panel title="Why evidence was rejected" flush>{warnings.length ? <Bars data={warnings} /> : <p className="risk-analysis__none">No frame was rejected.</p>}</Panel>
    </div>
    <Panel title="What the levels mean" className="l-section"><dl className="risk-analysis__rules">{(Object.keys(RISK) as Risk[]).map((r) => <div key={r}><dt><RiskMark risk={r} /></dt><dd>{RISK[r].rule}</dd></div>)}</dl></Panel>
  </>;
}
