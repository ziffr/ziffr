// The gate of the paid Analyses (GLOSSARY: Analysis, Method, Feature Access, plan; spec 0116, "The rule" and "The gate"): which of the
// Method picker's sixteen questions are free and which twelve are included in the Business plan, and the one check a surface makes
// before it runs, saves, pins, offers or schedules a paid question. The list is data of the open core, so the picker can show a
// locked line; the run code of the twelve is what a License carries. "Where does each stand?" keeps its own rule (peer standing).
import { Forbidden, Refused, type Actor } from "./actor";
import { visibleMetricIds } from "./access";
import { FeatureUnavailable, assertFeature } from "./feature-access";
import { getMetrics } from "./workspace-data";

export { FREE_ANALYSES, PAID_ANALYSES, isPaidAnalysis, ANALYSIS_NOT_INCLUDED, type PaidAnalysisId } from "./analyses-list";
import { FREE_ANALYSES, isPaidAnalysis, ANALYSIS_NOT_INCLUDED } from "./analyses-list";

/** What a person is told when a Metric is not theirs to see; it never says whether the Metric exists. Same words as the picker's. */
export const ANALYSIS_METRIC_NOT_AVAILABLE = "One of those Metrics is not available to you.";

/** Thrown when the plan does not include a paid question; a FeatureUnavailable, so surfaces answer it as before (403), with the plan sentence. */
export class AnalysisNotIncluded extends FeatureUnavailable {
  constructor() {
    super("analyses_paid");
    this.message = ANALYSIS_NOT_INCLUDED;
    this.name = "AnalysisNotIncluded";
  }
}

/** Checks that this person may run, save, pin or offer this question. Order: first the Metrics (pass `metricIds` where the question
 * names any: one the person may not see answers "not available", never a plan sentence, so the plan message can not show that a
 * Metric exists); then the plan (a free id passes at once; a paid one needs `analyses_paid` of the Workspace's account). An id that
 * is no entry is refused as not included. Never call it for reading a result that was saved while the plan allowed it. */
export async function assertAnalysisAllowed(actor: Actor, entryId: string, metricIds: readonly number[] = []): Promise<void> {
  if (metricIds.length > 0) {
    const metrics = await getMetrics(actor.workspaceId);
    const seen = await visibleMetricIds(actor.workspaceId, actor.personId, metrics);
    const live = new Set(metrics.filter((m) => seen.has(m.id) && !m.archived_at).map((m) => m.id));
    if (!metricIds.every((i) => live.has(i))) throw new Forbidden(ANALYSIS_METRIC_NOT_AVAILABLE);
    // Only after the visibility check, so a Metric one may not see is never named: an Analysis works on figures, a Rating's values are Steps (spec 0122).
    if (metrics.some((m) => metricIds.includes(m.id) && m.kind === "rating")) throw new Refused("An Analysis works on figures. A Rating's values are Steps, so it takes none.");
  }
  if ((FREE_ANALYSES as readonly string[]).includes(entryId)) return;
  if (!isPaidAnalysis(entryId)) throw new AnalysisNotIncluded();
  try {
    await assertFeature(actor, "analyses_paid");
  } catch (e) {
    if (e instanceof FeatureUnavailable) throw new AnalysisNotIncluded();
    throw e;
  }
}
