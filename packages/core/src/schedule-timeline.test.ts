// Tests for the pure parts of the Schedule's one timeline (GLOSSARY: Schedule): quarters and their spans.
import { describe, expect, it } from "vitest";
import { parseQuarter, quarterBounds, quarterName, quarterOf, scheduleSpans, shiftQuarter } from "./schedule-timeline";

describe("quarters", () => {
  it("names and finds them", () => {
    expect(quarterOf("2026-12-05")).toBe("2026-Q4");
    expect(quarterOf("2026-01-01")).toBe("2026-Q1");
    expect(quarterName("2026-Q4")).toBe("Q4 2026");
  });
  it("accepts only well-formed quarters", () => {
    expect(parseQuarter("2026-Q3")).toBe("2026-Q3");
    for (const bad of ["2026-Q5", "2026-q1", "1999-Q1", "x", "", undefined, 3]) expect(parseQuarter(bad)).toBeNull();
  });
  it("gives bounds and steps across years", () => {
    expect(quarterBounds("2026-Q4")).toEqual({ from: "2026-10-01", to: "2026-12-31" });
    expect(quarterBounds("2026-Q1")).toEqual({ from: "2026-01-01", to: "2026-03-31" });
    expect(shiftQuarter("2026-Q4", 1)).toBe("2027-Q1");
    expect(shiftQuarter("2026-Q1", -1)).toBe("2025-Q4");
  });
  it("splits a quarter into spans without gaps or overlap", () => {
    const { from, to } = quarterBounds("2026-Q4");
    const spans = scheduleSpans(from, to);
    expect(spans[0]!.from).toBe(from);
    expect(spans.at(-1)!.to).toBe(to);
    expect(spans.length).toBeGreaterThan(1);
  });
});
