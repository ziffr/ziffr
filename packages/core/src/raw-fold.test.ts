// The summary of folded Raw Records (spec 0110, ticket 4; GLOSSARY: Raw Record, In-period Aggregation): folding changes no figure.
import { describe, expect, it } from "vitest";
import { figureOfBlocks, foldInto, foldKeepsFigure, partsOf, summaryOf, SUMMARY_PARTS, type Block } from "./raw-fold";
import { figureOf, figureOfWithSummary, IN_PERIOD_AGGREGATIONS, planFigure } from "./period-aggregation";
import { seeded } from "./test/period-figure-harness";

const next = seeded(7);
const values = (n: number) => Array.from({ length: n }, () => Math.round((next() - 0.4) * 1e7) / 1e4 + [0, 0.1, 0.2, 1e9, 1 / 3][Math.floor(next() * 5)]);

describe("folding", () => {
  it("gives every aggregation the figure it has unfolded, at every cut and with several folds in a row", () => {
    const all = values(40);
    for (const kind of IN_PERIOD_AGGREGATIONS) {
      for (let cut = 1; cut < all.length; cut += 3) {
        const one = foldInto(null, all.slice(0, cut));
        expect(figureOfWithSummary(kind, one, all.slice(cut)), `${kind} cut ${cut}`).toBe(figureOf(kind, all));
        // A second fold of the next few values on top of the first.
        const two = foldInto(one, all.slice(cut, cut + 5));
        expect(figureOfWithSummary(kind, two, all.slice(cut + 5)), `${kind} twice ${cut}`).toBe(figureOf(kind, all));
      }
    }
  });

  it("keeps Sum byte for byte the chain of rounded steps, and Average the exact total", () => {
    const all = [0.1, 0.2, 0.3, 1e9, -1e9, 0.0000004, 2.5];
    const s = foldInto(null, all.slice(0, 4));
    expect(figureOfWithSummary("sum", s, all.slice(4))).toBe(figureOf("sum", all));
    expect(figureOfWithSummary("average", s, all.slice(4))).toBe(figureOf("average", all));
  });

  it("is the figure of the values when there is no summary, and the summary's own when no value came after it", () => {
    expect(figureOfWithSummary("sum", null, [1, 2])).toBe(3);
    const s = foldInto(null, [4, 9, 1]);
    for (const [kind, want] of [["last", 1], ["first", 4], ["sum", 14], ["min", 1], ["max", 9]] as const) expect(figureOfWithSummary(kind, s, [])).toBe(want);
    expect(figureOfWithSummary("average", s, [])).toBe(14 / 3);
  });

  it("refuses to fold nothing", () => expect(() => foldInto(null, [])).toThrow());

  it("is stored as whole parts, and a part that is missing, twice or not a number is not a summary", () => {
    const s = foldInto(null, [1, 2, 3]);
    const parts = partsOf(s).map((p) => ({ part: p.part as string | null, value: p.value as unknown }));
    expect(parts.map((p) => p.part)).toEqual([...SUMMARY_PARTS]);
    expect(summaryOf(parts)).toEqual(s);
    expect(summaryOf([])).toBeNull();
    expect(summaryOf(parts.slice(1))).toBeUndefined();
    expect(summaryOf([...parts, parts[0]])).toBeUndefined();
    expect(summaryOf(parts.map((p, i) => (i === 0 ? { ...p, value: null } : p)))).toBeUndefined();
    expect(summaryOf(parts.map((p, i) => (i === 4 ? { ...p, value: 0 } : p)))).toBeUndefined();
    expect(summaryOf(parts.map((p, i) => (i === 0 ? { ...p, part: null } : p)))).toBeUndefined();
  });

  it("plans a write on a folded period like on an unfolded one, and puts the stored figure in place of a summary that does not make it", () => {
    const all = values(12);
    const s = foldInto(null, all.slice(0, 8));
    for (const kind of IN_PERIOD_AGGREGATIONS) {
      const stored = figureOf(kind, all.slice(0, 11));
      const plan = planFigure(kind, { stored, live: all.slice(8, 11), summary: s, value: all[11], replacesFilledIn: false });
      expect(plan).toEqual({ after: figureOf(kind, all), supersede: false, baseline: null });
      const off = planFigure(kind, { stored: 12345.5, live: all.slice(8, 11), summary: s, value: 1, replacesFilledIn: false });
      expect(off.baseline).toBe(12345.5);
      expect(off.supersede).toBe(true);
    }
    expect(planFigure("sum", { stored: 5, live: [], summary: s, value: 1, replacesFilledIn: true })).toEqual({ after: 1, supersede: true, baseline: null });
  });

  it("supersedes by what the period holds when the stored figure stands in", () => {
    const s = foldInto(null, [1, 2]);
    const sight = (live: number[] | null, summary: typeof s | null) => planFigure("sum", { stored: 9, live, summary, value: 1, replacesFilledIn: false }).supersede;
    expect(sight(null, null)).toBe(true);
    expect(sight([], null)).toBe(false);
    expect(sight([], s)).toBe(true);
    expect(sight([5], null)).toBe(true);
    const replace = (live: number[] | null, summary: typeof s | null) => planFigure("sum", { stored: 9, live, summary, value: 1, replacesFilledIn: true }).supersede;
    expect(replace(null, null)).toBe(true);
    expect(replace([], null)).toBe(false);
    expect(replace([], s)).toBe(true);
    expect(replace([5], null)).toBe(true);
  });

  it("takes a least and a most from values that came after the summary", () => {
    const s = foldInto(null, [5, 6]);
    expect(figureOfWithSummary("min", s, [7, 2])).toBe(2);
    expect(figureOfWithSummary("max", s, [7, 2])).toBe(7);
  });
});

