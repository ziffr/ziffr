// Where a paid Analysis is saved, pinned, offered, put in a Workflow or a Recipe (GLOSSARY: Analysis, Analysis Recipe, Pin, Widget, Offer,
// Workflow, Feature Access, plan; spec 0116, "The gate" table and decision 1). The check `assertAnalysisAllowed` is made here for every
// place that keeps or runs a question, so that a refusal is in words, makes nothing, and shows nothing about a Metric the person may not
// see. WHO MAY SAVE OR OFFER WHAT is decided by these checks: pass every Metric id a question names (all Slots), and the person must see
// each one before the plan is looked at ("not available" wins over the plan sentence, so the plan message never shows a Metric exists).
// A result that was saved while the plan allowed it is never re-checked on reading: it is shown dated and not worked out again (see
// `keptResult` and the pinned analysis's body); it runs again when the plan returns.
import { Forbidden, Refused, type Actor } from "./actor";
import { ANALYSIS_METRIC_NOT_AVAILABLE, assertAnalysisAllowed } from "./analyses-gate";
import { isPaidAnalysis, RECIPES_NOT_INCLUDED } from "./analyses-list";
export { RECIPES_NOT_INCLUDED, RECIPES_NOT_RUNNING } from "./analyses-list";
import { FeatureUnavailable, assertFeature } from "./feature-access";
import { workspaceToday } from "./workspace-clock";
import { getMetrics } from "./workspace-data";
import { entryOf } from "./method-picker";
import { recipeMetricIds, STANDING_ENTRY, type KeptResult, type PinnedRecipe } from "./pinned-analysis";

/** Thrown when the plan has no Analysis Recipes; a FeatureUnavailable (403) with the plan sentence for Recipes. */
export class RecipesNotIncluded extends FeatureUnavailable {
  constructor() {
    super("analysis_recipes");
    this.message = RECIPES_NOT_INCLUDED;
    this.name = "RecipesNotIncluded";
  }
}

/** Checks that this Workspace's plan has Analysis Recipes (`analysis_recipes`), before one is added, run or brought in. */
export async function assertRecipesAllowed(actor: Actor): Promise<void> {
  try {
    await assertFeature(actor, "analysis_recipes");
  } catch (e) {
    if (e instanceof FeatureUnavailable) throw new RecipesNotIncluded();
    throw e;
  }
}

/** Checks a pinned analysis before it is saved as a Widget (the Pin and "save as widget" are one path): the question and EVERY Metric in
 * its Slots (held, drivers, others, peers) are passed to the gate, so a Metric the person may not see answers "not available" before any
 * plan sentence. "Where does each stand?" keeps its own rule (peer standing): only its Metrics are checked here. `alsoNamed` are the
 * widget's own Metric ids, passed too so none is left out. Nothing is made when this throws. */
export async function assertPinAllowed(actor: Actor, recipe: PinnedRecipe, alsoNamed: readonly number[] = []): Promise<void> {
  const all = [...new Set([...recipeMetricIds(recipe), ...alsoNamed])];
  // Sight first, for every id (own or Offered): a hidden Metric and one that does not exist then answer alike, before any plan sentence.
  const { assertSeesMetricsOrOffered } = await import("./offered-dashboards"); // dynamic: avoids a load cycle with the dashboards
  await assertSeesMetricsOrOffered(actor, all).catch((e) => { throw e instanceof Forbidden ? new Forbidden(ANALYSIS_METRIC_NOT_AVAILABLE) : e; });
  // An Offered Metric belongs to another Workspace: its sight is the Offer's own check, made where the widget is
  // placed. Every Metric of this Workspace goes to the gate, so a hidden one answers "not available" before any plan sentence.
  const own = new Set((await getMetrics(actor.workspaceId)).map((m) => m.id));
  const ids = all.filter((i) => own.has(i));
  // The standing is a free-form pick of peers with its own plan rule: here it is asked only for sight of its Metrics (a free question id).
  await assertAnalysisAllowed(actor, recipe.entry === STANDING_ENTRY ? "usual" : recipe.entry, ids);
}

/** The result to keep with a pin: the Takeaway as worked out now for the person saving it, dated, only for a paid question over this
 * Workspace's own Metrics (a result over an Offered Metric is never copied: it would be a second store with an audience of its own).
 * Null when there is nothing to keep or the run gave none; the pin is still made. */
export async function keptResult(actor: Actor, recipe: PinnedRecipe, offered: boolean): Promise<KeptResult | null> {
  if (offered || recipe.entry === STANDING_ENTRY || !isPaidAnalysis(recipe.entry)) return null;
  const { runPicker } = await import("./analysis-picker"); // dynamic: the picker reads the dashboards this module serves
  const run = await runPicker(actor, { entry: recipe.entry, slots: recipe.slots, settings: recipe.settings });
  return run.ok ? { on: await workspaceToday(actor.workspaceId), takeaway: run.takeaway, by: actor.personId } : null;
}

/** One step of a Workflow or an Analysis Recipe that asks a question of the Methods. */
export type AnalysisStep = { /** The Method picker's entry id. */ entry: string; /** Every Metric the step names. */ metricIds: readonly number[]; /** True for a step of an Analysis Recipe, which needs `analysis_recipes` too. */ recipe?: boolean };

/** What a run of steps gave: the results of the steps that ran, and where and why it stopped (the sentence names the question). */
export type StepsRun<T> = { results: T[]; stopped: null | { at: number; question: string; message: string } };

/** Runs steps in order and stops at the first one the plan or the person's sight does not allow, keeping the results of the steps before it.
 * The refusal is the same sentence as everywhere (the plan sentence, the Recipes sentence or the Metric one), and `question` names the step's
 * question. A step that fails for another reason throws as before. */
export async function runAnalysisSteps<T>(actor: Actor, steps: readonly AnalysisStep[], runStep: (step: AnalysisStep, index: number) => Promise<T>): Promise<StepsRun<T>> {
  const results: T[] = [];
  for (const [at, step] of steps.entries()) {
    try {
      if (step.recipe) await assertRecipesAllowed(actor);
      await assertAnalysisAllowed(actor, step.entry, step.metricIds);
    } catch (e) {
      if (e instanceof Forbidden || e instanceof Refused) return { results, stopped: { at, question: entryOf(step.entry)?.name ?? "This question", message: e.message } };
      throw e;
    }
    results.push(await runStep(step, at));
  }
  return { results, stopped: null };
}
