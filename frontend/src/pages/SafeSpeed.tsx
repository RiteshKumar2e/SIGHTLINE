import { useEffect, useState } from "react";
import { DistanceRuler } from "../components/DistanceRuler";
import { Notice, SpeedMode } from "../components/Notice";
import { NumberField } from "../components/NumberField";
import { PageHeader } from "../components/PageHeader";
import { Advice, Reading, Readings } from "../components/Readings";
import { Verdict } from "../components/RiskMark";
import { Loading } from "../components/Status";
import { StoppingCurve } from "../components/StoppingCurve";
import { useLoad } from "../hooks/useLoad";
import { api, type CalcBody } from "../services/api";
import "../styles/safe-speed.css";
import type { Risk, SafeSpeedResult } from "../types";
import { advice, fieldOk, num, parseNumber } from "../utils/format";

const START = { speed: "60", distance: "60", radius: "", reaction: "2.5", grade: "0", mu: "0.35" };

export function SafeSpeed() {
  const cfg = useLoad(api.settings);
  const [v, setV] = useState(START);
  const [friction, setFriction] = useState("irc66"), [margin, setMargin] = useState(true);
  const [out, setOut] = useState<{ calc: SafeSpeedResult; risk: Risk; text: string } | null>(null), [error, setError] = useState("");
  const set = (k: keyof typeof START) => (x: string) => setV((p) => ({ ...p, [k]: x }));

  useEffect(() => {
    if (!cfg.data) return;
    const s = cfg.data.settings;
    setV((p) => ({ ...p, reaction: String(s.reaction_time_s), grade: String(Math.round(Number(s.grade) * 1000) / 10), mu: String(s.custom_mu ?? 0.35) }));
    setFriction(String(s.friction));
  }, [cfg.data]);

  const check = cfg.data?.calibration.check;
  const ok = fieldOk(v.speed, 0, 200, true) && fieldOk(v.distance, 1, 1000) && fieldOk(v.radius, 10, 100000, true) && fieldOk(v.reaction, 0.5, 5)
    && fieldOk(v.grade, -25, 25) && (friction !== "custom" || fieldOk(v.mu, 0.05, 0.9));

  useEffect(() => {
    if (!cfg.data || !ok) return;
    const stop = new AbortController();
    const body: CalcBody = {
      speed_kmh: parseNumber(v.speed), clear_distance_m: parseNumber(v.distance)!, curve_radius_m: parseNumber(v.radius), apply_margin: margin,
      settings: {
        ...cfg.data.settings, reaction_time_s: parseNumber(v.reaction), grade: parseNumber(v.grade)! / 100, friction,
        custom_mu: friction === "custom" ? parseNumber(v.mu) : null,
      },
    };
    const t = window.setTimeout(() => {
      Promise.all([api.safeSpeed(body, stop.signal), api.risk(body, stop.signal)]).then(
        ([calc, r]) => { setOut({ calc, risk: r.risk, text: r.explanation }); setError(""); },
        (e: Error) => { if (e.name !== "AbortError") setError(e.message); });
    }, 150);
    return () => { window.clearTimeout(t); stop.abort(); };
  }, [v, friction, margin, cfg.data, ok]);

  const stand = Number(cfg.data?.settings.standstill_margin_m ?? 5), c = out?.calc, kmh = parseNumber(v.speed);
  const reset = () => { setV({ ...START, reaction: String(cfg.data?.settings.reaction_time_s ?? START.reaction) }); setFriction("irc66"); setMargin(true); };
  return <>
    <PageHeader title="Safe Speed" intro="The calculation the camera analysis uses, on numbers you type in. Nothing on this page is measured.">
      <div className="page-header__actions"><button onClick={reset}>Reset inputs</button></div>
    </PageHeader>
    {(error || cfg.error) && <Notice bad title="The calculation failed"><p>{error || cfg.error}</p></Notice>}
    <div className="safe-speed__layout">
      <section className="safe-speed__inputs l-panel"><h2>Inputs</h2>
        <SpeedMode source="simulated" />
        <div className="fields">
          <NumberField id="v" label="Vehicle speed" unit="km/h" min={0} max={200} optional value={v.speed} onChange={set("speed")} help="Hypothetical. Blank skips the risk check" />
          <NumberField id="d" label="Clear road ahead" unit="m" min={1} max={1000} value={v.distance} onChange={set("distance")} help="To the first obstruction or the end of the view" />
          <NumberField id="r" label="Bend radius" unit="m" min={10} max={100000} optional value={v.radius} onChange={set("radius")} help="Blank means a straight road" />
          <NumberField id="t" label="Reaction time" unit="s" min={0.5} max={5} value={v.reaction} onChange={set("reaction")} help="2.5 s is the IRC 73-2023 design value" />
          <NumberField id="g" label="Gradient" unit="%" min={-25} max={25} value={v.grade} onChange={set("grade")} help="Negative is downhill. Uphill gets no credit" />
          <div><label htmlFor="f" className="field__label">Friction scenario</label>
            <select id="f" value={friction} onChange={(e) => setFriction(e.target.value)}>
              {cfg.data?.friction.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}<option value="custom">Enter a value</option></select>
            <p className="field__help">{cfg.data?.friction.find((x) => x.key === friction)?.source ?? "Entered by you. A camera cannot measure friction."}</p></div>
          {friction === "custom" && <NumberField id="mu" label="Friction coefficient" min={0.05} max={0.9} value={v.mu} onChange={set("mu")} />}
        </div>
        <label className="choice"><input type="checkbox" checked={margin} onChange={(e) => setMargin(e.target.checked)} />
          <span>Treat distance and bend as camera estimates, and apply the uncertainty margin</span></label>
      </section>
      <section className="l-stack safe-speed__result" aria-live="polite">
        {!ok ? <Notice title="No result"><p>Correct the marked input to see a recommendation.</p></Notice> : out && c ? <>
          <div className="l-panel"><Advice value={c.recommended_kmh} label="recommended maximum" note={`Limited by ${c.limiting}.`} /></div>
          <Verdict risk={out.risk} text={out.text} />
          <Readings>
            <Reading label="Sight distance used" kind="derived" value={`${num(c.credited_distance_m)} m`} from={margin ? "Your distance after the uncertainty margin" : "Your distance, taken as exact"} />
            <Reading label="Speed without the margin" kind="derived" value={`${advice(c.point_kmh)} km/h`} from="If distance and bend were exactly right" />
            <Reading label="Stopping distance at your speed" kind="derived" value={c.stopping_distance_m === null ? "n/a" : `${num(c.stopping_distance_m)} m`} from={`Plus a ${num(stand)} m gap left after stopping`} />
            <Reading label="Confidence" kind="assumed" value={margin ? "Margin applied" : "None claimed"}
              from={margin ? check ? `Meant to hold in ${num(check.target * 100)} % of frames. On recordings it had not seen, it held in ${num(check.held * 100)} %.` : "The margin has not been checked on unseen recordings." : "Typed numbers carry no measured confidence."} />
          </Readings></> : <Loading>Calculating</Loading>}
      </section>
    </div>
    {ok && c && <>
      <section className="l-section"><h2>Road needed and road available</h2>
        <DistanceRuler stop={c.stopping_distance_m} react={c.reaction_distance_m} credited={c.credited_distance_m} estimate={parseNumber(v.distance)} margin={stand} /></section>
      <section className="l-section l-halves">
        <div className="l-stack"><h2>Stopping distance by speed, {num(stand)} m gap included</h2><StoppingCurve calc={c} speed={kmh} margin={stand} /></div>
        <div className="l-stack"><h2>How it is calculated</h2>
          <p className="safe-speed__formula">d = v·t + v² / (2·g·(μ + G))</p>
          <Readings>
            <Reading label="v, speed" kind={kmh === null ? "unavailable" : "simulated"} value={kmh === null ? "n/a" : `${num(kmh / 3.6, 1)} m/s`} />
            <Reading label="t, reaction time" kind="assumed" value={`${v.reaction} s`} from="Distance covered before the brakes act" />
            <Reading label="μ, tyre-road friction" kind="assumed" value={num(c.friction.value, 2)} from={c.friction.source} />
            <Reading label="G, gradient" kind="simulated" value={`${v.grade} %`} from="Only downhill gradients are used" />
            <Reading label="Reaction distance" kind="derived" value={c.reaction_distance_m === null ? "n/a" : `${num(c.reaction_distance_m, 1)} m`} />
            <Reading label="Braking distance" kind="derived" value={c.braking_distance_m === null ? "n/a" : `${num(c.braking_distance_m, 1)} m`} />
            <Reading label="Limit from sight distance" kind="derived" value={`${advice(c.sight_kmh)} km/h`} />
            <Reading label="Limit from the bend" kind="derived" value={v.radius || margin ? `${advice(c.curve_kmh)} km/h` : "No bend"} from="v = √(g·(e + f)·R), with side friction f from Settings. The margin allows for a bend the camera may have missed" />
          </Readings></div>
      </section></>}
  </>;
}