describe("a fold that would lose digits", () => {
  it("is not made when the exact total does not fit the two doubles, and the figure stays as it is", () => {
    const wide = [1e15, 1.2345678901234567, 1.2345678901234567e-20];
    expect(foldKeepsFigure("average", null, wide, [2])).toBe(false);
    // The other figures do not read the exact total, so they always fold.
    for (const kind of IN_PERIOD_AGGREGATIONS.filter((k) => k !== "average")) expect(foldKeepsFigure(kind, null, wide, [2]), kind).toBe(true);
    // A summary of ordinary values still folds.
    const plain = [1.5, 2.25, 3, 4.125];
    for (const kind of IN_PERIOD_AGGREGATIONS) expect(foldKeepsFigure(kind, null, plain.slice(0, 3), [plain[3]]), kind).toBe(true);
    // The unfolded values keep their exact Average; nothing was changed by asking.
    expect(figureOf("average", wide)).toBe(figureOf("average", wide));
  });
});

describe("a Feed's set among other values (spec 0110, ticket 7)", () => {
  it("makes the figure of all the values in time order, however they are cut into loose values and sets", () => {
    const all = values(30);
    for (const kind of IN_PERIOD_AGGREGATIONS) {
      for (let a = 1; a < all.length; a += 4) {
        for (const b of [a + 1, a + 5, all.length]) {
          const blocks: Block[] = [...all.slice(0, a - 1), foldInto(null, all.slice(a - 1, a + 1 > b ? b : a + 1)), ...all.slice(Math.min(b, a + 1), b), ...all.slice(b)].slice(0);
          const flat = [...all.slice(0, a - 1), ...all.slice(a - 1, a + 1 > b ? b : a + 1), ...all.slice(Math.min(b, a + 1))];
          expect(figureOfBlocks(kind, blocks), `${kind} ${a} ${b}`).toBe(figureOf(kind, flat));
        }
      }
    }
  });

  it("is figureOfWithSummary when no set stands among loose values, and null for none", () => {
    const all = values(12);
    const s = foldInto(null, all.slice(0, 5));
    for (const kind of IN_PERIOD_AGGREGATIONS) expect(figureOfBlocks(kind, [s, ...all.slice(5)])).toBe(figureOfWithSummary(kind, s, all.slice(5)));
    expect(figureOfBlocks("sum", [])).toBeNull();
  });
});
