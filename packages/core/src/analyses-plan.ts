// What a Workspace's plan gives of the Analyses (GLOSSARY: Analysis, Analysis Recipe, Feature Access, plan; spec 0116): the two
// answers a screen needs to draw a result that was saved while the plan allowed it, or to leave it undrawn. Nothing about any person.
import type { Actor } from "./actor";
import { featureAccess } from "./feature-access";

/** What the Workspace's plan includes: all sixteen questions (`analyses_paid`), the four everyday ones (`analysesBasic`: either key) and Analysis Recipes (`analysis_recipes`). */
export type AnalysesPlan = { analysesPaid: boolean; analysesBasic: boolean; recipes: boolean; goals: boolean };

/** What the plan of this Workspace's account includes now. It answers for the Workspace, so it is the same for every viewer and is safe to
 * send to a browser or a View Link; it is read from the Workspace id only, so a View Link's frozen data can carry it too. */
export async function analysesPlanOf(workspaceId: string): Promise<AnalysesPlan> {
  const who = { workspaceId } as Actor; // featureAccess reads the Workspace only
  const [paid, basic, recipes, goals] = await Promise.all([featureAccess(who, "analyses_paid"), featureAccess(who, "analyses_basic"), featureAccess(who, "analysis_recipes"), featureAccess(who, "goals_ratings")]);
  const on = (v: boolean | number | null) => v !== false && v !== 0; // null is "no limit"
  return { analysesPaid: on(paid.value), analysesBasic: on(basic.value) || on(paid.value), recipes: on(recipes.value), goals: on(goals.value) };
}
