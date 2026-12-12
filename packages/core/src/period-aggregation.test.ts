// The Period Figure per In-period Aggregation (spec 0110, ticket 2; GLOSSARY: Period Figure, In-period Aggregation).
import { describe, expect, it } from "vitest";
import { addUp } from "./adding-up";
import { aggregate, AGGREGATIONS } from "./test/period-figure-harness";
import { figureOf, IN_PERIOD_AGGREGATIONS, isInPeriodAggregation, planFigure } from "./period-aggregation";

describe("figureOf", () => {
  it("is null for no values", () => { for (const k of IN_PERIOD_AGGREGATIONS) expect(figureOf(k, [])).toBeNull(); });
  it("takes the last, the first, the least and the most", () => {
    expect(figureOf("last", [3, 1, 2])).toBe(2);
    expect(figureOf("first", [3, 1, 2])).toBe(3);
    expect(figureOf("min", [3, 1, 2])).toBe(1);
    expect(figureOf("max", [3, 1, 2])).toBe(3);
    expect(figureOf("min", [-1, -1, 5])).toBe(-1);
    expect(figureOf("max", [4, 4, -5])).toBe(4);
  });
  it("adds exactly (0.1 + 0.2 is 0.3) and averages exactly", () => {
    expect(figureOf("sum", [0.1, 0.2])).toBe(0.3);
    expect(figureOf("sum", [5])).toBe(5);
    expect(figureOf("average", [0.1, 0.2])).toBe(0.15);
    expect(figureOf("average", [1, 2, 6])).toBe(3);
  });
  it("rounds a sum to 6 decimals after every value, as adding up does today", () => {
    const values = [0.0000004, 0.0000004, 0.0000004];
    expect(figureOf("sum", values)).toBe(values.slice(1).reduce(addUp, values[0]));
  });
  it("agrees with the harness's reference model on every aggregation", () => {
    const values = [0, 1, -1, 0.1, 0.2, 2.5, -7.25, 1e9];
    for (let n = 1; n <= values.length; n++) for (const k of AGGREGATIONS) expect(figureOf(k, values.slice(0, n)), `${k} of ${n}`).toBe(aggregate(k, values.slice(0, n)));
  });
});

describe("isInPeriodAggregation", () => {
  it("accepts the six and nothing else", () => {
    for (const k of IN_PERIOD_AGGREGATIONS) expect(isInPeriodAggregation(k)).toBe(true);
    for (const v of ["", "avg", "SUM", null, undefined, 3]) expect(isInPeriodAggregation(v)).toBe(false);
  });
});

describe("planFigure", () => {
  it("joins the new value to Raw Records that make the stored figure", () => {
    expect(planFigure("sum", { stored: 3, live: [1, 2], value: 4, replacesFilledIn: false })).toEqual({ after: 7, supersede: false, baseline: null });
    expect(planFigure("average", { stored: 1.5, live: [1, 2], value: 6, replacesFilledIn: false })).toEqual({ after: 3, supersede: false, baseline: null });
    expect(planFigure("last", { stored: null, live: [], value: 9, replacesFilledIn: false })).toEqual({ after: 9, supersede: false, baseline: null });
  });
  it("lets the stored figure stand in when the Raw Records are not in step with it", () => {
    expect(planFigure("sum", { stored: 10, live: [1, 2], value: 4, replacesFilledIn: false })).toEqual({ after: 14, supersede: true, baseline: 10 });
    expect(planFigure("sum", { stored: 10, live: [], value: 4, replacesFilledIn: false })).toEqual({ after: 14, supersede: false, baseline: 10 });
    expect(planFigure("max", { stored: 10, live: null, value: 4, replacesFilledIn: false })).toEqual({ after: 10, supersede: true, baseline: 10 });
  });
  it("has no baseline when nothing is stored, and supersedes only what is there", () => {
    expect(planFigure("sum", { stored: null, live: [1], value: 4, replacesFilledIn: false })).toEqual({ after: 4, supersede: true, baseline: null });
    expect(planFigure("sum", { stored: null, live: null, value: 4, replacesFilledIn: false })).toEqual({ after: 4, supersede: true, baseline: null });
  });
  it("replaces a Filled-in Value whole, whatever the aggregation", () => {
    expect(planFigure("sum", { stored: 10, live: [10], value: 4, replacesFilledIn: true })).toEqual({ after: 4, supersede: true, baseline: null });
    expect(planFigure("sum", { stored: 10, live: [], value: 4, replacesFilledIn: true })).toEqual({ after: 4, supersede: false, baseline: null });
    expect(planFigure("sum", { stored: 10, live: null, value: 4, replacesFilledIn: true })).toEqual({ after: 4, supersede: true, baseline: null });
  });
});
