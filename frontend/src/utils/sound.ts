import type { Severity } from "../types";

let context: AudioContext | null = null;

/** Browsers allow sound only after a click, so this is called from the Start button and the sound switch. */
export function prepareSound(): void {
  context ??= new AudioContext();
  void context.resume();
}

/** Two short tones, higher for critical. No speech, and nothing that resembles a siren. */
export function playAlert(severity: Severity): void {
  const c = context;
  if (!c || c.state !== "running") return;
  for (const delay of [0, 0.18]) {
    const at = c.currentTime + delay, tone = c.createOscillator(), gain = c.createGain();
    tone.frequency.value = severity === "critical" ? 880 : 587;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.2, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.14);
    tone.connect(gain).connect(c.destination);
    tone.start(at);
    tone.stop(at + 0.15);
  }
}
