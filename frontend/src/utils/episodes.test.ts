import { describe, expect, it } from "vitest";
import type { Frame, Risk } from "../types";
import { episodes } from "./episodes";

const frame = (time_s: number, risk: Risk, valid = true, limiting = "sight distance") =>
  ({ time_s, risk, valid, limiting, risk_text: risk, reasons: valid ? [] : [`Road confidence 0.${time_s} is too low`], confidence: { value: 0.9 } }) as unknown as Frame;

describe("episodes", () => {
  it("joins neighbouring frames and keeps the worst", () => {
    const e = episodes([frame(0, "low"), frame(1, "moderate"), frame(2, "critical"), frame(3, "high"), frame(4, "low"), frame(5, "high")]);
    expect(e.map((x) => [x.risk, x.from, x.to, x.worst])).toEqual([["critical", 1, 3, 2], ["high", 5, 5, 5]]);
  });
  it("keeps missing evidence apart from risk", () => {
    const e = episodes([frame(0, "high"), frame(1, "insufficient", false), frame(2, "insufficient", false)]);
    expect(e.map((x) => [x.risk, x.frames])).toEqual([["high", 1], ["insufficient", 2]]);
  });
  it("reports nothing when only the speed is unknown", () => expect(episodes([frame(0, "insufficient"), frame(1, "insufficient")])).toEqual([]));
});
