// The last four questions (GLOSSARY: Analysis, Method, Takeaway; spec 0116, ticket 5, part 3): lag, moves, needs and what-if. Each runner
// reads the Metrics the person may see, as the open core hands them over, and writes the Takeaway or Recipe of its Method; the statistics
// and the wording of the Takeaway stay in the open Methods library.
import { compared, driversOf, one, pairOn, type Runner } from "@ziffr/core/method-picker-run";
import { resolverFrom } from "@ziffr/core/display-periods";
import { laggedTakeaway } from "@ziffr/core/methods/lagged-correlation";
import { whatMoves, whatNeeds } from "@ziffr/core/takeaways/fit-takeaway";
import { whatIfRecipe } from "@ziffr/core/takeaways/what-if-takeaway";

/** The run code of the last four questions, by entry id. */
export const REST_RUNNERS = {
  /** Lagged correlation: which delay fits best. */
  lag: (w, p) => compared("numbers-method-lag", w, [one(p, "first"), one(p, "second")], (span, [a, b]) => {
    const pair = pairOn(a, b, span);
    return laggedTakeaway(one(p, "first").name, one(p, "second").name, pair.a, pair.b, span, pair.basis, w.ctx);
  }),
  /** What moves B?: the multiple fit, as its Recipe. */
  moves: (w, p) => whatMoves(one(p, "metric"), driversOf(p), resolverFrom(w.metrics, w.series, w), { yearStart: w.yearStart, ctx: w.ctx }),
  /** What if A changes?: the what-if chain over the Metrics chosen, as its Recipe. */
  "what-if": (w, p) => whatIfRecipe(one(p, "metric"), "by" in p.settings ? { by: p.settings.by as number } : { percent: p.settings.percent as number }, p.slots.others, resolverFrom(w.metrics, w.series, w), { yearStart: w.yearStart, ctx: w.ctx }),
  /** What does B need?: the fit turned round, as its Recipe. */
  needs: (w, p) => whatNeeds(one(p, "metric"), driversOf(p), p.settings.goal as number, resolverFrom(w.metrics, w.series, w), { yearStart: w.yearStart, ctx: w.ctx }),
} satisfies Record<string, Runner>;
