// The gate of the paid Analyses against the real database (GLOSSARY: Analysis, Feature Access, plan, Trial Workspace, demo; spec 0116):
// each of the twelve refused without the grant and allowed with it, the four free ones always allowed, the exact refusal sentence,
// the plans as Ziffr Cloud pushes them, the Trial and the demo Workspace, and "not available" before any plan sentence.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { ANALYSIS_METRIC_NOT_AVAILABLE, ANALYSIS_NOT_INCLUDED, AnalysisNotIncluded, EVERYDAY_ANALYSES, PAID_ANALYSES, assertAnalysisAllowed } from "./analyses-gate";
import { db } from "./db";
import { FeatureUnavailable, featureAccess, setCloudFeatureAccount, setCloudFeatureSize } from "./feature-access";
import { DEMO_WORKSPACE_ID } from "./team";
import { workspace } from "./test/db-fixtures";

const KEY = "k".repeat(40);
const caller = { cloud: true } as const;
const cleanups: (() => Promise<void>)[] = [];
let size: string;
beforeEach(() => { process.env.ZIFFR_CLOUD_KEY = KEY; size = `plan ${crypto.randomUUID().slice(0, 8)}`; });
afterEach(async () => {
  delete process.env.ZIFFR_CLOUD_KEY;
  await db().from("feature_access_sizes").delete().eq("size", size);
  for (const c of cleanups.splice(0)) await c();
});
async function owned() {
  const w = await workspace("Analyses");
  cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  return { w, owner, actor: w.actor(owner) };
}
const onPlan = async (owner: string, values: Record<string, boolean>) => {
  await setCloudFeatureSize(caller, { size, values });
  await setCloudFeatureAccount(caller, { account: owner, size, overrides: [] });
};

describe("assertAnalysisAllowed", () => {
  it("refuses each of the twelve without the grant, in the exact words, and allows it with the grant", async () => {
    const { owner, actor } = await owned();
    for (const id of PAID_ANALYSES) {
      const e = await assertAnalysisAllowed(actor, id).catch((x) => x);
      expect(e).toBeInstanceOf(AnalysisNotIncluded);
      expect(e).toBeInstanceOf(FeatureUnavailable);
      expect(e).toBeInstanceOf(Forbidden);
      expect(e.message).toBe("Your plan does not include this analysis. Team has Where is it heading?, Will we reach the Target?, What is usual for it? and Does A move with B?; Business and the Trial have all 16 questions.");
      expect(e.message).toBe(ANALYSIS_NOT_INCLUDED);
    }
    await onPlan(owner, { analyses_paid: true });
    for (const id of PAID_ANALYSES) await expect(assertAnalysisAllowed(actor, id)).resolves.toBeUndefined();
  });
  it("includes nothing without a grant, the four everyday questions with analyses_basic, and no more", async () => {
    const { owner, actor } = await owned();
    for (const id of EVERYDAY_ANALYSES) await expect(assertAnalysisAllowed(actor, id)).rejects.toBeInstanceOf(AnalysisNotIncluded);
    await onPlan(owner, { analyses_basic: true });
    for (const id of EVERYDAY_ANALYSES) await expect(assertAnalysisAllowed(actor, id)).resolves.toBeUndefined();
    for (const id of PAID_ANALYSES) await expect(assertAnalysisAllowed(actor, id)).rejects.toBeInstanceOf(AnalysisNotIncluded);
  });
  it("includes the four everyday questions with analyses_paid alone, before analyses_basic is pushed", async () => {
    const { owner, actor } = await owned();
    await onPlan(owner, { analyses_paid: true });
    for (const id of EVERYDAY_ANALYSES) await expect(assertAnalysisAllowed(actor, id)).resolves.toBeUndefined();
  });
  it("refuses an id that is no entry", async () => {
    const { actor } = await owned();
    await expect(assertAnalysisAllowed(actor, "nope")).rejects.toBeInstanceOf(AnalysisNotIncluded);
  });
  it("says a Metric is not available before it says anything about the plan, and never the other way", async () => {
    const { w, owner, actor } = await owned();
    const hidden = await w.metric(owner, { name: "Private" });
    const member = w.actor(await w.person("member"));
    await onPlan(owner, { analyses_basic: true });
    // Team: a Business question on a Metric the member may not see is "not available", the same words for a free one and for a Metric that does not exist.
    for (const id of ["lag", "forecast"]) {
      await expect(assertAnalysisAllowed(member, id, [hidden.id])).rejects.toThrow(ANALYSIS_METRIC_NOT_AVAILABLE);
      await expect(assertAnalysisAllowed(member, id, [999_999_999])).rejects.toThrow(ANALYSIS_METRIC_NOT_AVAILABLE);
    }
    // The owner sees it: now the plan speaks.
    await expect(assertAnalysisAllowed(actor, "lag", [hidden.id])).rejects.toBeInstanceOf(AnalysisNotIncluded);
    await expect(assertAnalysisAllowed(actor, "forecast", [hidden.id])).resolves.toBeUndefined();
  });
});

