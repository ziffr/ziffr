// A forecast stays inside the Metric's Allowed range (GLOSSARY: Allowed range, Takeaway; spec 0107, ticket #2582): the expected value and the
// range it is likely between are cut at the range, the note says so in plain words and agrees with the printed range, the chart draws the same
// cut band, and a Metric with no range gets exactly what it got before. Seeded, no database.
import { describe, expect, it } from "vitest";
import { cutAtRange } from "../allowed-range";
import { insideRange, usualRange, usualRangeTakeaway } from "../methods/quantiles";
import { metric, months } from "../test/fixtures";
import { forecastTakeaway } from "./forecast";

const ctx = { style: "1,234.5" as const };
const base = { slug: "x", name: "Share", unit: "", unit_position: "after" as const, format: "number" as const, decimals: 0, aggregation: "average" as const, polarity: "higher" as const, target_min: null, target_max: null };
const plain = metric(base);
const ranged = (min: number | null, max: number | null, over: Parameters<typeof metric>[0] = {}) => metric({ ...base, ...over, allowed_min: min, allowed_max: max });
const notes = (t: ReturnType<typeof forecastTakeaway>) => t.notes.join(" ");
/** 60, 61 ... 83 with a wobble of +-2: a trend of 1 a period and a range that is not a point. */
const noisy = months("2022-01", Array.from({ length: 24 }, (_, i) => 60 + i + (i % 2 === 0 ? 2 : -2)));
/** An exact line, 10 to 60 in tens: the forecast three months ahead is exactly 90 and its spread is 0. */
const line = months("2022-01", [10, 20, 30, 40, 50, 60]);

describe("cutAtRange", () => {
  it("holds a number to the ends, leaves one inside alone, and cuts nothing with no end", () => {
    const r = { min: 0, max: 10 };
    expect([cutAtRange(r, -1), cutAtRange(r, 0), cutAtRange(r, 4), cutAtRange(r, 10), cutAtRange(r, 11)]).toEqual([0, 0, 4, 10, 10]);
    expect([cutAtRange({ min: null, max: 10 }, -99), cutAtRange({ min: 0, max: null }, 99), cutAtRange({ min: null, max: null }, 5)]).toEqual([-99, 99, 5]);
    expect(cutAtRange(r, Number.NaN)).toBeNaN();
  });
});

