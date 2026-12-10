import type { ReactNode } from "react";
import { advice, MISSING, num, PROVENANCE, RISK } from "../services/format";
import type { Frame, Quantity, Risk } from "../services/types";

export function RiskMark({ risk }: { risk: Risk }) {
  return <span className={`risk ${risk}`}><i aria-hidden="true" />{RISK[risk].label}</span>;
}

export function Verdict({ risk, text }: { risk: Risk; text: string }) {
  return <div className={`verdict ${risk}`} role="status"><RiskMark risk={risk} /><p>{text}</p></div>;
}

export function Advice({ frame }: { frame: Frame }) {
  const q = frame.recommended_speed;
  return (
    <div>
      <div className={`advice${frame.is_fallback ? " fallback" : ""}`}>
        <span className="big">{advice(q.value)}</span>
        <span className="unit">km/h<br /><strong>{frame.is_fallback ? "fallback speed" : "recommended maximum"}</strong></span>
      </div>
      {frame.guard_note && <p className="small muted" style={{ marginTop: 10 }}>{frame.guard_note}</p>}
    </div>
  );
}

export function Reading({ label, q, digits = 0, children }: { label: string; q: Quantity; digits?: number; children?: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{q.value === null ? MISSING : `${num(q.value, digits)} ${q.unit}`}</dd>
      <p className="from">{PROVENANCE[q.provenance]}{children || q.note ? ". " : ""}{children ?? q.note}</p>
    </div>
  );
}

export function SpeedMode({ source }: { source: "none" | "simulated" | "log" }) {
  return <span className="mode">{{
    none: "No vehicle speed: risk not assessed", simulated: "Simulation mode: hypothetical speed", log: "Measured speed from log file",
  }[source]}</span>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="notice"><p>{children}</p></div>;
}

export function PageHead({ title, intro, children }: { title: string; intro?: string; children?: ReactNode }) {
  return <header className="page-head"><div><h1>{title}</h1>{intro && <p>{intro}</p>}</div>{children}</header>;
}
