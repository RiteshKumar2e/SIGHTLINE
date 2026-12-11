import { describe, expect, it } from "vitest";
import { maySound } from "./sound";
import { spread } from "./spread";

describe("warning tones", () => {
  it("keeps a distance between equal warnings", () => {
    const before = { severity: "warning", at: 1000 } as const;
    expect(maySound("warning", 2000, null)).toBe(true);
    expect(maySound("warning", 2000, before)).toBe(false);
    expect(maySound("caution", 3600, before)).toBe(true);
  });
  it("lets a critical one cut in, and repeats it sooner", () => {
    expect(maySound("critical", 1001, { severity: "warning", at: 1000 })).toBe(true);
    expect(maySound("critical", 1500, { severity: "critical", at: 1000 })).toBe(false);
    expect(maySound("critical", 2100, { severity: "critical", at: 1000 })).toBe(true);
  });
});

describe("measured times", () => {
  it("needs enough samples", () => {
    expect(spread([1, 2, 3, 4])).toBeNull();
    expect(spread([5, 1, 3, 2, 4])).toEqual({ n: 5, mean: 3, p50: 3, p95: 5, p99: null });
  });
});
