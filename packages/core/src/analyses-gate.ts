// The gate of the Analyses (GLOSSARY: Analysis, Method, Feature Access, plan; spec 0116, "The rule" and "The gate"): which plan includes
// each of the Method picker's sixteen questions (four everyday ones from Team, all sixteen on Business and in the Trial), and the one check a surface makes
// before it runs, saves, pins, offers or schedules a question. The list is data of the open core, so the picker can leave a
// question out; the run code of the twelve is what a License carries. "Where does each stand?" has its own check (peer standing), which needs `analyses_paid` too.
import { RATING_NOT_ANALYSED } from "./rating-scale";
import { Forbidden, Refused, type Actor } from "./actor";
import { visibleMetricIds } from "./access";
import { FeatureUnavailable, assertFeature } from "./feature-access";
import { getMetrics } from "./workspace-data";

export { EVERYDAY_ANALYSES, PAID_ANALYSES, TEMPLATE_QUESTION, isPaidAnalysis, isAnalysisQuestion, planIncludesAnalysis, ANALYSIS_NOT_INCLUDED, type PaidAnalysisId } from "./analyses-list";
import { EVERYDAY_ANALYSES, isPaidAnalysis, ANALYSIS_NOT_INCLUDED } from "./analyses-list";

/** What a person is told when a Metric is not theirs to see; it never says whether the Metric exists. Same words as the picker's. */
export const ANALYSIS_METRIC_NOT_AVAILABLE = "One of those Metrics is not available to you.";

/** Thrown when the plan does not include a question; a FeatureUnavailable, so surfaces answer it as before (403), with the plan sentence. */
export class AnalysisNotIncluded extends FeatureUnavailable {
  constructor(key: "analyses_paid" | "analyses_basic" = "analyses_paid") {
    super(key);
    this.message = ANALYSIS_NOT_INCLUDED;
    this.name = "AnalysisNotIncluded";
  }
}

/** Checks that this person may run, save, pin or offer this question. Order: first the Metrics (pass `metricIds` where the question
 * names any: one the person may not see answers "not available", never a plan sentence, so the plan message can not show that a
 * Metric exists); then the plan (an everyday question needs `analyses_basic` or `analyses_paid` of the Workspace's account, any other `analyses_paid`). An id that
 * is no entry is refused as not included. Never call it for reading a result that was saved while the plan allowed it. */
export async function assertAnalysisAllowed(actor: Actor, entryId: string, metricIds: readonly number[] = []): Promise<void> {
  if (metricIds.length > 0) {
    const metrics = await getMetrics(actor.workspaceId);
    const seen = await visibleMetricIds(actor.workspaceId, actor.personId, metrics);
    const live = new Set(metrics.filter((m) => seen.has(m.id) && !m.archived_at).map((m) => m.id));
    if (!metricIds.every((i) => live.has(i))) throw new Forbidden(ANALYSIS_METRIC_NOT_AVAILABLE);
    // Only after the visibility check, so a Metric one may not see is never named: an Analysis works on figures, a Rating's values are Steps (spec 0122).
    if (metrics.some((m) => metricIds.includes(m.id) && m.kind === "rating")) throw new Refused(RATING_NOT_ANALYSED);
  }
  const everyday = (EVERYDAY_ANALYSES as readonly string[]).includes(entryId);
  if (!everyday && !isPaidAnalysis(entryId)) throw new AnalysisNotIncluded();
  // `analyses_paid` gives the four everyday questions too, so Business and older grants keep them before `analyses_basic` is pushed.
  if (await has(actor, "analyses_paid")) return;
  if (everyday && (await has(actor, "analyses_basic"))) return;
  throw new AnalysisNotIncluded(everyday ? "analyses_basic" : "analyses_paid");
}

/** Checks that the plan includes every one of these questions (what a View Design or a Widget asks when drawn, analyses-design.ts).
 * Call it after the sight check. */
export async function assertQuestionsAllowed(actor: Actor, questions: readonly string[]): Promise<void> {
  for (const q of questions) await assertAnalysisAllowed(actor, q);
}

// Whether the plan has a flag key; any failure other than the plan's own refusal is thrown on.
async function has(actor: Actor, key: "analyses_paid" | "analyses_basic"): Promise<boolean> {
  try {
    await assertFeature(actor, key);
    return true;
  } catch (e) {
    if (e instanceof FeatureUnavailable) return false;
    throw e;
  }
}
