import { describe, expect, it } from "vitest";
import { chartRange } from "./chart-range";

const months = (n: number) => Array.from({ length: n }, (_, i) => ({ period: `${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}-01`, value: i }));

describe("chartRange", () => {
  it("opens a monthly Metric on its last 12 months", () => {
    const r = chartRange(months(20), "month", false);
    expect(r.points).toHaveLength(12);
    expect(r.points.at(-1)?.value).toBe(19);
    expect(r).toMatchObject({ title: "Last 12 months", recent: "12 months" });
  });

  it("shows every value once asked for all", () => {
    expect(chartRange(months(20), "month", true)).toMatchObject({ title: "All values", recent: "12 months", points: { length: 20 } });
  });

  it("offers no switch where there is nothing older", () => {
    expect(chartRange(months(12), "month", false)).toMatchObject({ title: "All values", recent: null });
    expect(chartRange([], "month", false)).toMatchObject({ points: [], recent: null });
  });

  it("counts months, not values, so a gap does not reach further back", () => {
    expect(chartRange(months(20).filter((_, i) => i !== 15), "month", false).points).toHaveLength(11);
  });

  it("shows a quarterly Metric whole", () => {
    expect(chartRange(months(20), "quarter", false).recent).toBeNull();
  });
});
