// The gate of the paid Analyses (GLOSSARY: Analysis, Method, Feature Access, plan; spec 0116, "The rule" and "The gate"): which of the
// Method picker's sixteen questions are free and which twelve are included in the Business plan, and the one check a surface makes
// before it runs, saves, pins, offers or schedules a paid question. The list is data of the open core, so the picker can show a
// locked line; the run code of the twelve is what a License carries. "Where does each stand?" keeps its own rule (peer standing).
import { Forbidden, type Actor } from "./actor";
import { visibleMetricIds } from "./access";
import { FeatureUnavailable, assertFeature } from "./feature-access";
import { getMetrics } from "./workspace-data";

/** The four questions that are free for everyone, always: heading, Target, usual, moves with. */
export const FREE_ANALYSES = ["forecast", "reach-target", "usual", "correlation"] as const;

/** The twelve questions included in the Business plan (key `analyses_paid`); one list, read by the picker, the API and the tests. */
export const PAID_ANALYSES = ["change-point", "after-date", "bridge", "top-share", "pareto", "matrix", "rank", "partial", "lag", "moves", "needs", "what-if"] as const;

/** The id of a paid question. */
export type PaidAnalysisId = (typeof PAID_ANALYSES)[number];

/** Whether an entry id of the Method picker is one of the twelve paid questions. */
export function isPaidAnalysis(entryId: unknown): entryId is PaidAnalysisId {
  return typeof entryId === "string" && (PAID_ANALYSES as readonly string[]).includes(entryId);
}

/** What a person is told when a paid question is not in their plan: the same words on every surface (API, MCP, Workflow, picker). */
export const ANALYSIS_NOT_INCLUDED = "This question is included in the Business plan. Where is it heading?, Will we reach the Target?, What is usual for it? and Does A move with B? are free.";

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
