// The histogram's figures (GLOSSARY: View Design, Usual range): bins add up, edge cases, refusals, determinism.
import { describe, expect, it } from "vitest";
import { MAX_BINS, binCount, binLimit, histogramModel, type HistogramInput } from "./histogram-figures";
import { minimumPeriods } from "./suitability";

const pts = (values: (number | null)[]) => values.map((value, i) => ({ period: `2026-${String(i + 1).padStart(2, "0")}-01`, value }));
const input = (values: (number | null)[], more: Partial<HistogramInput> = {}): HistogramInput => ({ name: "Visits", by: "month", unit: { decimals: 0, unit: "", unit_position: "after" }, points: pts(values), write: String, ...more });
const ok = (i: HistogramInput) => {
  const m = histogramModel(i);
  if (!m.ok) throw new Error(m.reason);
  return m;
};

describe("histogramModel", () => {
  it("needs the usual range's minimum and says so, naming the Metric and the count", () => {
    const m = histogramModel(input([1, 2, 3, 4, 5]));
    expect(minimumPeriods("usualRange")).toBe(8);
    expect(m).toMatchObject({ ok: false, reason: "Needs at least 8 periods of values; Visits has 5." });
    expect(m.restrictions[0]).toContain("at least 8");
  });

  it("draws at exactly the minimum, and its bins add up to the number of values", () => {
    const m = ok(input([5, 7, 7, 8, 9, 9, 9, 12, 30, 31, 31, 40]));
    expect(m.bins.reduce((s, b) => s + b.count, 0)).toBe(12);
    expect(m.total).toBe(12);
    expect(m.bins[0].from).toBe(5);
    expect(m.bins[m.bins.length - 1].to).toBe(40);
    expect(ok(input([1, 2, 3, 4, 5, 6, 7, 8])).total).toBe(8);
  });

  it("counts the highest value in the last bin and an inner edge in the bin above", () => {
    const m = ok(input([0, 0, 0, 0, 10, 10, 10, 10, 20, 20], { maxBins: 3 }));
    expect(m.bins.map((b) => b.count)).toEqual([4, 4, 2]);
  });

  it("keeps an empty bin as a bin with count 0 so the shape is true", () => {
    const m = ok(input([0, 0, 0, 0, 0, 1, 1, 100, 100, 100, 100, 100], { maxBins: 5 }));
    expect(m.bins.some((b) => b.count === 0)).toBe(true);
    expect(m.bins.length).toBeLessThanOrEqual(5);
  });

  it("is one bin when all values are equal, and says so", () => {
    const m = ok(input(Array(9).fill(4)));
    expect(m.constant).toBe(true);
    expect(m.bins).toHaveLength(1);
    expect(m.bins[0]).toMatchObject({ count: 9, latest: true });
    expect(m.note).toContain("one bin");
  });

  it("handles negatives and marks the bin of the latest value by period, not by position in the input", () => {
    const values = [-5, -3, -3, -1, 0, 2, 4, 8, 9];
    const m = ok({ ...input(values), points: pts(values).reverse() });
    expect(m.bins[0].from).toBe(-5);
    expect(m.latest.value).toBe(9);
    expect(m.latest.bin).toBe(m.bins.length - 1);
    expect(m.latest.text).toBe("latest: 9");
    expect(m.bins.filter((b) => b.latest)).toHaveLength(1);
  });

  it("copes with a huge range and stays within the bin limit", () => {
    const m = ok(input([1, 2, 3, 3, 4, 4, 5, 5, 6, 1e12, 2e12, 3e12], { maxBins: 8 }));
    expect(m.bins.length).toBeLessThanOrEqual(8);
    expect(m.bins.reduce((s, b) => s + b.count, 0)).toBe(12);
  });

  it("refuses a null or NaN value instead of dropping or zeroing it", () => {
    for (const bad of [null, NaN, Infinity]) {
      const m = histogramModel(input([1, 2, 3, 4, 5, 6, 7, bad, 9]));
      expect(m.ok).toBe(false);
      if (!m.ok) expect(m.reason).toContain("not a number");
    }
  });

  it("is deterministic and brackets the usual range with bins", () => {
    const i = input([3, 5, 6, 6, 7, 7, 7, 8, 8, 9, 15, 30]);
    expect(histogramModel(i)).toEqual(histogramModel(i));
    const m = ok(i);
    expect(m.usual.fromBin).toBeLessThanOrEqual(m.usual.toBin);
    expect(m.usual.text).toMatch(/^usual /);
    expect(m.alt).toContain("Latest: 30");
  });

  it("counts a period given twice once", () => {
    const base = pts([1, 2, 3, 4, 5, 6, 7, 8]);
    const m = ok({ ...input([]), points: [...base, { period: base[0].period, value: 1 }] });
    expect(m.total).toBe(8);
  });
});

describe("binCount and binLimit", () => {
  it("falls back to Sturges where the quartiles meet, and clamps to 3 and the limit", () => {
    expect(binCount(16, 5, 5, 0, 10)).toBe(5);
    expect(binCount(1000, 5, 5, 0, 10, 8)).toBe(8);
    expect(binCount(8, 1, 2, 0, 3, 2)).toBe(2);
    expect(binCount(8, 1, 1, 4, 4)).toBe(1);
  });

  it("gives 12 bins at 390 and up, 8 at 320 and below, and one function between", () => {
    expect(binLimit(390)).toBe(MAX_BINS);
    expect(binLimit(1200)).toBe(12);
    expect(binLimit(320)).toBe(8);
    expect(binLimit(200)).toBe(8);
    expect(binLimit(355)).toBeGreaterThanOrEqual(8);
    expect(binLimit(355)).toBeLessThanOrEqual(12);
  });
});
