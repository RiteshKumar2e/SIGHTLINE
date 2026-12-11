import type { Severity } from "../types";
import { preferences } from "./preferences";

const RANK: Record<Severity, number> = { notice: 0, caution: 1, warning: 2, critical: 3 };
const QUIET_MS = 2500, QUIET_CRITICAL_MS = 1000;
let context: AudioContext | null = null;
let last: { severity: Severity; at: number } | null = null;

export type SoundState = "unsupported" | "blocked" | "ready";
const listeners = new Set<() => void>();
export const watchSound = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const soundState = (): SoundState => (typeof AudioContext === "undefined" ? "unsupported" : context?.state === "running" ? "ready" : "blocked");

/** Browsers allow sound only after a click, so this is called from the Start button and the sound switch. */
export function prepareSound(): void {
  if (typeof AudioContext === "undefined") return;
  if (!context) { context = new AudioContext(); context.addEventListener("statechange", () => listeners.forEach((f) => f())); }
  void context.resume().catch(() => undefined);
}

/** Tones keep a distance from each other. A more severe one may cut in, so a critical warning never waits for a lesser one. */
export function maySound(severity: Severity, at: number, before: { severity: Severity; at: number } | null): boolean {
  if (!before || RANK[severity] > RANK[before.severity]) return true;
  return at - before.at >= (severity === "critical" ? QUIET_CRITICAL_MS : QUIET_MS);
}

/** Two short tones, higher for critical. No speech, and nothing that resembles a siren. Returns whether it was played. */
export function playAlert(severity: Severity): boolean {
  const c = context, now = performance.now();
  if (!c || c.state !== "running" || !maySound(severity, now, last)) return false;
  last = { severity, at: now };
  const loud = 0.35 * Math.min(1, Math.max(0.05, preferences().volume));
  for (const delay of [0, 0.18]) {
    const at = c.currentTime + delay, tone = c.createOscillator(), gain = c.createGain();
    tone.frequency.value = severity === "critical" ? 880 : 587;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(loud, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.14);
    tone.connect(gain).connect(c.destination);
    tone.start(at);
    tone.stop(at + 0.15);
  }
  return true;
}
