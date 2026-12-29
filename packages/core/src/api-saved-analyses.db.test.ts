// Saved analyses and Analysis Recipes for a key against the real database (ticket #3809; GLOSSARY: Analysis, Analysis Recipe,
// Access Key): only "analyses:write" changes them, a person reaches only their own saved analyses over Metrics they see, and
// an assistant neither changes nor removes a Recipe.
import { randomUUID } from "node:crypto";
import { db } from "./db";
import { afterEach, describe, expect, it, vi } from "vitest";
import { actorForSecret, createAccessKey } from "./access-keys";
import { Forbidden, type Actor, type KeyActor, type Scope } from "./actor";
import { changeSavedAnalysisWithKey, deleteRecipeWithKey, deleteSavedAnalysisWithKey, listRecipesWithKey, listSavedAnalysesWithKey, saveAnalysisWithKey, saveRecipeWithKey } from "./api-saved-analyses";
import { designWithRecipe } from "./design-files";
import { workspace } from "./test/db-fixtures";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
});

async function keyOf(actor: Actor, scopes: Scope[] = ["analyses:write", "metrics:read", "dashboards:read"]): Promise<KeyActor> {
  const { secret } = await createAccessKey(actor, { name: "Assistant", scopes, expiresOn: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10) });
  return (await actorForSecret(secret)) as KeyActor;
}

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ben = await w.person("member");
  const orders = await w.metric(ben, { name: "Orders" });
  const hidden = await w.metric(sara, { name: "Payroll secret" });
  for (const d of ["2026-01-01", "2026-02-01", "2026-03-01"]) await w.value(orders.id, d, 3);
  return { w, sara, ben, orders, hidden, key: await keyOf(w.actor(ben, "member")), owner: await keyOf(w.actor(sara, "owner")) };
}

describe("saved analyses for a key", () => {
  it("saves, lists, changes and deletes the creator's own", async () => {
    const { key, orders } = await setup();
    const { id } = await saveAnalysisWithKey(key, { name: "Next months", method: "forecast", slots: { metric: [orders.slug] } });
    expect(await listSavedAnalysesWithKey(key)).toEqual([expect.objectContaining({ id, name: "Next months", method: "forecast", slots: { metric: [orders.slug] } })]);
    await changeSavedAnalysisWithKey(key, id, { name: "Outlook" });
    expect((await listSavedAnalysesWithKey(key))[0].name).toBe("Outlook");
    await deleteSavedAnalysisWithKey(key, id);
    expect(await listSavedAnalysesWithKey(key)).toEqual([]);
  });

  it("refuses a hidden Metric, another person's analysis and a key without the scope", async () => {
    const { w, ben, orders, hidden, key, owner } = await setup();
    await expect(saveAnalysisWithKey(key, { name: "x", method: "forecast", slots: { metric: [hidden.slug] } })).rejects.toBeInstanceOf(Forbidden);
    const { id } = await saveAnalysisWithKey(key, { name: "Mine", method: "forecast", slots: { metric: [orders.slug] } });
    expect(await listSavedAnalysesWithKey(owner)).toEqual([]);
    await expect(changeSavedAnalysisWithKey(owner, id, { name: "Theirs" })).rejects.toBeInstanceOf(Forbidden);
    await expect(deleteSavedAnalysisWithKey(owner, id)).rejects.toBeInstanceOf(Forbidden);
    const reader = await keyOf(w.actor(ben, "member"), ["metrics:read"]);
    await expect(deleteSavedAnalysisWithKey(reader, id)).rejects.toThrow(/analyses:write/);
    expect(await listSavedAnalysesWithKey(key)).toHaveLength(1);
  });
});

describe("Analysis Recipes for a key", () => {
  const file = () => designWithRecipe({ format: "ziffr.analysis/1", name: "Margin check", slots: [{ label: "Sales" }], steps: [{ id: "smooth", fn: "movingAverage", of: "slot1", window: 3 }], outputs: [{ step: "smooth", label: "Three-month average", unit: "metric" }] });

  it("refuses a name that several of them have", async () => {
    const { owner } = await setup();
    const made = await saveRecipeWithKey(owner, file());
    const row = (await db().from("view_designs").select("*").eq("id", made.id).single()).data!;
    delete row.id;
    expect((await db().from("view_designs").insert({ ...row, name: "MARGIN CHECK ", lineage_id: randomUUID() })).error).toBeNull();
    await expect(saveRecipeWithKey(owner, file())).rejects.toThrow(/Several have that name/);
  });

  it("is added by an Owner, never by a Member, and not changed or removed by an assistant", async () => {
    const { key, owner } = await setup();
    await expect(saveRecipeWithKey(key, file())).rejects.toThrow(/Owners and Admins/);
    const made = await saveRecipeWithKey(owner, file(), { assistant: true });
    expect(made.created).toBe(true);
    await expect(saveRecipeWithKey(owner, file(), { assistant: true })).rejects.toThrow(/does not change/);
    await expect(deleteRecipeWithKey(owner, made.id, { assistant: true })).rejects.toThrow(/does not remove/);
    expect((await listRecipesWithKey(owner)).map((r) => r.id)).toEqual([made.id]);
    await deleteRecipeWithKey(owner, made.id);
    expect(await listRecipesWithKey(owner)).toEqual([]);
  });
});
