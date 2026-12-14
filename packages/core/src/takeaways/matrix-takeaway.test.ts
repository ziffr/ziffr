// The Takeaway of the correlation matrix (ticket #988): every pair is the Correlation's own result, the sentence is the strongest pair's,
// every pair is under Show the numbers, and a pair is said to move together only when it stands out among all the pairs looked at.
import { describe, expect, it, vi } from "vitest";
import { correlate } from "../correlation";
import { resolverFrom } from "../compare";
import { metric, months } from "../test/fixtures";
import { FAMILIES, normalsOf, rng } from "../test/reference/strength-simulation";
import { correlationTakeaway, sayIn } from "./takeaway";
import type * as WorkBound from "../work-bound";
import { matrixTakeaway, MOST_IN_MATRIX } from "./matrix-takeaway";

// Lets one test have the work allowance spent, which no series small enough for a unit test does.
const work = vi.hoisted(() => ({ spent: false }));
vi.mock("../work-bound", async (original) => {
  const real = await original<typeof WorkBound>();
  return { ...real, withWork: <T,>(f: () => T, budget?: number) => (work.spent ? null : real.withWork(f, budget)) };
});

const ctx = { style: "1,234.5" as const };
const wob = (k: number, n = 24) => Array.from({ length: n }, (_, i) => 100 + Math.round(Math.sin(i * k) * 20 + (i % 5) * 3));
const A = metric({ id: 1, slug: "a", name: "Visits" });
const B = metric({ id: 2, slug: "b", name: "Revenue" });
const C = metric({ id: 3, slug: "c", name: "Price" });
const series = { a: months("2024-01", wob(1)), b: months("2024-01", wob(1).map((v) => v * 2 + 5)), c: months("2024-01", wob(2.3)) };
const resolve = resolverFrom([A, B, C], series);
const opts = { yearStart: 1 as never };

