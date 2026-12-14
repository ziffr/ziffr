// A Derived Metric over a longer period than its inputs (spec 0108; GLOSSARY: Derived Metric, Aggregation): each input is
// combined into the period by its own Aggregation, the span counts once half of its input periods have values, a period
// still running has no value, and a week belongs to the month holding most of its days.
import { describe, expect, it } from "vitest";
import { checkFormula, inputsProblem } from "./formula";
import { isLonger, ownedStarts, owningStart } from "./periods";
import { buildSeries } from "./series";
import { metric } from "./test/fixtures";
import type { Aggregation, Metric, Observation } from "./types";

const day = (n: number, base = "2026-03-02") => {
  const d = new Date(`${base}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
/** Daily observations of an input from `base`, one per value (null leaves a gap). */
const daily = (m: Metric, values: (number | null)[], base = "2026-03-02"): Observation[] =>
  values.flatMap((value, i) => (value === null ? [] : [{ metric_id: m.id, period_start: day(i, base), value } as Observation]));
const input = (slug: string, id: number, aggregation: Aggregation, period: Metric["period"] = "day") => metric({ id, slug, name: slug.toUpperCase(), period, aggregation });
const TODAY = "2026-12-10";

describe("a Derived Metric over a longer period", () => {
  const a = input("mood", 1, "average");
  const weekly = metric({ id: 9, slug: "mood-week", period: "week", formula: "{mood}", aggregation: "average" });

  it("combines a week of days by the input's Aggregation, a week with every day, once it is over", () => {
    const obs = daily(a, [1, 2, 3, 4, 5, 6, 7]);
    expect(buildSeries([a, weekly], obs, undefined, undefined, 1, TODAY)["mood-week"]).toEqual([{ period: "2026-03-02", value: 4 }]);
    for (const [agg, want] of [["sum", 28], ["last", 7], ["average", 4]] as const) {
      const x = input("mood", 1, agg);
      expect(buildSeries([x, weekly], obs, undefined, undefined, 1, TODAY)["mood-week"], agg).toEqual([{ period: "2026-03-02", value: want }]);
    }
  });
  it("is a margin of sums when its inputs add up, never a sum of margins", () => {
    // Each input by its own Aggregation: the revenue added up, the cost averaged; and an unrelated Metric of another period first.
    const [rev, cost] = [input("rev", 1, "sum"), input("cost", 2, "average")];
    const other = input("other", 7, "sum", "month");
    const m = metric({ id: 3, slug: "net", period: "week", formula: "{rev} - {cost}" });
    const obs = [...daily(rev, [10, 10, 10, 10, 10, 10, 10]), ...daily(cost, [5, 5, 5, 5, 5, 6, 4])];
    expect(buildSeries([other, rev, cost, m], obs, undefined, undefined, 1, TODAY).net).toEqual([{ period: "2026-03-02", value: 65 }]);
  });
  it("takes the last value of a week as the latest day, whatever order the values come in", () => {
    const x = input("mood", 1, "last");
    const obs = daily(x, [1, 2, 3, 4, 5, 6, 7]).reverse();
    expect(buildSeries([x, weekly], obs, undefined, undefined, 1, TODAY)["mood-week"]).toEqual([{ period: "2026-03-02", value: 7 }]);
  });
  it("counts a week once at least half of its days have values, as Display Periods do", () => {
    const three = daily(a, [1, 2, 3, null, null, null, null]);
    const four = daily(a, [1, 2, 3, 4, null, null, null]);
    expect(buildSeries([a, weekly], three, undefined, undefined, 1, TODAY)["mood-week"]).toEqual([]);
    expect(buildSeries([a, weekly], four, undefined, undefined, 1, TODAY)["mood-week"]).toEqual([{ period: "2026-03-02", value: 2.5 }]);
  });
  it("gives a period still running no value until it is over", () => {
    const obs = daily(a, [1, 2, 3, 4, 5, 6, 7]);
    expect(buildSeries([a, weekly], obs, undefined, undefined, 1, "2026-03-08")["mood-week"]).toEqual([]);
    expect(buildSeries([a, weekly], obs, undefined, undefined, 1, "2026-03-09")["mood-week"]).toHaveLength(1);
  });
  it("has no value for a period without a value of every input", () => {
    const [rev, cost] = [input("rev", 1, "sum"), input("cost", 2, "sum")];
    const m = metric({ id: 3, slug: "net", period: "week", formula: "{rev} - {cost}" });
    const obs = [...daily(rev, [1, 1, 1, 1, 1, 1, 1]), ...daily(cost, [1, 1, 1, null, null, null, null])];
    expect(buildSeries([rev, cost, m], obs, undefined, undefined, 1, TODAY).net).toEqual([]);
  });
  it("keeps a week of one month's end in the month holding most of its days", () => {
    const w = input("w", 1, "sum", "week");
    const month = metric({ id: 2, slug: "m", period: "month", formula: "{w}" });
    // Weeks from 2025-12-29 (3 days in December, 4 in January) to 2026-01-26 (6 days in January) are five of January.
    const starts = ["2025-12-22", "2025-12-29", "2026-01-05", "2026-01-12", "2026-01-19", "2026-01-26", "2026-02-02", "2026-02-09", "2026-02-16", "2026-02-23", "2026-03-02"];
    const obs = starts.map((period_start, i) => ({ metric_id: 1, period_start, value: 10 ** i }) as Observation);
    const got = buildSeries([w, month], obs, undefined, undefined, 1, TODAY).m;
    // January holds 12-29 .. 01-26 (values 10 .. 10^5); February 02-02 .. 02-23 (10^6 .. 10^9) is four weeks of four, so it counts.
    expect(got).toEqual([{ period: "2026-01-01", value: 10 + 100 + 1000 + 10000 + 100000 }, { period: "2026-02-01", value: 1e6 + 1e7 + 1e8 + 1e9 }]);
  });
  it("starts a quarter from the Fiscal Year start", () => {
    const m1 = input("s", 1, "sum", "month");
    const q = metric({ id: 2, slug: "q", period: "quarter", formula: "{s}" });
    const obs = ["2026-04-01", "2026-05-01", "2026-06-01", "2026-07-01"].map((period_start, i) => ({ metric_id: 1, period_start, value: i + 1 }) as Observation);
    expect(buildSeries([m1, q], obs, undefined, undefined, 4, TODAY).q).toEqual([{ period: "2026-04-01", value: 6 }]);
    expect(buildSeries([m1, q], obs, undefined, undefined, 1, TODAY).q).toEqual([{ period: "2026-04-01", value: 6 }]);
    expect(buildSeries([m1, q], obs.slice(1), undefined, undefined, 5, TODAY).q).toEqual([{ period: "2026-05-01", value: 9 }]);
  });
  it("is worked out the same for the period of its inputs, as before", () => {
    const same = metric({ id: 9, slug: "d", period: "day", formula: "{mood} * 2" });
    expect(buildSeries([a, same], daily(a, [1, 2]), undefined, undefined, 1, TODAY).d).toEqual([{ period: "2026-03-02", value: 2 }, { period: "2026-03-03", value: 4 }]);
  });
});

describe("the refusals of a Derived Metric over a longer period", () => {
  const days = [input("a", 1, "sum"), input("b", 2, "average")];
  const none = [input("a", 1, "none"), input("b", 2, "sum")];
  it("takes a longer period, and says plainly why a shorter one is refused", () => {
    expect(inputsProblem({ formula: "{a} / {b}", period: "week" }, days)).toBeNull();
    expect(checkFormula("{a} / {b}", days, { slug: "x", period: "year" })).toBeNull();
    const weeks = days.map((x) => ({ ...x, period: "week" as const }));
    expect(inputsProblem({ formula: "{a} / {b}", period: "day" }, weeks)).toBe("Its inputs are counted by week, it by day. A Metric cannot be split into shorter periods: give it the period of its inputs or a longer one.");
    expect(checkFormula("{a} / {b}", weeks, { slug: "x", period: "day" })).toMatch(/cannot be split into shorter periods/);
  });
  it("refuses prev and change, and Aggregation none, when the period is longer", () => {
    expect(inputsProblem({ formula: "change({a})", period: "week" }, days)).toBe("Its inputs are counted by day, it by week: it cannot reach back to the previous period (prev or change) as well. Give it the period of its inputs, or take prev and change out.");
    expect(checkFormula("prev({a}) + {b}", days, { slug: "x", period: "week" })).toMatch(/prev or change/);
    expect(checkFormula("change({a})", days, { slug: "x", period: "day" })).toBeNull();
    expect(inputsProblem({ formula: "{a} / {b}", period: "week" }, none)).toBe("A is set to Aggregation none, so it cannot be combined into a week: set it to sum, average or last value.");
    expect(checkFormula("{a} / {b}", none, { slug: "x", period: "week" })).toMatch(/A is set to Aggregation none, so it cannot be combined into a week/);
    expect(inputsProblem({ formula: "{a} / {b}", period: "day" }, none)).toBeNull();
    const both = [input("a", 1, "none"), input("b", 2, "none")];
    expect(inputsProblem({ formula: "{a} / {b}", period: "month" }, both)).toBe("A and B are set to Aggregation none, so it cannot be combined into a month: set them to sum, average or last value.");
  });
  it("still refuses inputs of different periods and a Derived Metric among them", () => {
    const mixed = [input("a", 1, "sum"), input("b", 2, "sum", "week")];
    expect(inputsProblem({ formula: "{a} / {b}", period: "month" }, mixed)).toMatch(/different periods/);
    expect(inputsProblem({ formula: "{p}", period: "week" }, [{ ...input("p", 3, "sum"), formula: "{a}" }])).toMatch(/P is a Derived Metric itself/);
  });
  it("gives no series for a Derived Metric that reaches back over a longer period", () => {
    const a = input("a", 1, "sum");
    const m = metric({ id: 2, slug: "m", period: "week", formula: "change({a})" });
    expect(buildSeries([a, m], daily(a, [1, 2, 3, 4, 5, 6, 7]), undefined, undefined, 1, TODAY).m).toEqual([]);
  });
});

describe("which longer span a period counts in", () => {
  it("puts a week in the month holding most of its days, the longer span being the other where it splits 3 to 4", () => {
    expect(owningStart("2025-12-29", "week", "month", 1)).toBe("2026-01-01");
    expect(owningStart("2026-03-30", "week", "month", 1)).toBe("2026-04-01");
    expect(owningStart("2026-07-27", "week", "month", 1)).toBe("2026-07-01");
    expect(owningStart("2026-03-02", "week", "month", 1)).toBe("2026-03-01");
    expect(owningStart("2026-03-10", "day", "week", 1)).toBe("2026-03-09");
    expect(owningStart("2026-05-01", "month", "quarter", 4)).toBe("2026-04-01");
  });
  it("lists the periods of a span, and knows which span is longer", () => {
    expect(ownedStarts("2026-03-01", "week", "month", 1)).toEqual(["2026-03-02", "2026-03-09", "2026-03-16", "2026-03-23"]);
    expect(ownedStarts("2026-03-01", "day", "month", 1)).toHaveLength(31);
    expect(isLonger("week", "day")).toBe(true);
    expect(isLonger("week", "week")).toBe(false);
    expect(isLonger("day", "year")).toBe(false);
  });
});
