// Variance table rules (spec 0126): variance by Polarity, a Target Range, a Target Series, no Target, an empty period, only finished periods, and the settings checks.
import { describe, expect, it } from "vitest";
import { isVarianceBack, isVarianceColumns, varianceRow, variancePeriod } from "./variance-table";
import type { Metric, Point } from "./types";

const base = { id: 1, slug: "s", period: "month", polarity: "higher", target_min: 10, target_max: null, kind: "number" } as unknown as Metric;
const ctx = { today: "2026-12-19", yearStart: 1 as const, back: 0 };
const at = (period: string, value: number): Point => ({ period, value }) as Point;

describe("variancePeriod", () => {
  it("is the latest finished period, or some before it", () => {
    expect(variancePeriod("month", "2026-12-19", 1, 0)).toBe("2026-11-01");
    expect(variancePeriod("month", "2026-12-19", 1, 2)).toBe("2026-09-01");
  });
});

describe("varianceRow", () => {
  it("is better above a higher-is-better Target, worse below, on at it", () => {
    expect(varianceRow(base, [at("2026-11-01", 12)], undefined, ctx)).toMatchObject({ actual: 12, gap: 2, standing: "better" });
    expect(varianceRow(base, [at("2026-11-01", 8)], undefined, ctx)).toMatchObject({ gap: -2, standing: "worse" });
    expect(varianceRow(base, [at("2026-11-01", 10)], undefined, ctx)).toMatchObject({ gap: 0, standing: "on" });
  });
  it("reads a Churn that rises as worse, one that falls as better", () => {
    const churn = { ...base, polarity: "lower", target_min: null, target_max: 2 } as Metric;
    expect(varianceRow(churn, [at("2026-11-01", 2.4)], undefined, ctx).standing).toBe("worse");
    expect(varianceRow(churn, [at("2026-11-01", 1.5)], undefined, ctx).standing).toBe("better");
  });
  it("gives the distance to the nearest bound for a range, and says it is a range", () => {
    const range = { ...base, polarity: "target", target_min: 5, target_max: 7 } as Metric;
    expect(varianceRow(range, [at("2026-11-01", 9)], undefined, ctx)).toMatchObject({ gap: 2, standing: "worse", range: true });
    expect(varianceRow(range, [at("2026-11-01", 3)], undefined, ctx)).toMatchObject({ gap: -2, standing: "worse" });
    expect(varianceRow(range, [at("2026-11-01", 6)], undefined, ctx)).toMatchObject({ gap: 0, standing: "on" });
  });
  it("judges the period by the Target Series in effect for it", () => {
    const row = varianceRow(base, [at("2026-11-01", 12)], [at("2026-11-01", 20)], ctx);
    expect(row).toMatchObject({ gap: -8, standing: "worse", target: { min: 20, max: null } });
  });
  it("has no variance without a Target, and never turns a missing value into 0", () => {
    expect(varianceRow({ ...base, target_min: null } as Metric, [at("2026-11-01", 3)], undefined, ctx)).toMatchObject({ actual: 3, target: null, gap: null, standing: "none" });
    expect(varianceRow(base, [], undefined, ctx)).toMatchObject({ actual: null, gap: null, standing: "none", change: null });
  });
  it("gives the period before, its change and whether that is good", () => {
    const row = varianceRow(base, [at("2026-10-01", 9), at("2026-11-01", 12)], undefined, ctx);
    expect(row).toMatchObject({ previous: 9, change: 3, changeGood: true });
    expect(varianceRow({ ...base, polarity: "lower", target_min: null, target_max: 5 } as Metric, [at("2026-10-01", 9), at("2026-11-01", 12)], undefined, ctx).changeGood).toBe(false);
    expect(varianceRow({ ...base, polarity: "target", target_min: 5, target_max: 7 } as Metric, [at("2026-10-01", 9), at("2026-11-01", 12)], undefined, ctx).changeGood).toBeNull();
  });
  it("never reads the period under way, and `back` reaches earlier periods", () => {
    const pts = [at("2026-09-01", 11), at("2026-11-01", 12), at("2026-12-01", 99)];
    expect(varianceRow(base, pts, undefined, ctx).actual).toBe(12);
    expect(varianceRow(base, pts, undefined, { ...ctx, back: 2 }).actual).toBe(11);
    expect(varianceRow(base, [at("2026-12-01", 99)], undefined, ctx).actual).toBeNull();
  });
});

describe("settings checks", () => {
  it("accepts a small whole number and known columns once each, nothing else", () => {
    expect(isVarianceBack(0)).toBe(true);
    expect(isVarianceBack(11)).toBe(true);
    for (const bad of [-1, 12, 1.5, "1", null]) expect(isVarianceBack(bad)).toBe(false);
    expect(isVarianceColumns(["target", "variance"])).toBe(true);
    expect(isVarianceColumns([])).toBe(true);
    for (const bad of [["target", "target"], ["other"], "target", [1]]) expect(isVarianceColumns(bad)).toBe(false);
  });
});
