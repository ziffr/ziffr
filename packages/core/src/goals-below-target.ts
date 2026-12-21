// Below target, the read for a person (GLOSSARY: Below target, Goal, Rating; spec 0124 section 5). It starts from exactly the Ratings the actor sees
// (seenRatingsWithAnswers, the one read of every widget of many Ratings), so a Rating they may not see leaves no name, no row and no count, "no Target" included.
// Only the facts the widget draws go back; the judging is pure (goals-below-target-rollup.ts).
import type { Actor } from "./actor";
import { seenRatingsWithAnswers, type GoalsRead } from "./goals-overview";
import { rollUpBelowTarget, type BelowTargetFacts } from "./goals-below-target-rollup";
import { MANY_RATINGS_MAX } from "./rating-widget-kinds";
import type { WidgetSettings } from "./types";

/** Below target for this actor: `ratingSource: "all"` or the chosen `metricIds`, as for the Goals overview (same rules, same cap on ids). */
export async function goalsBelowTarget(actor: Actor, pick: { metricIds?: unknown; ratingSource?: WidgetSettings["ratingSource"] | unknown }, read?: GoalsRead): Promise<BelowTargetFacts> {
  const { seen, series } = await seenRatingsWithAnswers(actor, pick, read);
  return rollUpBelowTarget(seen, series, 0, MANY_RATINGS_MAX);
}
