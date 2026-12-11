// A forecast says when it runs past the Metric's Allowed range (GLOSSARY: Allowed range, Takeaway; spec 0107, ticket #2582): nothing is cut (the
// range checks what is entered, a forecast says where the numbers are heading); a plain note names the side, and a Metric with no range, or a
// forecast inside it, gets exactly what it got before. Seeded, no database.
import { describe, expect, it } from "vitest";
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

describe("a forecast and the allowed range", () => {
  const none = forecastTakeaway(plain, line, ctx);
  it("keeps a forecast above the highest allowed as computed and says so (hand-worked: the line ahead is 90, allowed up to 80)", () => {
    const t = forecastTakeaway(ranged(0, 80), line, ctx);
    expect(t.range).toMatchObject({ lo: 90, hi: 90, text: "90 – 90" });
    expect(t.figures[0].value).toBe(90);
    expect(t.sentence).toBe(none.sentence);
    expect(notes(t)).toContain("The forecast is above the highest allowed value, 80. A new value above it would wait for approval.");
    expect(notes(t)).not.toContain("lowest");
  });
  it("keeps a forecast below the lowest allowed and says so (a line falling to 20, allowed from 40)", () => {
    const falling = months("2022-01", [100, 90, 80, 70, 60, 50]);
    const t = forecastTakeaway(ranged(40, null), falling, ctx);
    expect(t.range).toMatchObject({ lo: 20, hi: 20 });
    expect(notes(t)).toContain("The forecast is below the lowest allowed value, 40. A new value below it would wait for approval.");
  });
  it("says only the end of the range when the forecast itself is inside (seeded wobble)", () => {
    const wide = forecastTakeaway(plain, noisy, ctx);
    const [value, lo, hi] = [wide.figures[0].value, wide.range!.lo, wide.range!.hi];
    expect(hi - lo).toBeGreaterThan(4);
    const max = Math.floor((value + hi) / 2);
    const min = Math.ceil((value + lo) / 2);
    const t = forecastTakeaway(ranged(min, max), noisy, ctx);
    expect(t.range).toEqual(wide.range);
    expect(t.figures).toEqual(wide.figures);
    expect(notes(t)).toContain(`The upper end of the range is above the highest allowed value, ${max}.`);
    expect(notes(t)).toContain(`The lower end of the range is below the lowest allowed value, ${min}.`);
    expect(notes(t)).not.toContain("The forecast is");
  });
  it("adds no note with the forecast and its range inside, and nothing changes", () => {
    expect(forecastTakeaway(ranged(0, 100), line, ctx)).toEqual(none);
  });
  it("adds no note with no range, or with only the end that is not passed", () => {
    expect(notes(none)).not.toContain("allowed");
    expect(forecastTakeaway(ranged(0, null), line, ctx)).toEqual(none);
  });
  it("does not say an end passes when it is printed as the allowed end (the note matches the printed range)", () => {
    const t = forecastTakeaway(ranged(0, 90), line, ctx);
    expect(notes(t)).not.toContain("allowed");
  });
  it("treats an end equal to the allowed end as inside, on both sides", () => {
    expect(notes(forecastTakeaway(ranged(20, null), months("2022-01", [100, 90, 80, 70, 60, 50]), ctx))).not.toContain("allowed");
    const wide = forecastTakeaway(plain, noisy, ctx);
    const t = forecastTakeaway(ranged(Math.round(wide.range!.lo), Math.round(wide.range!.hi)), noisy, ctx);
    expect(notes(t)).not.toContain("allowed");
  });
  it("judges the numbers as printed, with the Metric's decimals (line ahead 90.2 at one decimal)", () => {
    const fine = months("2022-01", [10, 20.02, 30.04, 40.06, 50.08, 60.1]);
    const m = { decimals: 1 };
    expect(notes(forecastTakeaway(ranged(null, 90.1, m), fine, ctx))).toContain("The forecast is above the highest allowed value, 90.1.");
    expect(notes(forecastTakeaway(ranged(null, 90.2, m), fine, ctx))).not.toContain("allowed");
    expect(notes(forecastTakeaway(ranged(90.3, null, m), fine, ctx))).toContain("The forecast is below the lowest allowed value, 90.3.");
  });
  it("reads a missing end as no limit, not as 0 (a forecast below 0 with no range, or only a highest end, is unchanged)", () => {
    const below0 = months("2022-01", [30, 25, 20, 15, 10, 5]);
    const plainOne = forecastTakeaway(plain, below0, ctx);
    expect(plainOne.figures[0].value).toBe(-10);
    expect(notes(plainOne)).toBe("The range goes below 0. Share has never been below 0.");
    expect(forecastTakeaway(ranged(null, null), below0, ctx)).toEqual(plainOne);
    expect(forecastTakeaway(ranged(null, 1000), below0, ctx)).toEqual(plainOne);
  });
  it("rounds the allowed end like the forecast (end 90.15 at one decimal is shown 90.2, as is the forecast: no note)", () => {
    const fine = months("2022-01", [10, 20.02, 30.04, 40.06, 50.08, 60.1]);
    const t = forecastTakeaway(ranged(null, 90.15, { decimals: 1 }), fine, ctx);
    expect(notes(t)).not.toContain("allowed");
  });
});