describe("a forecast and the allowed range", () => {
  it("cuts the expected value and the range of an exact line at the highest allowed (hand-worked: 90 ahead, allowed up to 80)", () => {
    const t = forecastTakeaway(ranged(0, 80), line, ctx);
    expect(t.kind).toBe("answer");
    expect(t.range).toMatchObject({ lo: 80, hi: 80, text: "80 – 80" });
    expect(t.figures[0].value).toBe(80);
    expect(notes(t)).toContain("The range is cut at the highest allowed, 80.");
    expect(notes(t)).not.toContain("lowest allowed");
  });
  it("leaves a forecast that is already inside alone, with no note", () => {
    const inside = forecastTakeaway(ranged(0, 100), line, ctx);
    const none = forecastTakeaway(plain, line, ctx);
    expect(inside.range).toMatchObject({ lo: 90, hi: 90, text: "90 – 90" });
    expect(inside.notes).toEqual(none.notes);
    expect(inside).toEqual(none);
  });
  it("cuts the low end at the lowest allowed (hand-worked: a line falling to 10, allowed from 40)", () => {
    const t = forecastTakeaway(ranged(40, null), months("2022-01", [100, 90, 80, 70, 60, 50]), ctx);
    // Exact line: three months ahead is 20, below 40.
    expect(t.range).toMatchObject({ lo: 40, hi: 40 });
    expect(notes(t)).toContain("The range is cut at the lowest allowed, 40.");
  });
  it("keeps the printed range, the figures and the note in step on a range narrower than the forecast's (seeded wobble)", () => {
    const wide = forecastTakeaway(plain, noisy, ctx);
    expect(wide.kind).toBe("answer");
    const [lo, hi] = [wide.range!.lo, wide.range!.hi];
    expect(hi - lo).toBeGreaterThan(4);
    const [min, max] = [Math.round(lo + 1), Math.round(hi - 1)];
    const t = forecastTakeaway(ranged(min, max), noisy, ctx);
    expect(t.range).toMatchObject({ lo: min, hi: max, text: `${min} – ${max}` });
    expect(t.figures.map((f) => f.value)).toEqual([cutAtRange({ min, max }, wide.figures[0].value), min, max]);
    expect(notes(t)).toContain(`cut at the lowest allowed, ${min}.`);
    expect(notes(t)).toContain(`cut at the highest allowed, ${max}.`);
  });
  it("with a range equal to the percent bounds, cuts at 100 and no longer says the range goes above it", () => {
    const pct = { format: "percent" as const, unit: "%", decimals: 1 };
    const rising = months("2022-01", Array.from({ length: 26 }, (_, i) => Math.min(99.8, 90 + (9.8 * i) / 25 + (i % 2 ? 0.6 : -0.6))));
    const free = forecastTakeaway(ranged(null, null, pct), rising, ctx);
    const cut = forecastTakeaway(ranged(0, 100, pct), rising, ctx);
    expect(free.range!.hi).toBeGreaterThan(100);
    expect(notes(free)).toContain("The range goes above 100.0 %");
    expect(cut.range!.hi).toBe(100);
    expect(cut.range!.text.endsWith("100.0 %")).toBe(true);
    expect(notes(cut)).toContain("The range is cut at the highest allowed, 100.0 %.");
    expect(notes(cut)).not.toContain("The range goes above");
  });
  it("says nothing of a cut that does not change the printed range", () => {
    // Worked-out high end is a hair above the allowed 90.4, and prints the same.
    const t = forecastTakeaway(ranged(null, 90.4, { decimals: 0 }), line, ctx);
    expect(t.range!.text).toBe("90 – 90");
    expect(notes(t)).not.toContain("cut at");
  });
  it("says nothing of an end that is not set, even where the range goes past 0 or far up", () => {
    const low = months("2022-01", Array.from({ length: 24 }, (_, i) => -100 + i + (i % 2 === 0 ? 2 : -2)));
    const onlyMax = forecastTakeaway(ranged(null, 1000), low, ctx);
    expect(onlyMax.range!.lo).toBeLessThan(0);
    expect(onlyMax).toEqual(forecastTakeaway(plain, low, ctx));
    expect(notes(onlyMax)).not.toContain("cut at");
    const onlyMin = forecastTakeaway(ranged(-1000, null), noisy, ctx);
    expect(onlyMin).toEqual(forecastTakeaway(plain, noisy, ctx));
    // An end right on the range is not a cut.
    const [lo, hi] = [Math.round(forecastTakeaway(plain, noisy, ctx).range!.lo), Math.round(forecastTakeaway(plain, noisy, ctx).range!.hi)];
    expect(notes(forecastTakeaway(ranged(lo, hi), noisy, ctx))).not.toContain("The range is cut at the lowest allowed");
  });
  it("gives a Metric with no range exactly what it gave (no allowed fields, null ends)", () => {
    for (const m of [plain, ranged(null, null)]) {
      const t = forecastTakeaway(m, noisy, ctx);
      expect(t).toEqual(forecastTakeaway(plain, noisy, ctx));
      expect(notes(t)).not.toContain("cut at");
    }
  });
  it("draws the same cut band as it writes", () => {
    const t = forecastTakeaway(ranged(0, 80), line, { ...ctx, charts: true });
    const chart = t.chart![0];
    if (chart.kind !== "forecast") throw new Error("a forecast chart");
    expect(chart.ahead.map((p) => [p.value, p.lo, p.hi])).toEqual([[70, 70, 70], [80, 80, 80], [80, 80, 80]]);
  });
});

describe("the usual range and the allowed range", () => {
  const rows = months("2022-01", [5, 6, 7, 8, 9, 10, 11, 12, 13, 99]);
  it("keeps the values inside, ends included", () => {
    expect(insideRange([{ value: -1 }, { value: 0 }, { value: 5 }, { value: 10 }, { value: 11 }], { min: 0, max: 10 }).map((p) => p.value)).toEqual([0, 5, 10]);
    expect(insideRange([{ value: -1 }, { value: 50 }], { min: null, max: null }).map((p) => p.value)).toEqual([-1, 50]);
  });
  it("is worked out from values inside only (hand-worked: 99 is left out, leaving 5 to 13, median 9)", () => {
    const found = usualRange(rows, "month", { range: { min: 0, max: 50 } })!;
    expect(found).toMatchObject({ n: 9, median: 9, q1: 7, q3: 11 });
    expect(found.high).toBeLessThanOrEqual(13);
    expect(usualRange(rows, "month")!.n).toBe(10);
    expect(usualRange(rows, "month", { range: { min: null, max: null } })).toEqual(usualRange(rows, "month"));
  });
  it("says how many recorded values were left out, and nothing with none", () => {
    const m = { name: "Orders", unit: "", unit_position: "after" as const, format: "number" as const, decimals: 0 };
    const t = usualRangeTakeaway("Orders", rows, "month", m, ctx, { range: { min: 0, max: 50 } });
    expect(t.kind).toBe("answer");
    expect(t.notes.join(" ")).toContain("Recorded values outside the allowed range were left out: 1.");
    expect(t.range ?? t.figures[1].value).toBeLessThanOrEqual(50);
    const none = usualRangeTakeaway("Orders", rows, "month", m, ctx, { range: { min: 0, max: 200 } });
    expect(none.notes.join(" ")).not.toContain("left out");
    expect(none).toEqual(usualRangeTakeaway("Orders", rows, "month", m, ctx));
  });
});
