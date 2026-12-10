import { Bars, Timeline } from "../components/charts";
import { RiskMark, Verdict } from "../components/ui";
import { AnalysisPage } from "../features/current";
import { advice, clock, num, RISK } from "../services/format";
import type { Risk } from "../services/types";

export function RiskPage() {
  return <AnalysisPage base="/risk" title="Risk analysis" intro="Which constraint set the speed, how much the uncertainty margin cost, and how often there was not enough evidence.">
    {(a, frames, at, setAt) => {
      const f = frames[at];
      const count = (r: Risk) => frames.filter((x) => x.risk === r).length;
      const why = Object.entries(frames.flatMap((x) => x.reasons).reduce<Record<string, number>>((m, r) => {
        const k = r.replace(/\d\.\d+/g, "n"); m[k] = (m[k] ?? 0) + 1; return m; }, {})).sort((x, y) => y[1] - x[1]);
      const steps: [string, number | null, string][] = [
        ["Best estimate, no margin", f.point_speed.value, "Speed if every estimate were exactly right"],
        ["Limit from sight distance", f.sight_speed.value, "Uses the credited distance"],
        ["Limit from road curvature", f.curve_speed.value, "Uses the tightest bend the estimate allows"],
        ["Advice after the temporal guard", f.recommended_speed.value, f.guard_note || "Falls at once, rises slowly"],
      ];
      return <>
        <Timeline frames={frames} at={at} onSelect={setAt} />
        <section className="halves">
          <div className="stack"><h2>Selected frame, {clock(f.time_s)}</h2>
            <Verdict risk={f.risk} text={f.risk_text} />
            <table><thead><tr><th>Step</th><th className="num">km/h</th></tr></thead><tbody>
              {steps.map(([k, v, n]) => <tr key={k}><td>{k}<div className="small muted">{n}</div></td><td className="num">{advice(v)}</td></tr>)}</tbody></table>
            {f.valid ? <p>Limiting factor: <strong>{f.limiting}</strong>.</p> : f.reasons.map((r) => <p key={r}>{r}</p>)}
          </div>
          <div className="stack"><h2>What limited the view</h2>
            {Object.keys(f.cues).length ? <><table><thead><tr><th>Cue</th><th className="num">Distance</th></tr></thead><tbody>
              {Object.entries(f.cues).sort((x, y) => x[1] - y[1]).map(([k, v]) => <tr key={k}><td>{k}</td><td className="num">{num(v)} m</td></tr>)}</tbody></table>
              <p className="small muted">The nearest cue wins. An extra cue can only shorten the distance.</p></> : <p>No cue was available for this frame.</p>}
          </div>
        </section>
        <section className="halves">
          <div><h2>Frames by risk state</h2><table><thead><tr><th>State</th><th>Rule</th><th className="num">Frames</th></tr></thead><tbody>
            {(Object.keys(RISK) as Risk[]).map((r) => <tr key={r}><td style={{ whiteSpace: "nowrap" }}><RiskMark risk={r} /></td><td className="small">{RISK[r].rule}</td><td className="num">{count(r)}</td></tr>)}</tbody></table></div>
          <div className="stack"><div><h2>Limiting factor, all frames</h2>
            {frames.some((x) => x.valid) ? <Bars unit="" data={Object.entries(frames.filter((x) => x.valid).reduce<Record<string, number>>((m, x) => ({ ...m, [x.limiting]: (m[x.limiting] ?? 0) + 1 }), {}))} /> : <p>No frame had enough evidence.</p>}</div>
            {why.length > 0 && <div><h2>Warnings raised</h2><Bars unit="" data={why} /></div>}
            <p className="small muted">Speed input for this analysis: {{ none: "none", simulated: "simulated", log: "measured log" }[a.request.speed_source]}.</p></div>
        </section>
      </>;
    }}
  </AnalysisPage>;
}
