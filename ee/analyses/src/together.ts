// The questions about how numbers relate (GLOSSARY: Analysis, Method, Takeaway; spec 0116, ticket 5, part 2): pareto, matrix, rank and
// partial. Each runner reads the Metrics the person may see, as the open core hands them over, and writes the Takeaway of its Method;
// the statistics and the wording of the Takeaway stay in the open Methods library.
import { compared, one, pairOn, shareOf, type Runner } from "@ziffr/core/method-picker-run";
import { resolverFrom } from "@ziffr/core/display-periods";
import { paretoTakeaway } from "@ziffr/core/methods/concentration";
import { partialTakeaway } from "@ziffr/core/methods/partial-correlation";
import { spearmanTakeaway } from "@ziffr/core/methods/spearman";
import { matrixTakeaway } from "@ziffr/core/takeaways/matrix-takeaway";

/** The run code of the four questions about how numbers relate, by entry id. */
export const TOGETHER_RUNNERS = {
  /** Which few rows make up most of it?: the Pareto rows. */
  pareto: (w, p) => shareOf("numbers-method-pareto", w, p, (name, rows) => paretoTakeaway(name, rows, w.ctx)),
  /** How do these Metrics move together?: every pair, worded as the Correlation is. */
  matrix: (w, p) => matrixTakeaway(p.slots.metrics, resolverFrom(w.metrics, w.series, w), { yearStart: w.yearStart, today: w.today }, w.ctx),
  /** Rank correlation, for skewed values. */
  rank: (w, p) => compared("numbers-method-spearman", w, [one(p, "first"), one(p, "second")], (span, [a, b]) => {
    const pair = pairOn(a, b, span);
    return spearmanTakeaway(one(p, "first").name, one(p, "second").name, pair.a, pair.b, span, pair.basis, w.ctx, [one(p, "first"), one(p, "second")]);
  }),
  /** Partial correlation with the Metrics held the same. */
  partial: (w, p) => compared("numbers-method-partial", w, [one(p, "first"), one(p, "second"), ...p.slots.held], (span, [a, b, ...held]) =>
    partialTakeaway({ a: one(p, "first").name, b: one(p, "second").name, held: p.slots.held.map((m) => m.name) }, a, b, held, span, w.ctx, [one(p, "first"), one(p, "second")])),
} satisfies Record<string, Runner>;
