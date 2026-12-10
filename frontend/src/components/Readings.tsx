import type { ReactNode } from "react";
import "../styles/readings.css";
import type { Frame, Quantity } from "../types";
import { advice, PROVENANCE, qty } from "../utils/format";

export function Advice({ value, label, note, fallback }: { value: number | null; label: string; note?: string; fallback?: boolean }) {
  return (
    <div className={`advice${fallback ? " advice--fallback" : ""}`}>
      <span className="advice__value">{advice(value)}</span>
      <span className="advice__unit">km/h<br /><strong>{label}</strong></span>
      {note && <p className="advice__note">{note}</p>}
    </div>
  );
}

export const FrameAdvice = ({ frame: f }: { frame: Frame }) =>
  <Advice value={f.recommended_speed.value} fallback={f.is_fallback} label={f.is_fallback ? "fallback speed" : "recommended maximum"} note={f.guard_note} />;

export const Readings = ({ children }: { children: ReactNode }) => <div className="readings">{children}</div>;

export function Reading({ label, value, from }: { label: ReactNode; value: ReactNode; from?: ReactNode }) {
  return <div className="readings__row"><span className="readings__label">{label}</span><span className="readings__value">{value}</span>
    {from && <p className="readings__from">{from}</p>}</div>;
}

/** A reading that always states where its number came from. */
export function QuantityReading({ label, q, digits = 0, note }: { label: string; q: Quantity; digits?: number; note?: string }) {
  const extra = note ?? q.note;
  return <Reading label={label} value={qty(q, digits)} from={`${PROVENANCE[q.provenance]}${extra ? `. ${extra}` : ""}`} />;
}