describe("matrixTakeaway", () => {
  it("says the strongest pair's sentence, lists every pair, and holds the footer once", () => {
    const t = matrixTakeaway([A, B, C], resolve, opts, ctx);
    expect(t.kind).toBe("answer");
    const ab = correlationTakeaway(A, B, correlate(A, B, resolve, opts), ctx, { footer: false });
    // Visits and Revenue move in step by construction, so theirs is the strongest pair, worded exactly as Correlation words it.
    expect(t.sentence).toBe(ab.sentence);
    expect(t.numbers).toHaveLength(3);
    expect(t.numbers.map((n) => n.label)).toEqual(["Visits and Revenue", "Visits and Price", "Revenue and Price"]);
    expect(t.footer).toBe("This shows what has gone together, not what caused what.");
    expect(t.footer).not.toBe(ab.footer);
  });

  it("says nothing it must not", () => {
    const t = matrixTakeaway([A, B, C], resolve, opts, ctx);
    const all = [t.sentence, t.basis, ...t.cautions, ...t.notes, ...t.numbers.flatMap((n) => [n.label, n.text])].join(" ");
    expect(all).not.toMatch(/\bcause[ds]?\b|because|significan|p-value|regression|r²|coefficient|confiden/i);
  });

  it("lists a pair that cannot be compared with its reason, and refuses in words when no pair can be", () => {
    const flat = { ...series, c: months("2024-01", Array(24).fill(7)) };
    const some = matrixTakeaway([A, B, C], resolverFrom([A, B, C], flat), opts, ctx);
    expect(some.kind).toBe("answer");
    expect(some.numbers.filter((n) => !n.text.startsWith("r ")).length).toBe(2);
    const none = matrixTakeaway([A, B, C], resolverFrom([A, B, C], { a: [], b: [], c: [] }), opts, ctx);
    expect(none.kind).toBe("refusal");
    expect(none.refusal).toBeTruthy();
    expect(none.sentence).toBeNull();
  });

  it("says the strongest pair's sentence wherever that pair stands", () => {
    const t = matrixTakeaway([A, C, B], resolve, opts, ctx);
    expect(t.sentence).toBe(correlationTakeaway(A, B, correlate(A, B, resolve, opts), ctx).sentence);
  });

  it("keeps the first of two pairs that moved together equally closely", () => {
    const same = resolverFrom([A, B, C], { a: series.a, b: series.a, c: series.a });
    const t = matrixTakeaway([A, B, C], same, opts, ctx);
    expect(t.sentence).toBe(correlationTakeaway(A, B, correlate(A, B, same, opts), ctx).sentence);
  });

  it("gives the cautions of the weaker pairs too, each naming its Metrics", () => {
    const gappy = resolverFrom([A, B, C], { ...series, c: series.c.filter((_, i) => i !== 10) });
    const own = (a: typeof A, b: typeof A) => correlationTakeaway(a, b, correlate(a, b, gappy, opts), ctx).cautions;
    expect(own(A, B)).toEqual([]);
    expect(own(A, C)).toHaveLength(1);
    expect(own(B, C)).toHaveLength(1);
    expect(matrixTakeaway([A, B, C], gappy, opts, ctx).cautions).toEqual([...own(A, C), ...own(B, C)]);
  });

  it("gives a pair that was worked out but may not be said no r and no strength word", () => {
    // Price only ever steps up or down by one: the two Correlations with it have an r, and the suitability checks refuse them.
    const steps = resolverFrom([A, B, C], { ...series, c: months("2024-01", Array.from({ length: 24 }, (_, i) => 100 + (i % 2))) });
    expect(correlate(A, C, steps, opts).ok).toBe(true);
    const refusal = correlationTakeaway(A, C, correlate(A, C, steps, opts), ctx).refusal;
    expect(refusal).toBeTruthy();
    const t = matrixTakeaway([A, B, C], steps, opts, { ...ctx, charts: true });
    expect(t.numbers[1].text).toBe(refusal);
    const grid = t.chart![0];
    expect(grid).toMatchObject({ kind: "grid", labels: ["Visits", "Revenue", "Price"] });
    expect(grid.kind === "grid" && grid.cells.slice(1)).toEqual([{ row: 0, col: 2, r: null, word: null }, { row: 1, col: 2, r: null, word: null }]);
  });

  it("gives at most three different reasons when no pair can be compared", () => {
    const five = [1, 2, 3, 4, 5].map((id) => metric({ id, slug: `m${id}`, name: `M${id}` }));
    // A Metric with n months shares n of them with every longer one: four different reasons among the ten pairs.
    const short = resolverFrom(five, Object.fromEntries(five.map((m) => [m.slug, months("2024-01", wob(1, m.id))])));
    const t = matrixTakeaway(five, short, opts, ctx);
    expect(t.refusal).toBe([1, 2, 3].map((n) => `Not enough months in common (${n} of 6).`).join(" "));
  });

  it("names its Method when the work allowance is spent", () => {
    work.spent = true;
    try {
      const t = matrixTakeaway([A, B], resolve, opts, ctx);
      expect(t.kind).toBe("refusal");
      expect(t.method).toBe(sayIn("numbers-method-pearson", {}, ctx));
      expect(t.refusal).toBe(sayIn("refuse-exact-work", {}, ctx));
    } finally {
      work.spent = false;
    }
  });

  it("takes at most twelve Metrics, which is sixty-six pairs", () => {
    expect(MOST_IN_MATRIX).toBe(12);
    expect((MOST_IN_MATRIX * (MOST_IN_MATRIX - 1)) / 2).toBe(66);
  });
});

describe("many pairs looked at together", () => {
  const six = [1, 2, 3, 4, 5, 6].map((id) => metric({ id, slug: `m${id}`, name: `M${id}`, decimals: 2 }));
  /** One made-up matrix of six Metrics over 24 months: all unrelated, or the first two linked at `link`. */
  const made = (trial: number, link: number) => {
    const [z, u] = [normalsOf(31_000 + trial), rng(47_000 + trial)];
    const xs = six.map(() => FAMILIES.white(24, z, u));
    if (link) xs[1] = xs[1].map((v, i) => 100 + link * (xs[0][i] - 100) + Math.sqrt(1 - link * link) * (v - 100));
    return matrixTakeaway(six, resolverFrom(six, Object.fromEntries(six.map((m, i) => [m.slug, months("2024-01", xs[i].map((v) => Math.round(v * 100) / 100))]))), opts, ctx);
  };
  const linked = (t: ReturnType<typeof made>) => t.numbers.map((n) => !n.text.includes("can't tell"));

  it("names a linked pair among unrelated Metrics in about 5 of 100 matrices or fewer, and keeps a clear link", () => {
    let [false_, found] = [0, 0];
    for (let trial = 0; trial < 100; trial++) {
      if (linked(made(trial, 0)).some(Boolean)) false_++;
      if (linked(made(trial, 0.95))[0]) found++;
    }
    expect(false_).toBeLessThanOrEqual(8);
    expect(found).toBeGreaterThanOrEqual(95);
  }, 60_000);

  it("says how many pairs were looked at", () => {
    expect(made(0, 0).notes).toContain(sayIn("note-among", { n: 15 }, ctx));
  });
});
