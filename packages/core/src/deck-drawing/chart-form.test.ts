// The automatic form of a slide's chart (GLOSSARY: Slide, Metric, Aggregation).
import { describe, expect, it } from "vitest";
import { chartFormFor, LONG_HISTORY } from "./chart-form";

const metric = (aggregation: "sum" | "average" | "last" | "none", unit = "", kind?: "number" | "rating") => ({ aggregation, unit, kind });

describe("chartFormFor", () => {
  it("draws amounts per period as columns", () => {
    expect(chartFormFor(metric("sum", "€"), 8)).toBe("columns");
    expect(chartFormFor(metric("sum"), LONG_HISTORY)).toBe("columns");
  });
  it("draws levels, rates and percentages as a line", () => {
    for (const aggregation of ["average", "last", "none"] as const) expect(chartFormFor(metric(aggregation), 8)).toBe("line");
    expect(chartFormFor(metric("sum", "%"), 8)).toBe("line");
    expect(chartFormFor(metric("sum", "", "rating"), 8)).toBe("line");
  });
  it("draws a long history as a line", () => {
    expect(chartFormFor(metric("sum", "€"), LONG_HISTORY + 1)).toBe("line");
  });
  it("takes what was asked for, and nothing else", () => {
    expect(chartFormFor(metric("average", "%"), 40, "columns")).toBe("columns");
    expect(chartFormFor(metric("sum"), 8, "line")).toBe("line");
    expect(chartFormFor(metric("sum"), 8, "pie")).toBe("columns");
  });
});
