// The previews of the first Dashboard (spec 0151; GLOSSARY: First Steps, Dashboard): example figures only where the
// person has too little history, and what a paste into the value fields holds.
import { describe, expect, it } from "vitest";
import type { CanvasData, Metric } from "@ziffr/core/types";
import { exampleData, pastedValues, periodsWithValue, periodsWord, showsExample } from "./previews";

const metric = { id: 1, slug: "calls", period: "month" } as Metric;
const data = { yearStart: 1, series: { calls: [{ period: "2026-11-01", value: 4 }] }, targets: { 1: [{ period: "2026-11-01", value: 9 }] }, projections: {}, breakdowns: {}, pending: {}, locked: {} } as unknown as CanvasData;

describe("the previews", () => {
  it("shows the person's numbers from three periods, the big number from one, and examples below that", () => {
    const looks = ["big-number", "line", "bars"];
    expect(looks.map((l) => showsExample(l, 0))).toEqual([true, true, true]);
    expect(looks.map((l) => showsExample(l, 1))).toEqual([false, true, true]);
    expect(looks.map((l) => showsExample(l, 2))).toEqual([false, true, true]);
    expect(looks.map((l) => showsExample(l, 3))).toEqual([false, false, false]);
    expect(periodsWithValue(data, metric)).toBe(1);
  });

  it("draws examples on a copy, up to the running period, without the person's targets", () => {
    const made = exampleData(data, metric, new Date(2026, 11, 31));
    expect(made.series.calls).toHaveLength(6);
    expect(made.series.calls.at(-1)?.period).toBe("2026-12-01");
    expect(made.targets[1]).toEqual([]);
    expect(data.series.calls).toHaveLength(1);
  });

  it("reads a pasted column or row, and names the periods", () => {
    expect(pastedValues("10\r\n20\n30\n")).toEqual(["10", "20", "30"]);
    expect(pastedValues("Oct\t10\nNov\t20")).toEqual(["10", "20"]);
    expect(pastedValues("10\t20")).toEqual(["10", "20"]);
    expect(periodsWord("quarter")).toBe("quarters");
  });
});
