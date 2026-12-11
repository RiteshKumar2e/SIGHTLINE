import type { Analysis, OutputState, Provenance, Quantity, Risk, Severity, SpeedSource } from "../types";

export const MISSING = "n/a";

/** Whole numbers by default. Missing and non-finite values become "n/a", never 0. */
export function num(x: number | null | undefined, digits = 0): string {
  return x === null || x === undefined || !Number.isFinite(x) ? MISSING : x.toFixed(digits);
}

/** Advice is rounded down so that rounding can never raise it. */
export function advice(x: number | null | undefined): string {
  return x === null || x === undefined || !Number.isFinite(x) ? MISSING : String(Math.floor(x + 1e-6));
}

export const qty = (q: Quantity, digits = 0) => (q.value === null ? MISSING : `${num(q.value, digits)} ${q.unit}`);

export const clock = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;

export const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export const RISK: Record<Risk, { label: string; rule: string }> = {
  low: { label: "Normal", rule: "Speed is at most 85 % of the conservative limit" },
  moderate: { label: "Caution", rule: "Speed is within 15 % of the conservative limit" },
  high: { label: "High risk", rule: "Speed is above the conservative limit" },
  critical: { label: "Critical", rule: "Speed is above what even the best estimate supports" },
  insufficient: { label: "Insufficient information", rule: "No speed input, or perception was not reliable enough" },
};

export const PROVENANCE: Record<Provenance, string> = {
  measured: "Measured", estimated: "Estimated", assumed: "Assumed", simulated: "Simulated", derived: "Calculated", unavailable: "Not available",
};

/** Number input text to value. Blank or invalid text is null, so it can never be sent as 0. */
export function parseNumber(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (t === "") return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

/** Whether a text field holds a usable number. Blank is fine only when the field is optional. */
export function fieldOk(text: string, min?: number, max?: number, optional = false): boolean {
  const v = parseNumber(text);
  if (v === null) return optional && text.trim() === "";
  return v >= (min ?? -Infinity) && v <= (max ?? Infinity);
}

export const SPEED_SOURCE: Record<SpeedSource, string> = {
  none: "None", simulated: "Hypothetical", manual: "Hypothetical", log: "Measured, log file", sensor: "Measured, speed sensor",
};

export const SEVERITY: Record<Severity, string> = { notice: "Notice", caution: "Caution", warning: "High risk", critical: "Critical" };

export const STATE: Record<OutputState, string> = {
  VALID_ESTIMATE: "Estimate, checks passed", LOW_CONFIDENCE: "Low confidence", INSUFFICIENT_DATA: "Insufficient data",
  SENSOR_UNAVAILABLE: "Camera unavailable", PROCESSING_ERROR: "Processing error",
};

export const isBusy = (a: Analysis) => ["queued", "running", "paused"].includes(a.status);

export const ANALYSIS_STATE = { queued: "Waiting", running: "Analysing", paused: "Paused", done: "Complete", failed: "Failed", cancelled: "Cancelled" } as const;

export const timeOfDay = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour12: false });

export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function duration(s: number): string {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60);
  return h ? `${h} h ${m} min` : m ? `${m} min ${sec} s` : `${sec} s`;
}
