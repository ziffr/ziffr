// Series that are exactly a trend plus a yearly pattern (a budget line) and values too wide to work out, in the four correlation-type
// Methods (GLOSSARY: Takeaway; issue 2496): once the pattern and trend are taken out nothing is left to compare, and that is said in
// words; the raw values are never compared in its place, and no strength word is given.
import { describe, expect, it } from "vitest";
import { resolverFrom } from "../compare";
import { correlate } from "../correlation";
import { JANUARY } from "../periods";
import { laggedTakeaway } from "../methods/lagged-correlation";
import { partialTakeaway } from "../methods/partial-correlation";
import { spearmanTakeaway } from "../methods/spearman";
import { metric, months } from "../test/fixtures";
import { correlationTakeaway, type TakeawayContext } from "./takeaway";

const ctx: TakeawayContext = { style: "1,234.5" };
const [a, b] = [metric({ id: 1, slug: "plan", name: "Plan" }), metric({ id: 2, slug: "budget", name: "Budget" })];
const wave = (k: number) => 8 * Math.sin((2 * Math.PI * k) / 12 + 0.7);
// Case A: in doubles the pattern and trend leave about 1e-14 of rounding noise. Case B: whole numbers leave exactly nothing.
const A = [(k: number) => 100 + 0.6 * k + wave(k), (k: number) => 5 - 0.2 * k + 2 * wave(k + 3)];
const SEASON = [4, 9, 2, 7, 5, 1, 8, 3, 6, 10, 0, 12];
const B = [(k: number) => 100 + 3 * k + 10 * SEASON[k % 12], (k: number) => 50 - 2 * k + 7 * SEASON[(k + 5) % 12]];
const WIDE = [(k: number) => 1e300 + 1e299 * wave(k) + 1e297 * k, (k: number) => 2e300 - 1e299 * wave(k + 2) + 1e297 * k];

const series = (f: (k: number) => number, n = 36) => months("2020-01", Array.from({ length: n }, (_, k) => f(k)));
const all = ([fa, fb]: ((k: number) => number)[]) => {
  const [pa, pb] = [series(fa), series(fb)];
  const c = correlate(a, b, resolverFrom([a, b], { plan: pa, budget: pb }), { yearStart: JANUARY });
  return {
    plain: correlationTakeaway(a, b, c, ctx),
    rank: spearmanTakeaway("Plan", "Budget", pa, pb, "month", "values", ctx),
    partial: partialTakeaway({ a: "Plan", b: "Budget", held: ["Cost"] }, pa, pb, [series((k) => 3 + (k % 5))], "month", ctx),
    lagged: laggedTakeaway("Plan", "Budget", pa, pb, "month", "values", ctx),
  };
};

describe("a series that is exactly its trend and pattern", () => {
  for (const [name, fns] of [["with rounding noise left", A], ["with exactly nothing left", B]] as const) {
    it(`${name}: all four Methods say nothing is left to compare, with no strength word`, () => {
      for (const [method, t] of Object.entries(all(fns))) {
        expect(t.kind, method).toBe("refusal");
        expect(t.strength, method).toBeNull();
        expect(t.refusal, method).toContain("nothing is left");
      }
    });
  }
});

describe("values too wide to take a pattern out of", () => {
  it("are refused in words by all four Methods, not compared as they are", () => {
    for (const [method, t] of Object.entries(all(WIDE))) {
      expect(t.kind, method).toBe("refusal");
      expect(t.strength, method).toBeNull();
      expect(t.refusal?.length, method).toBeGreaterThan(0);
    }
    expect(all(WIDE).plain.refusal).toContain("too large");
  });
});
