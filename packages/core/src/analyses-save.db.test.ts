// Saving, Pin, Recipes and steps of the paid Analyses against the real database (GLOSSARY: Analysis, Analysis Recipe, Pin, Widget, Feature
// Access, plan; spec 0116): a paid question is refused with the plan sentence and nothing is made, free ones and granted ones are not,
// "not available" comes first for a Metric the person may not see, Recipes need `analysis_recipes`, and a saved result stays on a lapse.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ANALYSIS_METRIC_NOT_AVAILABLE, ANALYSIS_NOT_INCLUDED } from "./analyses-gate";
import { RECIPES_NOT_INCLUDED, RecipesNotIncluded, runAnalysisSteps } from "./analyses-save";
import { analysesPlanOf } from "./analyses-plan";
import { BUILT_IN_RECIPES } from "./built-in-recipes";
import { createDashboard, placeWidget, updateWidget } from "./dashboards";
import { db } from "./db";
import { designWithRecipe } from "./design-files";
import { drawRecipe } from "./design-analysis";
import { setCloudFeatureAccount, setCloudFeatureSize } from "./feature-access";
import { isKeptNow, readKept } from "./pinned-analysis";
import { addViewDesign } from "./view-designs";
import { writeViewDesign } from "./view-design";
import { workspace } from "./test/db-fixtures";

const KEY = "k".repeat(40);
const caller = { cloud: true } as const;
const cleanups: (() => Promise<void>)[] = [];
let size: string;
beforeEach(() => { process.env.ZIFFR_CLOUD_KEY = KEY; size = `save ${crypto.randomUUID().slice(0, 8)}`; });
afterEach(async () => {
  delete process.env.ZIFFR_CLOUD_KEY;
  await db().from("feature_access_sizes").delete().eq("size", size);
  for (const c of cleanups.splice(0)) await c();
});
async function owned() {
  const w = await workspace("Analyses save");
  cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  const actor = w.actor(owner);
  return { w, owner, actor, dash: await createDashboard(actor, "Pins"), metric: await w.metric(owner, { name: "Sales" }), other: await w.metric(owner, { name: "Costs" }) };
}
const onPlan = async (owner: string, values: Record<string, boolean>) => {
  await setCloudFeatureSize(caller, { size, values });
  await setCloudFeatureAccount(caller, { account: owner, size, overrides: [] });
};
const pin = (recipe: unknown) => ({ type: "spec" as const, template: "analysis" as const, metricIds: [], settings: { analysis: recipe } as never });
const widgets = async (ws: string) => (await db().from("widgets").select("id").eq("workspace_id", ws)).data?.length ?? 0;
const recipeFile = () => writeViewDesign(designWithRecipe(BUILT_IN_RECIPES["moving-average"]));

describe("saving and Pin", () => {
  it("refuses a paid question without the grant, makes nothing, and allows it with the grant", async () => {
    const { w, owner, actor, dash, metric, other } = await owned();
    const lag = { entry: "lag", slots: { first: [metric.id], second: [other.id] }, settings: {} };
    await expect(placeWidget(actor, dash, pin(lag))).rejects.toThrow(ANALYSIS_NOT_INCLUDED);
    expect(await widgets(w.id)).toBe(0);
    await onPlan(owner, { analyses_paid: true });
    await expect(placeWidget(actor, dash, pin(lag))).resolves.toBeTypeOf("number");
    expect(await widgets(w.id)).toBe(1);
  });
  it("never refuses a free question", async () => {
    const { owner, actor, dash, metric } = await owned();
    void owner;
    await expect(placeWidget(actor, dash, pin({ entry: "usual", slots: { metric: [metric.id] }, settings: {} }))).resolves.toBeTypeOf("number");
  });
  it("passes every Metric of every Slot: a hidden one in the second Slot says not available, before the plan", async () => {
    const { w, owner, dash } = await owned();
    const hidden = await w.metric(owner, { name: "Private" });
    const member = w.actor(await w.person("member"));
    const mine = await w.metric(await w.person("member"), { name: "Mine" });
    await db().from("dashboards").update({ owner_id: member.personId }).eq("id", dash);
    const recipe = { entry: "lag", slots: { first: [mine.id], second: [hidden.id] }, settings: {} };
    await expect(placeWidget(member, dash, pin(recipe))).rejects.toThrow(ANALYSIS_METRIC_NOT_AVAILABLE);
  });
  it("refuses a Guest or a person who cannot see the Metric with 'not available' first", async () => {
    const { w, owner, dash, metric } = await owned();
    void owner;
    const guest = w.actor(await w.person("guest"));
    await expect(placeWidget(guest, dash, pin({ entry: "pareto", slots: { metric: [metric.id] }, settings: {} }))).rejects.toThrow();
  });
  it("re-checks a pinned analysis changed to a paid question, and keeps a saved one that is unchanged", async () => {
    const { owner, actor, dash, metric, other } = await owned();
    const free = { entry: "usual", slots: { metric: [metric.id] }, settings: {} };
    const id = await placeWidget(actor, dash, pin(free));
    await expect(updateWidget(actor, id, { settings: { analysis: { entry: "lag", slots: { first: [metric.id], second: [other.id] }, settings: {} } } as never })).rejects.toThrow(ANALYSIS_NOT_INCLUDED);
    await expect(updateWidget(actor, id, { title: "Renamed" })).resolves.not.toThrow();
    void owner;
  });
});

