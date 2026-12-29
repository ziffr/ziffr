// Saved analyses and Analysis Recipes for a program or an assistant (GLOSSARY: Analysis, Analysis Recipe, Widget, Access Key;
// spec 0142). A saved analysis is a question its person kept in their own saved widgets; nobody else sees it. A Recipe is a View
// Design with steps of its own, which everyone in the Workspace may choose. Metrics are named by slug; one the creator cannot
// see is "not found", and an analysis over one is left out of the list. Only the question is answered, never a kept result.
import { visibleToPrograms } from "./access";
import { assertScope, creatorOf, Forbidden, Refused, type Actor, type KeyActor } from "./actor";
import { isAssistants, type AppearanceCall } from "./api-appearance";
import { auditedAsActor } from "./audit-log";
import { changeSavedAnalysis, deleteSavedWidget, saveToPool } from "./dashboards";
import { ANALYSIS_TEMPLATES } from "./metric-flow-gather";
import { savedWidgets } from "./page-data";
import { readRecipe, recipeMetricIds, type PinnedRecipe } from "./pinned-analysis";
import { addViewDesign, changeViewDesign, listViewDesigns, removeViewDesign } from "./view-designs";
import { widgetMetricIds } from "./widget-metrics";
import { getMetrics } from "./workspace-data";

/** A saved analysis as programs read it: `method`, `slots` and `settings` are what run_analysis takes; null for a kind that keeps no recipe. */
export type ApiSavedAnalysis = { id: number; name: string | null; view: string; method: string | null; slots: Record<string, string[]>; settings: Record<string, unknown>; metrics: string[] };

/** What a saved analysis asks. */
export type AnalysisQuestion = { method: string; slots: Record<string, string[]>; settings?: Record<string, unknown> };

/** The creator's saved analyses whose Metrics they all see. */
async function mine(person: Actor): Promise<ApiSavedAnalysis[]> {
  const metrics = await getMetrics(person.workspaceId);
  const seen = await visibleToPrograms(person.workspaceId, person.personId, metrics);
  const slugs = new Map(metrics.filter((m) => seen.has(m.id)).map((m) => [m.id, m.slug]));
  return (await savedWidgets(person)).filter((w) => ANALYSIS_TEMPLATES.includes(w.template)).flatMap((w) => {
    const recipe = readRecipe((w.settings as { analysis?: unknown } | null)?.analysis);
    const used = [...new Set([...widgetMetricIds(w.metric_ids ?? [], w.settings), ...(recipe ? recipeMetricIds(recipe) : [])])];
    if (!used.every((id) => slugs.has(id))) return [];
    return [{ id: w.id, name: w.title ?? null, view: w.template, method: recipe?.entry ?? null, slots: recipe ? Object.fromEntries(Object.entries(recipe.slots).map(([slot, ids]) => [slot, ids.map((i) => slugs.get(i)!)])) : {}, settings: (recipe?.settings ?? {}) as Record<string, unknown>, metrics: used.map((id) => slugs.get(id)!) }];
  });
}

/** The recipe a program's question stands for, or a refusal. Also what a pinned analysis's settings take (api-widgets.ts). */
export async function recipeOf(person: Actor, q: AnalysisQuestion): Promise<PinnedRecipe> {
  const metrics = await getMetrics(person.workspaceId);
  const seen = await visibleToPrograms(person.workspaceId, person.personId, metrics);
  const id = (slug: string) => {
    const m = metrics.find((x) => x.slug === slug);
    if (!m || !seen.has(m.id)) throw new Forbidden();
    return m.id;
  };
  const recipe = readRecipe({ entry: q.method, slots: Object.fromEntries(Object.entries(q.slots).map(([slot, list]) => [slot, list.map(id)])), settings: q.settings });
  if (!recipe) throw new Refused("That is not an analysis that can be saved. Ask list_analyses for the Methods, their Slots and settings.");
  return recipe;
}

/** Lists the creator's saved analyses. */
export async function listSavedAnalysesWithKey(actor: KeyActor): Promise<ApiSavedAnalysis[]> {
  assertScope(actor, "metrics:read");
  return mine(creatorOf(actor));
}

