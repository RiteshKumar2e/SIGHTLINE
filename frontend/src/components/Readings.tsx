import type { ReactNode } from "react";
import "../styles/readings.css";
import type { Frame, OutputState, Provenance, Quantity } from "../types";
import { advice, PROVENANCE, qty, STATE } from "../utils/format";

export function Advice({ value, label, note, fallback }: { value: number | null; label: string; note?: string; fallback?: boolean }) {
  return (
    <div className={`advice${fallback ? " advice--fallback" : ""}`}>
      <span className="advice__value">{advice(value)}</span>
      <span className="advice__unit">km/h<br /><strong>{label}</strong></span>
      {note && <p className="advice__note">{note}</p>}
    </div>
  );
}

/** Says what a result is worth, in words and not by colour alone. */
export const DataState = ({ state, children }: { state: OutputState; children?: ReactNode }) =>
  <div className={`data-state data-state--${state === "VALID_ESTIMATE" ? "valid" : state === "LOW_CONFIDENCE" ? "low" : "none"}`}><p className="data-state__name">{STATE[state]}</p>{children}</div>;

/** The advice of one frame with what it is worth. Without enough evidence there is no number at all. */
export function FrameAdvice({ frame: f, note }: { frame: Omit<Frame, "seq">; note?: string }) {
  const v = f.recommended_speed.value, why = v === null ? (f.reasons.length ? f.reasons : [f.guard_note]) : f.doubts;
  return <div className="l-stack l-stack--tight">
    {v === null ? <p className="advice__missing">No speed advice</p>
      : <Advice value={v} fallback={f.is_fallback} label={f.is_fallback ? "held from the last clear view" : "recommended maximum"} note={note ?? (f.is_fallback ? "" : f.guard_note)} />}
    <DataState state={f.state}>{why.filter(Boolean).length > 0 && <p>{why.join(" ")}</p>}{f.missing.length > 0 && <p>Missing input: {f.missing.join(", ")}.</p>}</DataState>
  </div>;
}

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
