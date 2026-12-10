import type { ReactNode } from "react";
import "../styles/readings.css";
import type { Frame, Provenance, Quantity } from "../types";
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

export const FrameAdvice = ({ frame: f }: { frame: Omit<Frame, "seq"> }) =>
  <Advice value={f.recommended_speed.value} fallback={f.is_fallback} label={f.is_fallback ? "fallback speed" : "recommended maximum"} note={f.guard_note} />;

export const Readings = ({ children }: { children: ReactNode }) => <div className="readings">{children}</div>;

const NAMES: Record<Provenance, string> = { ...PROVENANCE, simulated: "Entered by you" };
export const Source = ({ kind }: { kind: Provenance }) => <span className={`readings__source readings__source--${kind}`}>{NAMES[kind]}</span>;

export function Reading({ label, value, from, kind }: { label: ReactNode; value: ReactNode; from?: ReactNode; kind?: Provenance }) {
  return <div className="readings__row"><span className="readings__label">{label}</span><span className="readings__value">{value}</span>
    {(from || kind) && <p className="readings__from">{kind && <Source kind={kind} />} {from}</p>}</div>;
}

/** A reading that always states where its number came from. */
export function QuantityReading({ label, q, digits = 0, note }: { label: string; q: Quantity; digits?: number; note?: string }) {
  return <Reading label={label} value={qty(q, digits)} kind={q.provenance} from={note ?? q.note} />;
}