describe("plans", () => {
  const table: [string, Record<string, boolean>, boolean, boolean, boolean][] = [
    ["Free", { analyses_basic: false, analyses_paid: false, analysis_recipes: false }, false, false, false],
    ["Founder", { analyses_basic: false, analyses_paid: false, analysis_recipes: false }, false, false, false],
    ["Team", { analyses_basic: true, analyses_paid: false, analysis_recipes: false }, true, false, false],
    ["Business", { analyses_basic: true, analyses_paid: true, analysis_recipes: true }, true, true, true],
  ];
  for (const [name, values, basic, paid, recipes] of table) {
    it(`resolves ${name}: everyday ${basic ? "on" : "off"}, all ${paid ? "on" : "off"}, recipes ${recipes ? "on" : "off"}`, async () => {
      const { owner, actor } = await owned();
      await onPlan(owner, values);
      expect((await featureAccess(actor, "analyses_basic")).value).toBe(basic);
      expect((await featureAccess(actor, "analyses_paid")).value).toBe(paid);
      expect((await featureAccess(actor, "analysis_recipes")).value).toBe(recipes);
    });
  }
  it("resolves both on for a running Trial Workspace and off once it has ended", async () => {
    const { w, actor } = await owned();
    await db().from("workspaces").update({ trial_ends_at: new Date(Date.now() + 86_400_000).toISOString() }).eq("id", w.id);
    expect(await featureAccess(actor, "analyses_paid")).toMatchObject({ value: true, source: "trial" });
    expect(await featureAccess(actor, "analysis_recipes")).toMatchObject({ value: true, source: "trial" });
    await expect(assertAnalysisAllowed(actor, "what-if")).resolves.toBeUndefined();
    expect(await featureAccess(actor, "analyses_basic")).toMatchObject({ value: true, source: "trial" });
    await db().from("workspaces").update({ trial_ends_at: new Date(Date.now() - 1000).toISOString() }).eq("id", w.id);
    expect(await featureAccess(actor, "analyses_paid")).toMatchObject({ value: false, source: "trial" });
    await expect(assertAnalysisAllowed(actor, "what-if")).rejects.toBeInstanceOf(AnalysisNotIncluded);
    await expect(assertAnalysisAllowed(actor, "forecast")).rejects.toBeInstanceOf(AnalysisNotIncluded);
  });
  it("has both on in the demo Workspace, whatever the plan", async () => {
    const { actor } = await owned();
    const demo = { ...actor, workspaceId: DEMO_WORKSPACE_ID };
    expect(await featureAccess(demo, "analyses_paid")).toMatchObject({ value: true });
    expect(await featureAccess(demo, "analysis_recipes")).toMatchObject({ value: true });
    for (const id of PAID_ANALYSES) await expect(assertAnalysisAllowed(demo, id)).resolves.toBeUndefined();
  });
  it("makes a Practice Workspace follow its plan", async () => {
    const w = await workspace("Practice", { practice: true });
    cleanups.push(w.cleanup);
    const owner = await w.person("owner", { id: w.practiceFor! });
    expect((await featureAccess(w.actor(owner), "analyses_paid")).value).toBe(false);
    await onPlan(owner, { analyses_paid: true });
    expect((await featureAccess(w.actor(owner), "analyses_paid")).value).toBe(true);
  });
});