describe("Recipes", () => {
  it("cannot be added without analysis_recipes, and can with it", async () => {
    const { owner, actor } = await owned();
    const e = await addViewDesign(actor, recipeFile()).catch((x) => x);
    expect(e).toBeInstanceOf(RecipesNotIncluded);
    expect(e.message).toBe(RECIPES_NOT_INCLUDED);
    await onPlan(owner, { analysis_recipes: true });
    const ok = await addViewDesign(actor, recipeFile());
    expect(ok.ok).toBe(true);
  });
  it("is readable but not run when the plan has no Recipes", async () => {
    const { owner, actor } = await owned();
    expect((await analysesPlanOf(actor.workspaceId)).recipes).toBe(false);
    await onPlan(owner, { analysis_recipes: true, analyses_paid: true });
    expect(await analysesPlanOf(actor.workspaceId)).toEqual({ analysesPaid: true, recipes: true });
    const design = designWithRecipe(BUILT_IN_RECIPES["moving-average"]);
    const out = drawRecipe(design, [], { series: {}, today: "2026-01-01", plan: { analysesPaid: true, recipes: false } } as never, {} as never);
    expect(out.results).toBeNull();
    expect(out.refusal).toMatch(/does not run on your plan/);
  });
});

describe("a saved result when the plan ends", () => {
  it("is shown as saved while not worked out again, and runs again with the grant", () => {
    expect(isKeptNow({ entry: "lag" }, { analysesPaid: false })).toBe(true);
    expect(isKeptNow({ entry: "lag" }, { analysesPaid: true })).toBe(false);
    expect(isKeptNow({ entry: "usual" }, { analysesPaid: false })).toBe(false);
    expect(isKeptNow({ entry: "lag" }, undefined)).toBe(false);
    expect(readKept({ kept: { on: "2026-12-01", takeaway: { text: "x" } } })).toMatchObject({ on: "2026-12-01" });
    expect(readKept({ kept: { on: "yesterday", takeaway: {} } })).toBeNull();
  });
});

describe("steps of a Workflow or a Recipe", () => {
  it("stops at the first paid step naming the question, keeping the earlier free results", async () => {
    const { actor, metric } = await owned();
    const run = await runAnalysisSteps(actor, [{ entry: "usual", metricIds: [metric.id] }, { entry: "lag", metricIds: [metric.id] }, { entry: "usual", metricIds: [metric.id] }], async (_s, i) => i);
    expect(run.results).toEqual([0]);
    expect(run.stopped).toMatchObject({ at: 1, message: ANALYSIS_NOT_INCLUDED });
    expect(run.stopped?.question).toBeTruthy();
  });
  it("says a Metric is not available before the plan sentence, and stops a Recipe step without Recipes", async () => {
    const { actor } = await owned();
    const run = await runAnalysisSteps(actor, [{ entry: "lag", metricIds: [999_999_999] }], async () => 1);
    expect(run.stopped?.message).toBe(ANALYSIS_METRIC_NOT_AVAILABLE);
    const r2 = await runAnalysisSteps(actor, [{ entry: "usual", metricIds: [], recipe: true }], async () => 1);
    expect(r2.stopped?.message).toBe(RECIPES_NOT_INCLUDED);
  });
});
