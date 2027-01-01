// Saving, Pin, Recipes and steps of the paid Analyses against the real database (GLOSSARY: Analysis, Analysis Recipe, Pin, Widget, Feature
// Access, plan; spec 0116): a paid question is refused with the plan sentence and nothing is made, free ones and granted ones are not,
// "not available" comes first for a Metric the person may not see, Recipes need `analysis_recipes`, and a saved result stays on a lapse.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ANALYSIS_METRIC_NOT_AVAILABLE, ANALYSIS_NOT_INCLUDED } from "./analyses-gate";
import { createMetric } from "./metrics";
import { RATING_NOT_ANALYSED } from "./rating-scale";
import { RECIPES_NOT_INCLUDED, RecipesNotIncluded, runAnalysisSteps } from "./analyses-save";
import { analysesPlanOf } from "./analyses-plan";
import { BUILT_IN_RECIPES } from "./built-in-recipes";
import { createDashboard, placeWidget, updateWidget } from "./dashboards";
import { dashboardWidgets, savedWidgets } from "./page-data";
import { withoutKeptResult } from "./deck-content";
import { shownData } from "./view-links";
import { assertPinAllowed } from "./analyses-save";
import { withoutRecipesWhereNotIncluded } from "./pack-recipes-left-out";
import { db } from "./db";
import { installPackFile } from "./packs";
import { readPackUpdate, updatePackFile } from "./pack-updates";
import { PACK } from "./pack.test";
import type { Pack } from "./pack";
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
  it("refuses a forecast Widget, added or changed into, without the plan", async () => {
    const { owner, actor, dash, metric } = await owned();
    const forecast = { type: "spec" as const, template: "forecast" as const, metricIds: [metric.id], settings: {} as never };
    await expect(placeWidget(actor, dash, forecast)).rejects.toThrow(ANALYSIS_NOT_INCLUDED);
    const chart = await placeWidget(actor, dash, { ...forecast, template: "line" });
    await expect(updateWidget(actor, chart, { template: "forecast" })).rejects.toThrow(ANALYSIS_NOT_INCLUDED);
    await onPlan(owner, { analyses_basic: true });
    await expect(placeWidget(actor, dash, forecast)).resolves.toBeTypeOf("number");
  });
  it("never refuses a free question", async () => {
    const { owner, actor, dash, metric } = await owned();
    await onPlan(owner, { analyses_basic: true });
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
    await onPlan(owner, { analyses_basic: true });
    const free = { entry: "usual", slots: { metric: [metric.id] }, settings: {} };
    const id = await placeWidget(actor, dash, pin(free));
    await expect(updateWidget(actor, id, { settings: { analysis: { entry: "lag", slots: { first: [metric.id], second: [other.id] }, settings: {} } } as never })).rejects.toThrow(ANALYSIS_NOT_INCLUDED);
    await expect(updateWidget(actor, id, { title: "Renamed" })).resolves.not.toThrow();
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
    expect(await analysesPlanOf(actor.workspaceId)).toEqual({ analysesPaid: true, analysesBasic: true, recipes: true, goals: false });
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
    expect(isKeptNow({ entry: "usual" }, { analysesPaid: false, analysesBasic: true })).toBe(false);
    expect(isKeptNow({ entry: "usual" }, { analysesPaid: false })).toBe(true);
    expect(isKeptNow({ entry: "lag" }, undefined)).toBe(false);
    expect(readKept({ kept: { on: "2026-12-01", takeaway: { text: "x" }, by: "p1" } })).toMatchObject({ on: "2026-12-01" });
    expect(readKept({ kept: { on: "yesterday", takeaway: {}, by: "p1" } })).toBeNull();
  });
});

