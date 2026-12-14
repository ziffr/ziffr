// The places that read a Derived Metric over a longer period than its inputs (spec 0108 ticket 2; GLOSSARY: Derived Metric,
// Display Period, Target Series): Display Periods place a week by most of its days, a week Derived Metric shown by a month
// is a margin of its days' sums, target() over a longer period is what a Display Period gives, and a window never cuts a period.
import { describe, expect, it } from "vitest";
import { seriesBy, resolverFrom } from "./display-periods";
import { offeredPeriodProblem } from "./derived-offered";
import { periodStart, ownedStarts } from "./periods";
import { buildSeries, widenedWindow } from "./series";
import { retentionPlan } from "./retention-rules";
import { metric } from "./test/fixtures";
import type { Metric, Observation, Point } from "./types";

const TODAY = "2026-12-10";
const day = (n: number, base: string) => {
  const d = new Date(`${base}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const daily = (m: Metric, base: string, n: number, value: number): Observation[] => Array.from({ length: n }, (_, i) => ({ metric_id: m.id, period_start: day(i, base), value }) as Observation);

describe("a week Derived Metric shown by a month", () => {
  const rev = metric({ id: 1, slug: "rev", period: "day", aggregation: "sum" });
  const net = metric({ id: 2, slug: "net", period: "week", formula: "{rev} * 2", aggregation: "none" });
  // 2026-03-02 (Monday) to 2026-04-05: five whole weeks, the last two days of March in the week of 30 March (Thursday 2 April: April's).
  const built = buildSeries([rev, net], daily(rev, "2026-03-02", 35, 1), undefined, undefined, 1, TODAY);
  const resolve = resolverFrom([rev, net], { rev: built.rev, net: built.net });

  it("holds the weeks whose Thursday is in the month, from the days of those weeks, whole weeks even where they cross the month", () => {
    const r = seriesBy(net, resolve, "month", { yearStart: 1, today: TODAY });
    if (!r.ok) throw new Error("not shown");
    // March: the weeks of 2, 9, 16, 23 March (Thursdays 5 to 26): 28 days of 1, doubled. The week of 30 March is April's.
    expect(r.points.map((p) => [p.period, p.value, p.held, p.length])).toEqual([["2026-03-01", 56, 4, 4]]);
  });
  it("does not count a week that is April's by Thursday in March", () => {
    const r = seriesBy(net, resolve, "month", { yearStart: 1, today: TODAY });
    expect(r.ok && r.points.map((p) => p.period)).not.toContain("2026-04-01");
  });
});

describe("a held week", () => {
  // The loader leaves a held observation out (withHeld off), so the input has no point for that week.
  const rev = metric({ id: 1, slug: "rev", period: "week", aggregation: "sum" });
  const net = metric({ id: 2, slug: "net", period: "week", formula: "{rev} * 2", aggregation: "none" });
  it("stays out of a weekly Derived Metric and of the month shown from it", () => {
    // Weeks of 2, 9, 16, 23 March (all March's by Thursday); the week of 16 March is held and so not read.
    const obs = ["2026-03-02", "2026-03-09", "2026-03-23"].map((p) => ({ metric_id: 1, period_start: p, value: 10 }) as Observation);
    const built = buildSeries([rev, net], obs, undefined, undefined, 1, TODAY);
    expect(built.net.map((p) => p.period)).toEqual(["2026-03-02", "2026-03-09", "2026-03-23"]);
    const r = seriesBy(net, resolverFrom([rev, net], { rev: built.rev, net: built.net }), "month", { yearStart: 1, today: TODAY });
    if (!r.ok) throw new Error("not shown");
    // Three of four weeks have a value: 60, from the weeks read, not 80 and not a value for the held one.
    expect(r.points.map((p) => [p.period, p.value, p.held, p.length])).toEqual([["2026-03-01", 60, 3, 4]]);
  });
});

describe("target() over a longer period", () => {
  const rev = metric({ id: 1, slug: "rev", period: "day", aggregation: "sum" });
  const hit = metric({ id: 2, slug: "hit", period: "week", formula: "{rev} / target({rev})", aggregation: "none" });
  const week = (v: number): Point[] => Array.from({ length: 7 }, (_, i) => ({ period: day(i, "2026-03-02"), value: v }));
  it("is the input's Target Series added up over the days of the period, where each has one", () => {
    const obs = daily(rev, "2026-03-02", 7, 2);
    const targets = { [rev.id]: week(4) as Point[] };
    expect(buildSeries([rev, hit], obs, targets, undefined, 1, TODAY).hit).toEqual([{ period: "2026-03-02", value: 14 / 28 }]);
  });
  it("is nothing for a sum where a day of the period has no target", () => {
    const obs = daily(rev, "2026-03-02", 7, 2);
    const targets = { [rev.id]: week(4).slice(1) };
    expect(buildSeries([rev, hit], obs, targets, undefined, 1, TODAY).hit).toEqual([]);
  });
});

describe("the window of a read", () => {
  const rev = metric({ id: 1, slug: "rev", period: "day", aggregation: "sum" });
  const net = metric({ id: 2, slug: "net", period: "week", formula: "{rev}", aggregation: "none" });
  it("is not widened when no Derived Metric is over a longer period than its inputs", () => {
    const same = metric({ id: 3, slug: "same", period: "day", formula: "{rev}", aggregation: "none" });
    expect(widenedWindow([rev, same], { from: "2026-03-04", to: "2026-03-10" }, 1)).toEqual({ from: "2026-03-04", to: "2026-03-10" });
  });
  it("runs to whole periods, a week more each side for a week starting before its month, so an edge period keeps all its days", () => {
    const w = widenedWindow([rev, net], { from: "2026-03-04", to: "2026-03-10" }, 1);
    expect(w.from! <= "2026-03-02").toBe(true);
    expect(w.to! >= "2026-03-15").toBe(true);
  });
  it("leaves an open window open", () => {
    expect(widenedWindow([rev, net], {}, 1)).toEqual({});
  });
});

describe("offered numbers", () => {
  it("are refused for a Derived Metric of a longer period than theirs, and accepted for the same", () => {
    expect(offeredPeriodProblem("week", [{ period: "day" }])).toMatch(/same period/);
    expect(offeredPeriodProblem("week", [{ period: "week" }])).toBeNull();
  });
});

describe("a week Metric condensed into months", () => {
  it("is condensed only where the weeks starting in the month are the weeks counted in it", () => {
    const m = metric({ id: 1, period: "week", aggregation: "sum" });
    const keep = { then: "condense", keep_months: 13, into: "month" } as never;
    const aug = ["2025-08-04", "2025-08-11", "2025-08-18", "2025-08-25"].map((period) => ({ period }));
    expect(retentionPlan(keep, m, aug, "2026-12-10", 1).condense).toHaveLength(1);
    const sep = ["2025-09-01", "2025-09-08", "2025-09-15", "2025-09-22", "2025-09-29"].map((period) => ({ period }));
    expect(retentionPlan(keep, m, sep, "2026-12-10", 1).uneven).toHaveLength(5);
  });
  it("lists the weeks a month counts by Thursday", () => {
    expect(ownedStarts("2025-09-01", "week", "month", 1)).toEqual(["2025-09-01", "2025-09-08", "2025-09-15", "2025-09-22"]);
    expect(periodStart("2025-09-29", "month", 1)).toBe("2025-09-01");
  });
});

describe("one week asked for by its Monday (Comparisons, the formula tree)", () => {
  const wk = metric({ id: 1, slug: "orders", period: "week", aggregation: "sum" });
  const weeks = (from: string, values: number[]): Point[] => values.map((value, i) => ({ period: day(i * 7, from), value }));
  const resolve = resolverFrom([wk], { orders: weeks("2025-11-24", [10, 20, 30, 40]) });
  it("finds a plain weekly value, as valueOver for the formula tree", async () => {
    const { valueOver } = await import("./display-periods");
    expect(valueOver("orders", "2025-12-01", "2025-12-01", resolve, 1)).toBe(20);
  });
  it("compares a week with the one before and, 52 weeks back, the year before", async () => {
    const { compare } = await import("./compare");
    const long = resolverFrom([wk], { orders: weeks("2025-01-06", Array.from({ length: 60 }, (_, i) => i + 1)) });
    const [prev, yoy] = compare(wk, long, { yearStart: 1, keys: ["prev", "yoy"] });
    expect(prev).toMatchObject({ available: true, current: 60, previous: 59 });
    expect(yoy).toMatchObject({ available: true, current: 60, previous: 8 });
  });
  it("compares the month to date by the month most of the week's days are in", async () => {
    const { compare } = await import("./compare");
    // The week of 30 March 2026 counts in April: April so far (to the week of 6 April) is 5 + 6, against March up to the same point, its first week.
    const r = resolverFrom([wk], { orders: weeks("2026-03-02", [1, 2, 3, 4, 5, 6]) });
    const [mom] = compare(wk, r, { yearStart: 1, keys: ["mom"] });
    expect(mom).toMatchObject({ available: true, current: 11, previous: 1 });
  });
});

describe("a week Derived Metric over days, running week", () => {
  const rev = metric({ id: 1, slug: "rev", period: "day", aggregation: "sum" });
  const net = metric({ id: 2, slug: "net", period: "week", formula: "{rev}", aggregation: "none" });
  it("does not count the week still running toward its month, with or without a finished week", () => {
    // Today is Thursday 5 March 2026: days of the week of 2 March are 4 of 7, but the week is not over.
    const built = buildSeries([rev, net], daily(rev, "2026-03-02", 4, 1), undefined, undefined, 1, "2026-03-05");
    const r = resolverFrom([rev, net], { rev: built.rev, net: built.net });
    const shown = seriesBy(net, r, "month", { yearStart: 1, today: "2026-03-05" });
    expect(shown.ok && shown.points).toEqual([]);
    const aligned = seriesBy(net, r, "month", { yearStart: 1, today: "2026-03-05", alignTo: "2026-03-02" });
    expect(aligned.ok && aligned.points).toEqual([]);
  });
});

describe("target() over a longer period, an input without a Target Series", () => {
  const rev = metric({ id: 1, slug: "rev", period: "day", aggregation: "sum" });
  const hit = metric({ id: 2, slug: "hit", period: "week", formula: "{rev} / target({rev})", aggregation: "none" });
  it("gives no value where the input has no Targets (the reader still runs)", () => {
    const built = buildSeries([rev, hit], daily(rev, "2026-03-02", 14, 1), { 9: [] }, undefined, 1, TODAY);
    expect(built.hit).toEqual([]);
  });
});

describe("widenedWindow", () => {
  const day1 = metric({ id: 1, slug: "d", period: "day", aggregation: "sum" });
  const week1 = metric({ id: 2, slug: "w", period: "week", aggregation: "sum" });
  const overWeek = metric({ id: 3, slug: "ow", period: "week", formula: "{d}", aggregation: "none" });
  const overMonth = metric({ id: 4, slug: "om", period: "month", formula: "{w}", aggregation: "none" });
  const all = [day1, week1, overWeek, overMonth];
  it("leaves the window as it is without a Derived Metric over a longer period, or without a window", () => {
    expect(widenedWindow([day1, week1], { from: "2026-03-10", to: "2026-03-20" }, 1)).toEqual({ from: "2026-03-10", to: "2026-03-20" });
    expect(widenedWindow(all, {}, 1)).toEqual({});
    expect(widenedWindow(all, { from: null, to: null }, 1)).toEqual({ from: null, to: null });
  });
  it("widens each end to the longest period asked for, a week more, and leaves an end that is not given", () => {
    expect(widenedWindow(all, { from: "2026-03-10", to: "2026-03-20" }, 1)).toEqual({ from: "2026-02-22", to: "2026-04-07" });
    expect(widenedWindow(all, { from: "2026-03-10" }, 1)).toEqual({ from: "2026-02-22" });
    expect(widenedWindow(all, { to: "2026-03-20" }, 1)).toEqual({ to: "2026-04-07" });
    // The longest wins whichever order the Metrics come in.
    expect(widenedWindow([overMonth, week1, overWeek, day1], { from: "2026-03-10" }, 1)).toEqual({ from: "2026-02-22" });
    expect(widenedWindow([overWeek, day1, overMonth, week1], { from: "2026-03-10" }, 1)).toEqual({ from: "2026-02-22" });
    expect(widenedWindow([day1, overWeek], { from: "2026-03-10", to: "2026-03-20" }, 1)).toEqual({ from: "2026-03-02", to: "2026-03-29" });
  });
});

describe("full-period Comparisons count a week by most of its days", () => {
  const wk = metric({ id: 1, slug: "orders", period: "week", aggregation: "sum" });
  it("compares March with February once the next week is April's, though the latest week starts in March", async () => {
    const { compare } = await import("./compare");
    // Weeks of 5 Jan to 23 March 2026: January holds the weeks of 5, 12, 19, 26 Jan (4), February 2, 9, 16, 23 Feb (4), March 2, 9, 16, 23 March (4).
    const values = Array.from({ length: 12 }, (_, i) => ({ period: day(i * 7, "2026-01-05"), value: i + 1 }));
    const r = resolverFrom([wk], { orders: values });
    const [mom] = compare(wk, r, { yearStart: 1, keys: ["mom"], full: true });
    // The week of 30 March is April's, so March is over: 9+10+11+12 against 5+6+7+8.
    expect(mom).toMatchObject({ available: true, current: 42, previous: 26 });
  });
  it("keeps the span open while the next week still counts in it", async () => {
    const { compare } = await import("./compare");
    const values = Array.from({ length: 11 }, (_, i) => ({ period: day(i * 7, "2026-01-05"), value: i + 1 }));
    const [mom] = compare(wk, resolverFrom([wk], { orders: values }), { yearStart: 1, keys: ["mom"], full: true });
    // Latest week 16 March: the week of 23 March is March's, so February against January.
    expect(mom).toMatchObject({ available: true, current: 26, previous: 10 });
  });
});

describe("months that start on a Thursday", () => {
  const rev = metric({ id: 1, slug: "rev", period: "day", aggregation: "sum" });
  const net = metric({ id: 2, slug: "net", period: "week", formula: "{rev}", aggregation: "none" });
  const wk = metric({ id: 3, slug: "orders", period: "week", aggregation: "sum" });
  it("names the first week of such a month the one whose Thursday is the 1st", async () => {
    const { compare } = await import("./compare");
    // October 2026 starts on a Thursday: the week of 28 September counts in it.
    const values = Array.from({ length: 8 }, (_, i) => ({ period: day(i * 7, "2026-09-21"), value: i + 1 }));
    const [mom] = compare(wk, resolverFrom([wk], { orders: values }), { yearStart: 1, keys: ["mom"] });
    // Latest week 9 November: November so far is the weeks of 2 and 9 Nov (7 + 8); October to the same point is the weeks of 28 Sep (Thursday 1 Oct) and 5 Oct (2 + 3).
    expect(mom).toMatchObject({ available: true, current: 15, previous: 5, currentSpan: "Week of 2 Nov 2026 to Week of 9 Nov 2026", previousSpan: "Week of 28 Sep 2026 to Week of 5 Oct 2026" });
  });
  it("counts the first week of a month starting on a Thursday once that week is over, not before", () => {
    const shown = (n: number, today: string) => {
      const built = buildSeries([rev, net], daily(rev, "2026-09-28", n, 1), undefined, undefined, 1, today);
      const r = seriesBy(net, resolverFrom([rev, net], { rev: built.rev, net: built.net }), "month", { yearStart: 1, today });
      return r.ok ? r.points.map((p) => [p.period, p.value]) : r.reason;
    };
    // The week of 28 September is over on Monday 5 October: October counts it (its Thursday is the 1st).
    expect(shown(7, "2026-10-05")).toEqual([["2026-10-01", 7]]);
    // Still running on Thursday 1 October: October has no value yet.
    expect(shown(4, "2026-10-01")).toEqual([]);
  });
});
