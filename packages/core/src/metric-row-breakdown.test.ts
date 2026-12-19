// pickableWithBreakdown (GLOSSARY: Breakdown, Hidden Metric): the chooser of a breakdown widget lists Metrics in use that have a breakdown.
import { describe, expect, it } from "vitest";
import { pickableWithBreakdown } from "./metric-row";

const m = (id: number, over: Record<string, unknown> = {}) => ({ id, ...over });

describe("pickableWithBreakdown", () => {
  it("keeps only Metrics with a breakdown", () => {
    expect(pickableWithBreakdown([m(1), m(2), m(3)], [2, 3]).map((x) => x.id)).toEqual([2, 3]);
  });
  it("offers nothing while it is not known, and nothing when none has one", () => {
    expect(pickableWithBreakdown([m(1)], null)).toEqual([]);
    expect(pickableWithBreakdown([m(1)], [])).toEqual([]);
  });
  it("still leaves out archived, hidden and Rating Metrics", () => {
    const metrics = [m(1, { archived_at: "2027-01-01" }), m(2, { hidden_from_lists: true }), m(3, { kind: "rating" }), m(4)];
    expect(pickableWithBreakdown(metrics, new Set([1, 2, 3, 4])).map((x) => x.id)).toEqual([4]);
  });
});
