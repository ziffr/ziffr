// The chance rule inside the Takeaways of rank, partial and lagged correlation (GLOSSARY: Takeaway; issue 2488): each reads the strength word
// on the count of independent periods its Metrics are worth (effective-count.ts), says so in a note where that changed the word, and judges
// "without them" on the same count. Series are built by a small seeded generator (a carry-over of 0.85 month to month, the way a Metric
// follows its own past); the effective counts quoted were worked out apart from the code, by Bartlett's formula
// n ÷ (1 + 2 Σ ρx(k)ρy(k)) over the first n ÷ 3 delays, on the ranks for the rank correlation and on the pairs of the best delay for the lag.
import { describe, expect, it } from "vitest";
import { series } from "../test/reference/methods-fixture";
import type { TakeawayContext } from "../takeaways/takeaway";
import { laggedTakeaway } from "./lagged-correlation";
import { partialTakeaway } from "./partial-correlation";
import { spearmanTakeaway } from "./spearman";

const ctx: TakeawayContext = { style: "1,234.5" };
/** `n` whole numbers from -5 to 5 from a seeded generator. */
const noise = (n: number, seed: number) => {
  let s = seed;
  return Array.from({ length: n }, () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return Math.round(((s >> 8) % 1001) / 100) - 5;
  });
};
/** A series around 100 that carries 0.85 of each month into the next. */
const follows = (n: number, seed: number) => {
  let v = 0;
  return noise(n, seed).map((e) => (v = Math.round((0.85 * v + e) * 10) / 10) + 100);
};
/** The first two months far from the rest, in both series: the pair is pulled by them. */
const far = (vs: number[]) => vs.map((v, i) => (i < 2 ? 5000 + 3 * i : v));
const note = (n: number, eff: string) => `A and B each follow their own past, so these ${n} months are worth about ${eff} separate months: how clearly they move together is judged on that, and it is weaker than ${n} separate months would show.`;
const rank = (a: number[], b: number[]) => spearmanTakeaway("A", "B", series(a), series(b), "month", "values", ctx);
const lag = (a: number[], b: number[]) => laggedTakeaway("A", "B", series(a), series(b), "month", "values", ctx);
const partial = (a: number[], b: number[], c: number[]) => partialTakeaway({ a: "A", b: "B", held: ["C"] }, series(a), series(b), [series(c)], "month", ctx);

describe("two Metrics that follow their own past (30 months, a link of 0.52 that 30 free months would call clear)", () => {
  const [a, b, c] = [follows(30, 4), follows(30, 1004), follows(30, 2004)];
  it("rank correlation: can't tell from these numbers, with a note of the effective count of the ranks (11.75 of 30)", () => {
    const t = rank(a, b);
    expect(t.strength).toBe("cant-tell");
    expect(t.notes).toEqual([note(30, "11.8")]);
  });
  it("partial correlation: can't tell from these numbers, with a note of the effective count (9.17 of 30)", () => {
    const t = partial(a, b, c);
    expect(t.strength).toBe("cant-tell");
    expect(t.notes).toEqual([note(30, "9.2")]);
  });
  it("lagged correlation: can't tell from these numbers, with a note of the effective count of the best delay's pairs (9.61 of 27, at 3 months)", () => {
    const t = lag(a, b);
    expect(t.strength).toBe("cant-tell");
    expect(t.numbers.map((n) => n.text)).toContain("3");
    expect(t.notes).toEqual([note(27, "9.6")]);
  });
});

describe("Metrics that do not follow their own past and are clearly linked", () => {
  const a = noise(30, 5).map((v, i) => v + i / 37);
  const b = a.map((v, i) => 3 * v + noise(30, 9)[i] + (i % 7) / 10);
  const c = noise(30, 11).map((v, i) => v + (i % 5) / 7);
  it("keep their word, and no note says periods were worth less", () => {
    for (const t of [rank(a, b), lag(a, b), partial(a, b, c)]) {
      expect([t.method, t.strength, t.cautions]).toEqual([t.method, "strong", []]);
      expect(t.notes).toEqual([]);
    }
  });
});

describe("a result pulled by a few periods says what it reads without them on the count the Metrics are worth", () => {
  // Without the two far months the link is 0.41; the series are worth 20.0 of 30 months, so the 28 months left are worth 18.7:
  // not clear (for the lag, with 7 delays tried, not at the higher bar either). On 28 free months, or on more, it would be moderate.
  const [a, b, c] = [far(follows(30, 7)), far(follows(30, 1007)), follows(30, 2007)];
  const pulled = "This result is pulled by 2 months far from the rest; without them it reads can't tell from these numbers.";
  it("lagged correlation", () => {
    expect(lag(a, b).cautions).toContain(pulled);
  });
  it("partial correlation", () => {
    expect(partial(a, b, c).cautions).toContain(pulled);
  });
});
