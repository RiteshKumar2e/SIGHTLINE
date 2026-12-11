import { useEffect, useState } from "react";
import { DistanceRuler } from "../components/DistanceRuler";
import { Notice, SpeedMode } from "../components/Notice";
import { NumberField } from "../components/NumberField";
import { PageHeader } from "../components/PageHeader";
import { Panel } from "../components/Panel";
import { Advice, Reading, Readings, Source } from "../components/Readings";
import { Verdict } from "../components/RiskMark";
import { Loading } from "../components/Status";
import { StoppingCurve } from "../components/StoppingCurve";
import { useLoad } from "../hooks/useLoad";
import { api, type CalcBody } from "../services/api";
import "../styles/safe-speed.css";
import type { Provenance, Risk, SafeSpeedResult } from "../types";
import { advice, fieldOk, MISSING, num, parseNumber } from "../utils/format";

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
  const bend = parseNumber(v.radius), scenario = cfg.data?.friction.find((x) => x.key === friction);
  const unknown = [
    kmh === null && ["Vehicle speed", "Risk is not assessed and no stopping distance is shown."],
    bend === null && ["Bend radius", margin ? "The road is taken as straight, with an allowance for a bend the camera may have missed." : "The road is taken as straight."],
    ["Friction under the tyres", "No camera can measure it. The value is a scenario."],
    margin && !check && ["Check of the margin", "It has not been tested on recordings it had not seen."],
  ].filter((x): x is string[] => !!x);
  const basis: [string, string, Provenance, string][] = [
    ["Clear road ahead", `${v.distance} m`, "simulated", margin && c ? `${num(c.credited_distance_m)} m credited after the uncertainty margin` : "Taken as exact"],
    ["Bend radius", bend === null ? "None entered" : `${v.radius} m`, bend === null ? "unavailable" : "simulated", bend === null ? (margin ? "A bend the camera may have missed is allowed for" : "Taken as straight") : margin ? "Tightened by the uncertainty margin" : "Taken as exact"],
    ["Vehicle speed", kmh === null ? "None entered" : `${v.speed} km/h`, kmh === null ? "unavailable" : "simulated", "Used for the risk check only"],
    ["Reaction time", `${v.reaction} s`, "assumed", "Distance covered before the brakes act"],
    ["Friction coefficient", c ? num(c.friction.value, 2) : MISSING, friction === "custom" ? "simulated" : "assumed", c?.friction.source ?? ""],
    ["Gradient", `${v.grade} %`, "simulated", "Only downhill gradients are used"],
    ["Gap left after stopping", `${num(stand)} m`, "assumed", "From Settings"],
  ];
  return <>
    <PageHeader title="Safe Speed" intro="The calculation behind the camera analysis, on numbers you type in. Nothing on this page is measured.">
      <div className="page-header__actions"><button onClick={reset}>Reset inputs</button></div>
    </PageHeader>
    {(error || cfg.error) && <div className="safe-speed__error"><Notice bad title="The calculation failed"><p>{error || cfg.error}</p></Notice></div>}

    <section className="safe-speed__result" aria-label="Result" aria-live="polite">
      {!ok ? <div className="safe-speed__none"><p className="safe-speed__none-title">No result</p><p>Correct the marked input to see a recommendation.</p></div> : out && c ? <>
        <div className="safe-speed__advice"><Advice value={c.recommended_kmh} label="recommended maximum" note={`Limited by ${c.limiting}. ${advice(c.point_kmh)} km/h if distance and bend were exactly right.`} />
          <Verdict risk={out.risk} text={out.text} /></div>
        <div className="safe-speed__road"><h2>Road needed and road available</h2>
          <DistanceRuler stop={c.stopping_distance_m} react={c.reaction_distance_m} credited={c.credited_distance_m} estimate={parseNumber(v.distance)} margin={stand} /></div>
        <div className="safe-speed__confidence"><h2>Confidence</h2>
          {margin ? <><p className="safe-speed__held">{check ? `Held in ${num(check.held * 100)} %` : "Not checked"}</p>
            <p>{check ? `The margin is meant to hold in ${num(check.target * 100)} % of frames. On recordings it had not seen, it held in ${num(check.held * 100)} %.` : "The margin has not been checked on unseen recordings."}</p></>
            : <><p className="safe-speed__held">None claimed</p><p>The margin is off, so the typed numbers are taken as exact.</p></>}</div>
      </> : <Loading>Calculating</Loading>}
    </section>

    <div className="safe-speed__work">
      <Panel title="Inputs" action={<SpeedMode source="simulated" />}>
        <div className="fields">
          <NumberField id="v" label="Vehicle speed" unit="km/h" min={0} max={200} optional value={v.speed} onChange={set("speed")} help="Hypothetical. Blank skips the risk check" />
          <NumberField id="d" label="Clear road ahead" unit="m" min={1} max={1000} value={v.distance} onChange={set("distance")} help="To the first obstruction or the end of the view" />
          <NumberField id="r" label="Bend radius" unit="m" min={10} max={100000} optional value={v.radius} onChange={set("radius")} help="Blank means a straight road" />
          <NumberField id="t" label="Reaction time" unit="s" min={0.5} max={5} value={v.reaction} onChange={set("reaction")} help="2.5 s is the IRC 73-2023 design value" />
          <NumberField id="g" label="Gradient" unit="%" min={-25} max={25} value={v.grade} onChange={set("grade")} help="Negative is downhill. Uphill gets no credit" />
          <div><label htmlFor="f" className="field__label">Friction scenario</label>
            <select id="f" value={friction} onChange={(e) => setFriction(e.target.value)}>
              {cfg.data?.friction.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}<option value="custom">Enter a value</option></select>
            <p className="field__help">{scenario?.source ?? "Entered by you. A camera cannot measure friction."}</p></div>
          {friction === "custom" && <NumberField id="mu" label="Friction coefficient" min={0.05} max={0.9} value={v.mu} onChange={set("mu")} />}
        </div>
        <label className="choice safe-speed__margin"><input type="checkbox" checked={margin} onChange={(e) => setMargin(e.target.checked)} />
          <span>Treat distance and bend as camera estimates, and apply the uncertainty margin</span></label>
      </Panel>
      <Panel title="What this result rests on">
        {ok ? <dl className="safe-speed__basis">{basis.map(([name, value, kind, note]) => <div key={name}><dt>{name}</dt><dd className="safe-speed__value">{value}</dd><dd className="safe-speed__source"><Source kind={kind} /> {note}</dd></div>)}</dl> : <p className="u-muted">Waiting for usable inputs.</p>}
      </Panel>
    </div>

    <section className="safe-speed__unknown" aria-label="Missing data"><h2>Not known</h2><ul>{unknown.map(([name, note]) => <li key={name}><strong>{name}</strong>{note}</li>)}</ul></section>

    {ok && c && <div className="safe-speed__work">
      <Panel title="Stopping distance by speed" note={`${num(stand)} m gap included`}><StoppingCurve calc={c} speed={kmh} margin={stand} /></Panel>
      <Panel title="How it is calculated">
        <p className="safe-speed__formula">d = v × t + v² / (2 × g × (μ + G))</p>
        <Readings>
          <Reading label="Reaction distance" kind="derived" value={c.reaction_distance_m === null ? MISSING : `${num(c.reaction_distance_m, 1)} m`} from={kmh === null ? "Needs a vehicle speed" : `Speed ${num(kmh / 3.6, 1)} m/s times the reaction time`} />
          <Reading label="Braking distance" kind="derived" value={c.braking_distance_m === null ? MISSING : `${num(c.braking_distance_m, 1)} m`} from="μ is friction, G the downhill gradient" />
          <Reading label="Stopping distance at your speed" kind="derived" value={c.stopping_distance_m === null ? MISSING : `${num(c.stopping_distance_m)} m`} />
          <Reading label="Limit from sight distance" kind="derived" value={`${advice(c.sight_kmh)} km/h`} from="Highest speed that stops within the credited distance" />
          <Reading label="Limit from the bend" kind="derived" value={v.radius || margin ? `${advice(c.curve_kmh)} km/h` : "No bend"} from="v² = g × (e + f) × R, with side friction f from Settings" />
        </Readings>
      </Panel></div>}
  </>;
}