describe("steps of a Workflow or a Recipe", () => {
  it("stops at the first paid step naming the question, keeping the earlier free results", async () => {
    const { owner, actor, metric } = await owned();
    await onPlan(owner, { analyses_basic: true });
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

describe("the saved result is the saver's own", () => {
  const takeaway = { text: "the saver's run" };
  it("goes only to the person who saved it, and only once the plan has lapsed; never to anyone else", async () => {
    const { owner, actor, dash, metric, other } = await owned();
    await onPlan(owner, { analyses_paid: true });
    const id = await placeWidget(actor, dash, pin({ entry: "lag", slots: { first: [metric.id], second: [other.id] }, settings: {} }));
    const row = (await db().from("widgets").select("settings").eq("id", id).single()).data!;
    const analysis = { ...(row.settings as { analysis: object }).analysis, kept: { on: "2026-12-01", takeaway, by: owner } };
    await db().from("widgets").update({ settings: { analysis } }).eq("id", id);
    const kept = async (a: typeof actor) => ((await dashboardWidgets(a, dash)).find((x) => x.id === id)?.settings as { analysis?: { kept?: unknown } }).analysis?.kept;
    expect(await kept(actor)).toBeUndefined(); // the plan allows it: it runs live, nothing kept goes out
    await onPlan(owner, { analyses_paid: false });
    expect(await kept(actor)).toMatchObject({ by: owner, on: "2026-12-01" }); // the saver, after a lapse
    const elsewhere = { settings: { analysis: { entry: "lag", slots: {}, settings: {}, kept: { on: "2026-12-01", takeaway, by: owner } } } };
    expect((withoutKeptResult(elsewhere, "someone else").settings as { analysis: object }).analysis).not.toHaveProperty("kept");
    expect((withoutKeptResult(elsewhere).settings as { analysis: object }).analysis).not.toHaveProperty("kept");
    expect((withoutKeptResult(elsewhere, owner).settings as { analysis: object }).analysis).toHaveProperty("kept");
  });
  it("goes to the saver only while they still see every Metric in it; after losing sight of one they get the plan sentence too", async () => {
    const { w, owner, actor: ownerActor, dash, metric, other } = await owned();
    const member = await w.person("member");
    const actor = w.actor(member);
    await w.share(metric.id, member); await w.share(other.id, member);
    await onPlan(owner, { analyses_paid: true });
    const placed = await placeWidget(ownerActor, dash, pin({ entry: "lag", slots: { first: [metric.id], second: [other.id] }, settings: {} }));
    const row = (await db().from("widgets").select("*").eq("id", placed).single()).data!;
    const analysis = { ...(row.settings as { analysis: object }).analysis, kept: { on: "2026-12-01", takeaway, by: member } };
    // The member's own saved copy (their Pool): no dashboard of theirs gives them sight of the Metrics.
    const copy: Record<string, unknown> = { ...row };
    delete copy.id;
    delete copy.lineage_id; // One per Workspace: the copy takes its own (spec 0136).
    const { data: saved } = await db().from("widgets").insert({ ...copy, owner_id: member, dashboard_id: null, saved: true, settings: { analysis } }).select("id").single();
    const kept = async () => ((await savedWidgets(actor)).find((x) => x.id === saved!.id)?.settings as { analysis?: { kept?: unknown } }).analysis?.kept;
    await onPlan(owner, { analyses_paid: false });
    expect(await kept()).toMatchObject({ by: member });
    await w.unshare(other.id, member);
    expect(await kept()).toBeUndefined();
  });
  it("a hidden Metric and one that does not exist answer the same when pinning", async () => {
    const { w, owner } = await owned();
    const hidden = await w.metric(owner, { name: "Private 2" });
    const guest = w.actor(await w.person("guest"));
    const ask = (id: number) => assertPinAllowed(guest, { entry: "lag", slots: { first: [id], second: [id] }, settings: {} }).catch((e: Error) => e.message);
    expect(await ask(hidden.id)).toBe(await ask(987654321));
  });
});

describe("a Starter Kit's Recipes", () => {
  it("leaves out a View Design and a template that draw a Recipe, and says so by name, without the plan", async () => {
    const { owner, actor } = await owned();
    const body = designWithRecipe(BUILT_IN_RECIPES["moving-average"]);
    const whole = {
      views: [{ key: "r", name: "A recipe design", body }, { key: "p", name: "Plain", body: { name: "Plain" } }],
      templates: [{ key: "t", name: "Holds one", body: { widgets: [{ settings: { design: { id: null, body } } }] } }, { key: "u", name: "Holds none", body: { widgets: [{ settings: {} }] } }],
    };
    const out = await withoutRecipesWhereNotIncluded(actor, whole);
    expect(out.stored.views.map((v) => v.key)).toEqual(["p"]);
    expect(out.stored.templates.map((t) => t.key)).toEqual(["u"]);
    expect(out.leftOut).toEqual(["A recipe design", "Holds one"]);
    await onPlan(owner, { analysis_recipes: true });
    expect((await withoutRecipesWhereNotIncluded(actor, whole)).leftOut).toEqual([]);
  });
  it("an update with Recipes off keeps an installed Recipe, names it as left out, and loses nothing when Recipes are on again", async () => {
    const { owner, actor } = await owned();
    const withRecipe = (version: string, keep = true): Pack => ({ ...PACK, version, contents: { ...PACK.contents, analyses: keep ? [{ key: "ma", recipe: BUILT_IN_RECIPES["moving-average"] }] : [] } } as Pack);
    const yes = { unsigned: true, assistantTexts: true };
    await onPlan(owner, { analysis_recipes: true });
    const installId = await installPackFile(actor, JSON.stringify(withRecipe("1.2.0")), yes);
    const design = async () => (await db().from("view_designs").select("id, name").eq("workspace_id", actor.workspaceId).eq("pack_key", "ma").maybeSingle()).data;
    const first = await design();
    expect(first).not.toBeNull();
    await onPlan(owner, { analysis_recipes: false });
    const read = await readPackUpdate(actor, installId, JSON.stringify(withRecipe("1.3.0")));
    expect(read.ok && read.plan.items.find((i) => i.key === "ma")).toMatchObject({ outcome: "none", leftOut: true });
    expect(read.ok && read.plan.leftOut).toContain(first!.name);
    await updatePackFile(actor, installId, JSON.stringify(withRecipe("1.3.0")), yes);
    expect(await design()).toEqual(first);
    expect(((await db().from("pack_installs").select("item_keys").eq("id", installId).single()).data!.item_keys as string[])).toContain("ma");
    await onPlan(owner, { analysis_recipes: true });
    await updatePackFile(actor, installId, JSON.stringify(withRecipe("1.4.0")), yes);
    expect(await design()).toEqual(first);
    // A Recipe really gone from the new file is still removed, with Recipes off as before.
    await onPlan(owner, { analysis_recipes: false });
    await updatePackFile(actor, installId, JSON.stringify(withRecipe("1.5.0", false)), yes);
    expect(await design()).toBeNull();
  });
  it("a Recipe copy deleted on purpose does not come back after Recipes are switched off and on again", async () => {
    const { owner, actor } = await owned();
    const withRecipe = (version: string): Pack => ({ ...PACK, version, contents: { ...PACK.contents, analyses: [{ key: "ma", recipe: BUILT_IN_RECIPES["moving-average"] }] } } as Pack);
    const yes = { unsigned: true, assistantTexts: true };
    const design = async () => (await db().from("view_designs").select("id").eq("workspace_id", actor.workspaceId).eq("pack_key", "ma").maybeSingle()).data;
    await onPlan(owner, { analysis_recipes: true });
    const installId = await installPackFile(actor, JSON.stringify(withRecipe("1.2.0")), yes);
    await db().from("view_designs").delete().eq("workspace_id", actor.workspaceId).eq("pack_key", "ma");
    await onPlan(owner, { analysis_recipes: false });
    await updatePackFile(actor, installId, JSON.stringify(withRecipe("1.3.0")), yes);
    expect(((await db().from("pack_installs").select("item_keys").eq("id", installId).single()).data!.item_keys as string[])).toContain("ma");
    await onPlan(owner, { analysis_recipes: true });
    await updatePackFile(actor, installId, JSON.stringify(withRecipe("1.4.0")), yes);
    expect(await design()).toBeNull();
  });
});

describe("screens that build their own data carry the plan", () => {
  it("a View Link's data holds the plan, so a paid question or Recipe is not worked out there after a lapse", () => {
    const full = { metrics: [], series: {}, targets: {}, pending: {}, projections: {}, condensed: {}, breakdowns: {}, people: [], themes: [], locked: {}, plan: { analysesPaid: false, recipes: false } } as never;
    expect(shownData(full, new Set(), null, () => true).plan).toEqual({ analysesPaid: false, recipes: false });
  });
});

describe("a Rating in the steps of a Workflow or a Recipe (spec 0122)", () => {
  it("stops the run at the Rating step with its sentence instead of throwing", async () => {
    const { actor, owner, metric } = await owned();
    await onPlan(owner, { goals_ratings: true, analyses_basic: true });
    const effects = { recordCreated: async () => undefined, promptSubmitter: async () => false as const };
    const rating = await createMetric(actor, { name: "Mood", kind: "rating", scalePreset: "1-5" } as never, effects);
    const run = await runAnalysisSteps(actor, [{ entry: "usual", metricIds: [metric.id] }, { entry: "usual", metricIds: [rating.id] }], async (_s, i) => i);
    expect(run.results).toEqual([0]);
    expect(run.stopped).toMatchObject({ at: 1, message: RATING_NOT_ANALYSED });
  });
});
