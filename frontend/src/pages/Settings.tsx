import { useEffect, useState } from "react";
import { NumberField } from "../components/NumberField";
import { PageHeader } from "../components/PageHeader";
import { Reading, Readings } from "../components/Readings";
import { useLoad } from "../hooks/useLoad";
import { api } from "../services/api";
import "../styles/settings.css";
import type { EngineSettings, SettingsResponse } from "../types";
import { fieldOk, num, parseNumber } from "../utils/format";

type Spec = [key: string, label: string, unit?: string, optional?: boolean];
const GROUPS: { title: string; intro: string; fields: Spec[] }[] = [
  { title: "Camera", intro: "Distances depend on these more than on anything else. Measure the lens height, and use a calibrated focal length if you have one.",
    fields: [["camera_height_m", "Lens height", "m"], ["hfov_deg", "Horizontal field of view", "degrees"], ["focal_px", "Focal length", "px", true], ["horizon_frac", "Horizon position"]] },
  { title: "Driver and road", intro: "Assumptions, not measurements. Friction in particular cannot be read from an image.",
    fields: [["reaction_time_s", "Reaction time", "s"], ["grade", "Gradient"], ["lateral_friction", "Side friction in bends"], ["superelevation", "Superelevation"],
      ["standstill_margin_m", "Gap left after stopping", "m"], ["night_range_m", "Headlight range", "m"]] },
  { title: "Decision", intro: "How cautious the advice is. A smaller exceedance share or a larger widening factor gives lower speeds.",
    fields: [["alpha", "Allowed exceedance share"], ["domain_inflation", "Widening for other cameras and roads"], ["min_confidence", "Minimum road score"],
      ["posted_limit_kmh", "Posted limit", "km/h", true], ["speed_ceiling_kmh", "Highest speed ever advised", "km/h"], ["fallback_kmh", "Fallback speed", "km/h"]] },
];
const ALL = GROUPS.flatMap((g) => g.fields);
const asText = (x: EngineSettings[string]) => (x === null || x === undefined ? "" : String(x));

