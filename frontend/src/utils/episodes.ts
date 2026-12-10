import type { Frame, Risk } from "../types";

/** A run of neighbouring frames that needed attention, so a list shows situations and not single frames. */
export interface Episode {
  from: number; to: number; worst: number;   // positions in the frame list
  risk: Risk; start_s: number; end_s: number;
  cause: string; text: string; confidence: number | null; frames: number;
}

const RANK: Record<Risk, number> = { low: 0, insufficient: 1, moderate: 2, high: 3, critical: 4 };

export function episodes(frames: Frame[]): Episode[] {
  const out: Episode[] = [];
  let open: Episode | null = null;
  frames.forEach((f, i) => {
    if (f.risk === "low" || (f.risk === "insufficient" && f.valid)) { open = null; return; } // valid but no speed input: nothing to report
    const cause = f.valid ? f.limiting : f.reasons[0]?.replace(/confidence [\d.]+ is/, "confidence is") ?? "not enough evidence";
    const same: boolean = open !== null && (open.risk === "insufficient") === (f.risk === "insufficient") && open.cause === cause;
    if (!open || !same) {
      open = { from: i, to: i, worst: i, risk: f.risk, start_s: f.time_s, end_s: f.time_s, cause, text: f.valid ? f.risk_text : cause, confidence: f.confidence.value, frames: 1 };
      out.push(open);
      return;
    }
    open.to = i;
    open.end_s = f.time_s;
    open.frames++;
    if (RANK[f.risk] > RANK[open.risk]) Object.assign(open, { risk: f.risk, worst: i, text: f.risk_text, confidence: f.confidence.value });
  });
  return out;
}
