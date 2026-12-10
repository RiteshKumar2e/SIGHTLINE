import { describe, expect, it } from "vitest";
import { errorText } from "../services/api";
import { advice, clock, num, parseNumber, qty } from "./format";

describe("missing values", () => {
  it("never turns missing into zero", () => {
    for (const x of [null, undefined, NaN, Infinity]) {
      expect(num(x)).toBe("n/a");
      expect(advice(x)).toBe("n/a");
    }
    expect(num(0)).toBe("0");
    expect(qty({ value: null, unit: "m", lower: null, upper: null, provenance: "unavailable", note: "" })).toBe("n/a");
    expect(parseNumber("")).toBeNull();
    expect(parseNumber("abc")).toBeNull();
    expect(parseNumber("0")).toBe(0);
    expect(parseNumber("2,5")).toBe(2.5);
  });
});

describe("formatting", () => {
  it("rounds advice down only", () => {
    expect(advice(49.9)).toBe("49");
    expect(advice(30.000000000000004)).toBe("30");
    expect(advice(29.9999999999)).toBe("30");
  });
  it("formats time", () => expect(clock(65.25)).toBe("1:05.3"));
  it("reads validation errors", () => {
    expect(errorText({ detail: [{ loc: ["body", "rate_hz"], msg: "Value error, too low" }] }, 422)).toBe("rate hz: too low");
    expect(errorText({ detail: "Not found." }, 404)).toBe("Not found.");
    expect(errorText(null, 502)).toContain("backend");
  });
});