export function Settings() {
  const cfg = useLoad(api.settings), models = useLoad(api.models);
  const [saved, setSaved] = useState<SettingsResponse | null>(null);
  const [text, setText] = useState<Record<string, string> | null>(null), [other, setOther] = useState<EngineSettings>({});
  const [message, setMessage] = useState(""), [error, setError] = useState("");
  const r = saved ?? cfg.data;
  const fill = (s: EngineSettings) => {
    setText(Object.fromEntries([...ALL.map(([k]) => k), "custom_mu"].map((k) => [k, asText(s[k])])));
    setOther({ horizon_mode: s.horizon_mode, camera_calibrated: s.camera_calibrated, friction: s.friction, light_mode: s.light_mode, use_depth: s.use_depth });
  };
  useEffect(() => { if (cfg.data) fill(cfg.data.settings); }, [cfg.data]);
  if (!r || !text) return <><PageHeader title="Settings" />{cfg.error && <p className="u-error" role="alert">{cfg.error}</p>}</>;

  const limits = (k: string) => {
    const p = r.schema[k], q = p?.anyOf?.find((x) => x.maximum !== undefined) ?? p;
    return { min: q?.minimum ?? q?.exclusiveMinimum, max: q?.maximum };
  };
  const good = ALL.every(([k, , , opt]) => fieldOk(text[k], limits(k).min, limits(k).max, opt)) && (other.friction !== "custom" || fieldOk(text.custom_mu, 0.05, 0.9));
  const edit = (k: string) => (x: string) => { setText({ ...text, [k]: x }); setMessage(""); };
  const choose = (k: string, x: string | boolean) => { setOther({ ...other, [k]: x }); setMessage(""); };
  const save = async () => {
    setError("");
    const body: EngineSettings = { ...r.settings, ...other, ...Object.fromEntries(Object.entries(text).map(([k, x]) => [k, parseNumber(x)])) };
    if (body.friction !== "custom") body.custom_mu = null;
    try {
      const x = await api.saveSettings(body);
      setSaved(x);
      fill(x.settings);
      setMessage("Saved. New analyses will use these values.");
    } catch (e) { setError((e as Error).message); }
  };
  const c = r.calibration;
  return <>
    <PageHeader title="Settings" intro="Every engineering assumption in one place. Each analysis keeps a copy of the values it used." />
    <form onSubmit={(e) => { e.preventDefault(); if (good) save(); }}>
      {GROUPS.map((g) => <section className="settings__group l-stack" key={g.title}>
        <div><h2>{g.title}</h2><p className="u-muted">{g.intro}</p></div>
        <div className="fields">
          {g.fields.map(([k, label, unit, opt]) => <NumberField key={k} id={k} label={label} unit={unit} optional={opt} {...limits(k)} value={text[k]} onChange={edit(k)} help={r.schema[k]?.description} />)}
          {g.title === "Driver and road" && <>
            <div><label htmlFor="light_mode">Time of day</label><select id="light_mode" value={String(other.light_mode)} onChange={(e) => choose("light_mode", e.target.value)}>
              <option value="auto">Judge from the image</option><option value="day">Day</option><option value="night">Night</option></select>
              <p className="field__help">Choose night after dark. Street lights can make a night scene look like day to the automatic check.</p></div>
            <div><label htmlFor="friction">Friction scenario</label><select id="friction" value={String(other.friction)} onChange={(e) => choose("friction", e.target.value)}>
              {r.friction.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}<option value="custom">Enter a value</option></select></div>
            {other.friction === "custom" && <NumberField id="custom_mu" label="Friction coefficient" min={0.05} max={0.9} value={text.custom_mu} onChange={edit("custom_mu")} />}</>}
        </div>
        {g.title === "Camera" && <div>
          <label className="choice"><input type="checkbox" checked={other.horizon_mode === "auto"} onChange={(e) => choose("horizon_mode", e.target.checked ? "auto" : "fixed")} />Correct the horizon from lane lines when two are visible</label>
          <label className="choice"><input type="checkbox" checked={!!other.camera_calibrated} onChange={(e) => choose("camera_calibrated", e.target.checked)} />These camera values were measured, not guessed</label></div>}
      </section>)}
      <section className="settings__group l-stack"><h2>Models</h2>
        {models.error && <p className="u-error">{models.error}</p>}
        <div className="l-scroll"><table><thead><tr><th>Model</th><th>Used for</th><th>Trained on</th><th>Licence</th><th>State</th></tr></thead><tbody>
          {models.data?.models.map((m) => <tr key={m.key}><td><code>{m.file}</code></td><td>{m.role}<p className="field__help">{m.caveat}</p></td><td>{m.trained_on}</td><td>{m.license}</td><td>{m.error ?? m.state}</td></tr>)}</tbody></table></div>
        <label className="choice"><input type="checkbox" checked={!!other.use_depth} onChange={(e) => choose("use_depth", e.target.checked)} />
          <span>Run the depth cross-check. It gave no measurable gain on KITTI and adds about a second per frame on a small CPU.</span></label>
      </section>
      <div className="settings__actions l-row"><button className="button--primary" disabled={!good}>Save settings</button>
        <button type="button" onClick={() => { fill(r.defaults); setMessage("Defaults filled in. Save to keep them."); }}>Fill in defaults</button>
        <span role="status">{message}</span>{error && <span className="u-error" role="alert">{error}</span>}</div>
    </form>
    <section className="l-section"><h2>Uncertainty margin in use</h2><Readings>
      <Reading label="Equivalent pitch error covered" value={`${num(c.q_theta_mrad, 1)} mrad`} from={c.calibrated ? `${c.frames} frames. ${c.source}. Multiplied by the widening factor.` : c.source} />
      <Reading label="Curvature error covered" value={`${num(c.q_kappa_per_km, 1)} per km`} />
      <Reading label="Longest distance ever credited" value={`${num(c.ceiling_m)} m`} from="Lens height divided by the widened pitch error" />
    </Readings></section>
  </>;
}
