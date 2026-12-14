// The Takeaway of the correlation matrix (GLOSSARY: Takeaway, Correlation; ticket #988): every pair of the Metrics given, each worked out and
// worded by the very functions of the Correlation entry (`correlate`, `correlationTakeaway`), so each pair says what it says there. The
// sentence is the one of the pair that moved together most closely; every pair, with its strength word and what it was compared on, is
// under Show the numbers, and the cautions of any pair are given, each naming its Metrics. A pair that cannot be compared is listed with its
// reason.
//
// What it adds to the pairs on their own is one rule for looking at many of them: a pair is said to move together only when it still stands out
// with every other pair counted (Holm's rule, false-discovery.ts), so that unrelated Metrics are given a linked pair in at most about 5 of 100
// matrices, however many pairs there are. Without it 6 Metrics (15 pairs) showed one in half of all cases. Pure.
import { correlate, type Correlation } from "../correlation";
import type { Resolver } from "../display-periods";
import { holm } from "../methods/false-discovery";
import { pValueOfR } from "../methods/p-value";
import { tQuantile } from "../methods/t-curve";
import { formatNumber } from "../format";
import type { YearStart } from "../periods";
import type { Metric } from "../types";
import { correlationTakeaway, footerText, listOf, refusalTakeaway, sayIn, withinBudget, type Takeaway, type TakeawayContext } from "./takeaway";

/** The most Metrics a matrix takes (66 pairs). */
export const MOST_IN_MATRIX = 12;

/** The chance, over all the pairs of one matrix together, of naming one that is only luck. */
const LUCK_IN_A_MATRIX = 0.05;

type Pair = { a: Metric; b: Metric; c: Correlation; t: Takeaway };

/** The Takeaway of how the Metrics move together, pair by pair, under the work budget of work-bound.ts. */
export function matrixTakeaway(metrics: Metric[], resolve: Resolver, opts: { yearStart: YearStart; today?: string }, ctx: TakeawayContext): Takeaway {
  return withinBudget("numbers-method-pearson", ctx, () => {
    const method = sayIn("numbers-method-pearson", {}, ctx);
    const one = (a: Metric, b: Metric, c: Correlation, extra: Parameters<typeof correlationTakeaway>[4]) => correlationTakeaway(a, b, c, ctx, { footer: false, chart: false, ...extra });
    const looked = metrics.flatMap((a, i) => metrics.slice(i + 1).map((b) => {
      const c = correlate(a, b, resolve, opts);
      // The pair's own chance, on the count of periods its strength word is judged on; NaN where there is none, which counts as luck.
      let chance = NaN;
      // Stryker disable next-line ObjectLiteral,BooleanLiteral: the matrix replaces the strongest pair's footer and picture with its own, and shows no other pair's.
      const t = one(a, b, c, { link: (l) => { chance = pValueOfR(l.r, l.n); } });
      return { a, b, c, t, chance };
    }));
    const compared = looked.filter((p) => p.t.kind === "answer");
    const holds = holm(compared.map((p) => p.chance), LUCK_IN_A_MATRIX);
    // The bar of the hardest of the steps, so what a pair is said to be able to see is never more than it can among this many.
    const bar = tQuantile(1 - LUCK_IN_A_MATRIX / 2 / Math.max(1, compared.length), 1e7);
    const pairs: Pair[] = looked.map((p) => {
      const at = compared.indexOf(p);
      return { a: p.a, b: p.b, c: p.c, t: at < 0 || compared.length < 2 ? p.t : one(p.a, p.b, p.c, { among: { bar, holds: holds[at] } }) };
    });
    const answered = pairs.filter((p): p is Pair & { c: Extract<Correlation, { ok: true }> } => p.t.kind === "answer" && p.c.ok);
    if (answered.length === 0) return refusalTakeaway(method, [...new Set(pairs.map((p) => p.t.refusal!))].slice(0, 3));
    // The sentence is the closest of the pairs that stand out, and of all pairs where none does.
    const clear = answered.filter((p) => p.t.strength !== "cant-tell");
    const top = (clear.length > 0 ? clear : answered).reduce((best, p) => (Math.abs(p.c.r) > Math.abs(best.c.r) ? p : best));
    return {
      ...top.t,
      // The sentence, strength, basis, assumptions and notes are that pair's; the cautions are those of every pair, each naming its Metrics.
      cautions: [...new Set(answered.flatMap((p) => p.t.cautions))],
      ...(answered.length > 1 ? { notes: [...top.t.notes, sayIn("note-among", { n: answered.length }, ctx)] } : {}),
      footer: footerText(ctx),
      numbers: pairs.map((p) => ({
        label: listOf([p.a.name, p.b.name], ctx),
        text: p.c.ok && p.t.kind === "answer" ? `${sayIn("numbers-r", {}, ctx)} ${formatNumber(p.c.r, 2, ctx.style)}, ${p.t.strengthText}, ${p.t.basis}` : p.t.refusal!,
      })),
      // Every pair with its r and its word, as Show the numbers lists them; a pair that cannot be compared is an empty cell.
      ...(ctx.charts ? { chart: [{ kind: "grid" as const, labels: metrics.map((m) => m.name), cells: pairs.map((p) => ({ row: metrics.indexOf(p.a), col: metrics.indexOf(p.b), r: p.c.ok && p.t.kind === "answer" ? p.c.r : null, word: p.t.strengthText })) }] } : {}),
    };
  });
}