function writer(actor: KeyActor): Actor {
  assertScope(actor, "analyses:write");
  return creatorOf(actor);
}

/** Saves an analysis for the key's creator. */
export async function saveAnalysisWithKey(actor: KeyActor, input: AnalysisQuestion & { name: string }): Promise<{ id: number }> {
  const person = writer(actor);
  const recipe = await recipeOf(person, input);
  return auditedAsActor(actor, async () => ({ id: await saveToPool(person, { type: "spec", template: "analysis", metricIds: recipeMetricIds(recipe), settings: { analysis: recipe } }, input.name) }));
}

/** Changes a saved analysis's name, its question or both. */
export async function changeSavedAnalysisWithKey(actor: KeyActor, id: number, input: { name?: string } & Partial<AnalysisQuestion>): Promise<{ id: number }> {
  const person = writer(actor);
  // One the list leaves out is not found here either.
  const now = (await mine(person)).find((a) => a.id === id);
  if (!now) throw new Forbidden();
  if (!now.method) throw new Refused("This kind of saved analysis is changed in Ziffr.");
  const recipe = await recipeOf(person, { method: input.method ?? now.method, slots: input.slots ?? now.slots, settings: input.settings ?? now.settings });
  await auditedAsActor(actor, () => changeSavedAnalysis(person, id, { name: input.name ?? now.name, recipe }));
  return { id };
}

/** Deletes a saved analysis; widgets placed from it on a dashboard stay. */
export async function deleteSavedAnalysisWithKey(actor: KeyActor, id: number): Promise<void> {
  const person = writer(actor);
  if (!(await mine(person)).some((a) => a.id === id)) throw new Forbidden();
  await auditedAsActor(actor, () => deleteSavedWidget(person, id));
}

/** The Workspace's Analysis Recipes with their View Design files. Guests have none. */
export async function listRecipesWithKey(actor: KeyActor): Promise<{ id: number; name: string; file: unknown }[]> {
  assertScope(actor, "dashboards:read");
  const person = creatorOf(actor);
  return (await listViewDesigns(person)).filter((d) => d.body.analysis).map((d) => ({ id: d.id, name: d.name, file: d.body }));
}

/** Adds a Recipe from its View Design file, or for a program changes the Recipe of that name (Owners and Admins). Recipes keep no Versions, so an assistant never writes over one. */
export async function saveRecipeWithKey(actor: KeyActor, file: unknown, call: AppearanceCall = {}): Promise<{ id: number; created: boolean }> {
  const person = writer(actor);
  if (person.role !== "owner" && person.role !== "admin") throw new Forbidden("Only Owners and Admins add Analysis Recipes.");
  if (!(file as { analysis?: unknown } | null)?.analysis) throw new Refused("This file holds no Analysis Recipe (an \"analysis\" block). Save a View Design without one under view-designs.");
  const name = String((file as { name?: unknown }).name ?? "").trim().toLowerCase();
  const same = (await listViewDesigns(person)).find((d) => d.name.trim().toLowerCase() === name);
  if (same && !same.body.analysis) throw new Refused("A View Design that is not a Recipe already has that name. Use another name.");
  if (same && (await isAssistants(actor, call))) throw new Refused("A Recipe with that name exists, and an assistant does not change one. Use another name, or change it in Ziffr.");
  return auditedAsActor(actor, async () => {
    const res = same ? await changeViewDesign(person, same.id, JSON.stringify(file)) : await addViewDesign(person, JSON.stringify(file));
    if (!res.ok) throw new Refused(`The file was not accepted: ${res.problems.slice(0, 5).map((p) => p.message).join(" ")}`);
    return { id: res.id, created: !same };
  });
}

/** Removes a Recipe (Owners and Admins, programs only: it cannot be brought back). Widgets made with it keep their copy. */
export async function deleteRecipeWithKey(actor: KeyActor, id: number, call: AppearanceCall = {}): Promise<void> {
  const person = writer(actor);
  if (await isAssistants(actor, call)) throw new Refused("An assistant does not remove an Analysis Recipe. Do that in Ziffr.");
  if (!(await listViewDesigns(person)).some((d) => d.id === id && d.body.analysis)) throw new Forbidden();
  await auditedAsActor(actor, () => removeViewDesign(person, id));
}
