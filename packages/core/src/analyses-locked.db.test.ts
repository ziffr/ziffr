// The picker's locked flags against the real database (GLOSSARY: Analysis, Feature Access, plan; spec 0116, ticket #3123): the twelve
// paid questions come back locked for a Workspace without the grant and unlocked with it, the four free ones never, and a locked run is
// refused in the plan sentence before anything is read.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ANALYSIS_NOT_INCLUDED, EVERYDAY_ANALYSES, PAID_ANALYSES } from "./analyses-gate";
import { listPicker, runPicker } from "./analysis-picker";
import { db } from "./db";
import { setCloudFeatureAccount, setCloudFeatureSize } from "./feature-access";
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
  const w = await workspace("Locked picker");
  cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  return { w, owner, actor: w.actor(owner) };
}
const onPlan = async (owner: string, analyses: boolean) => {
  await setCloudFeatureSize(caller, { size, values: { analyses_basic: true, analyses_paid: analyses } });
  await setCloudFeatureAccount(caller, { account: owner, size, overrides: [] });
};
const lockedIds = async (actor: Parameters<typeof listPicker>[0], ids: number[] = []) => {
  const list = await listPicker(actor, ids);
  const all = list.groups.flatMap((g) => g.entries);
  return { list, all, locked: all.filter((e) => e.locked).map((e) => e.id).sort() };
};

describe("listPicker locked flags", () => {
  it("lists all sixteen and locks exactly the twelve with only analyses_basic (Team)", async () => {
    const { owner, actor } = await owned();
    await onPlan(owner, false);
    const { all, locked, list } = await lockedIds(actor);
    expect(all).toHaveLength(16);
    expect(locked).toEqual([...PAID_ANALYSES].sort());
    for (const id of EVERYDAY_ANALYSES) expect(all.find((e) => e.id === id)!.locked).toBeUndefined();
    expect(list.planHelp).toBe("link");
  });
  it("locks all sixteen with neither grant (Free and Founder)", async () => {
    const { owner, actor } = await owned();
    await setCloudFeatureSize(caller, { size, values: { analyses_basic: false, analyses_paid: false } });
    await setCloudFeatureAccount(caller, { account: owner, size, overrides: [] });
    expect((await lockedIds(actor)).locked).toEqual([...EVERYDAY_ANALYSES, ...PAID_ANALYSES].sort());
  });
  it("locks nothing with the grant (Business) and says nothing of a plan", async () => {
    const { owner, actor } = await owned();
    await onPlan(owner, true);
    const { all, locked, list } = await lockedIds(actor);
    expect(all).toHaveLength(16);
    expect(locked).toEqual([]);
    expect(list.planHelp).toBeUndefined();
  });
  it("locks nothing while a Trial Workspace runs and all sixteen once it has ended", async () => {
    const { w, actor } = await owned();
    await db().from("workspaces").update({ trial_ends_at: new Date(Date.now() + 86_400_000).toISOString() }).eq("id", w.id);
    expect((await lockedIds(actor)).locked).toEqual([]);
    await db().from("workspaces").update({ trial_ends_at: new Date(Date.now() - 1000).toISOString() }).eq("id", w.id);
    expect((await lockedIds(actor)).locked).toHaveLength(16);
  });
  it("sends a member to ask rather than to the Plan page", async () => {
    const { w, owner } = await owned();
    await onPlan(owner, false);
    const member = w.actor(await w.person("member"), "member");
    expect((await lockedIds(member)).list.planHelp).toBe("ask");
  });
});

describe("runPicker and the plan", () => {
  it("refuses each of the twelve in the plan sentence without the grant, whatever the request names", async () => {
    const { owner, actor } = await owned();
    await onPlan(owner, false);
    for (const id of PAID_ANALYSES) {
      expect(await runPicker(actor, { entry: id, slots: { metric: [999_999_999] }, settings: {} })).toEqual({ ok: false, message: ANALYSIS_NOT_INCLUDED });
    }
  });
  it("does not stop a free question or a saved run", async () => {
    const { owner, actor } = await owned();
    await onPlan(owner, false);
    const free = await runPicker(actor, { entry: "usual", slots: { metric: [999_999_999] }, settings: {} });
    expect(free).toMatchObject({ ok: false });
    expect((free as { message: string }).message).not.toBe(ANALYSIS_NOT_INCLUDED);
    const saved = await runPicker(actor, { entry: "lag", slots: { first: [999_999_999], second: [999_999_998] }, settings: {} }, { saved: true });
    expect((saved as { message: string }).message).not.toBe(ANALYSIS_NOT_INCLUDED);
  });
});
