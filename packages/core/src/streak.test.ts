// Streak rules (spec 0126): verdicts, runs, empty periods, a Target that changed on the way, a leap day, and only finished periods.
import { describe, expect, it } from "vitest";
import { streakOf, verdictOf } from "./streak";
import type { Metric, Point } from "./types";

const base = { id: 1, slug: "s", period: "month", polarity: "higher", target_min: 10, target_max: null, attainment_method: null, kind: "number" } as unknown as Metric;
const ctx = { today: "2026-12-19", yearStart: 1 as const, method: "ratio" as const };
const at = (period: string, value: number): Point => ({ period, value }) as Point;
const months = ["2026-01-01", "2026-02-01", "2026-03-01", "2026-04-01", "2026-05-01", "2026-06-01", "2026-07-01", "2026-08-01", "2026-09-01", "2026-10-01", "2026-11-01"];

describe("verdictOf", () => {
  it("is met on target, close when it still reads 100 %, missed otherwise", () => {
    expect(verdictOf(base, 12, "2026-11-01", undefined, "ratio")).toBe("met");
    expect(verdictOf(base, 9.97, "2026-11-01", undefined, "ratio")).toBe("close"); // 99.7 % reads 100 %
    expect(verdictOf(base, 9.9, "2026-11-01", undefined, "ratio")).toBe("missed"); // 99 %
  });
  it("follows Polarity: lower is better, and a range", () => {
    const lower = { ...base, polarity: "lower", target_min: null, target_max: 5 } as Metric;
    expect(verdictOf(lower, 4, "2026-11-01", undefined, "ratio")).toBe("met");
    expect(verdictOf(lower, 6, "2026-11-01", undefined, "ratio")).toBe("missed");
    const range = { ...base, polarity: "target", target_min: 5, target_max: 7 } as Metric;
    expect(verdictOf(range, 8, "2026-11-01", undefined, "ratio")).toBe("missed");
    expect(verdictOf(range, 6, "2026-11-01", undefined, "ratio")).toBe("met");
  });
  it("has no verdict without a Target", () => {
    expect(verdictOf({ ...base, target_min: null } as Metric, 3, "2026-11-01", undefined, "ratio")).toBe("none");
  });
});

describe("streakOf", () => {
  it("counts the current run and the longest run with the year it ended", () => {
    const vals = [12, 12, 12, 5, 12, 12, 12, 12, 12, 12, 12];
    const f = streakOf(base, months.map((p, i) => at(p, vals[i]!)), undefined, ctx);
    expect(f.marks).toHaveLength(12);
    expect(f.current).toEqual({ length: 7, from: "2026-05-01", to: "2026-11-01" });
    expect(f.longest?.length).toBe(7);
    expect(f.longest?.to.slice(0, 4)).toBe("2026");
  });
  it("is not in a run when the latest verdict was a miss or close", () => {
    expect(streakOf(base, [at("2026-10-01", 12), at("2026-11-01", 5)], undefined, ctx).current).toBeNull();
    expect(streakOf(base, [at("2026-10-01", 12), at("2026-11-01", 9.97)], undefined, ctx).current).toBeNull();
  });
  it("a period with no value neither ends a run nor counts as a miss, and is an empty ring with its reason", () => {
    const f = streakOf(base, [at("2026-09-01", 12), at("2026-11-01", 12)], undefined, ctx); // October missing
    expect(f.current?.length).toBe(2);
    const oct = f.marks.find((m) => m.period === "2026-10-01")!;
    expect(oct).toEqual({ period: "2026-10-01", verdict: "none", why: "no value" });
    expect(f.empty).toBe(10);
  });
  it("leaves out the period under way and says a value without a Target is no target, not a miss", () => {
    const f = streakOf(base, [at("2026-11-01", 12), at("2026-12-01", 1)], undefined, ctx);
    expect(f.current?.length).toBe(1);
    const t = streakOf({ ...base, target_min: null } as Metric, [at("2026-11-01", 12)], [{ period: "2026-10-01", value: 10 } as Point], ctx);
    expect(t.marks.at(-1)).toEqual({ period: "2026-11-01", verdict: "none", why: "no target" });
    expect(t.current).toBeNull();
  });
  it("judges each period by the Target in effect for it when the Target changed during the run", () => {
    const series = [{ period: "2026-09-01", value: 10 }, { period: "2026-10-01", value: 20 }, { period: "2026-11-01", value: 20 }] as Point[];
    const f = streakOf(base, [at("2026-09-01", 12), at("2026-10-01", 12), at("2026-11-01", 12)], series, ctx);
    expect(f.marks.slice(-3).map((m) => m.verdict)).toEqual(["met", "missed", "missed"]);
    expect(f.longest?.length).toBe(1);
  });
  it("walks a daily Metric over a leap day without losing or doubling a day", () => {
    const day = { ...base, period: "day", target_min: 1 } as Metric;
    const f = streakOf(day, [at("2028-02-27", 2), at("2028-02-28", 2), at("2028-02-29", 2), at("2028-03-01", 2)], undefined, { ...ctx, today: "2028-03-02" });
    expect(f.marks.slice(-4).map((m) => m.period)).toEqual(["2028-02-27", "2028-02-28", "2028-02-29", "2028-03-01"]);
    expect(f.current?.length).toBe(4);
  });
});
