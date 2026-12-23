// The drill-down table against the database (GLOSSARY: Hierarchy, Hierarchy Item; spec 0131): one item and the items
// directly below it, only what the person may see (names, path, children, figures), and no gap on an incomplete sum.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Forbidden, type Actor, type KeyActor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { submitValue } from "@ziffr/core/submissions";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { createHierarchy, getHierarchy, previewHierarchy } from "./hierarchies";
import { attachNumber, giveItemAccess } from "./numbers";
import { runHierarchySums } from "./sums";
import { getItemTable, hasItemsToOpen, ITEM_NOT_FOUND, itemsToOpen, readHierarchiesWithKey, readItemWithKey } from "./table";

type Ws = Awaited<ReturnType<typeof workspace>>;
let ws: Ws, owner: Actor, lead: Actor, other: Actor, sales: string, hierarchy: string;
const items = new Map<string, string>();
const MARCH = "2026-03-01";

beforeAll(async () => {
  ws = await workspace("hierarchy-table");
  owner = ws.actor(await ws.person("owner"), "owner");
  lead = ws.actor(await ws.person("member"), "member");
  other = ws.actor(await ws.person("member"), "member");
  const tree = { name: "Sales", from: "2026-01", file: "Item,Parent,Owner email\nGroup,,\nDACH,Group,\nNordics,Group,\nGermany,DACH,\nAustria,DACH,\n" };
  hierarchy = (await createHierarchy(owner, { ...tree, previewKey: (await previewHierarchy(owner, tree)).previewKey })).id;
  for (const i of (await getHierarchy(owner, hierarchy)).items) items.set(i.name, i.id);
  sales = (await attachNumber(owner, { hierarchyId: hierarchy, name: "Revenue", rule: "added_up", period: "month" })).id;
  await giveItemAccess(owner, { itemId: items.get("Group"), personId: owner.personId });
  await giveItemAccess(owner, { itemId: items.get("DACH"), personId: lead.personId });
  await db().from("metrics").update({ target_min: 150 }).eq("hierarchy_item_id", items.get("DACH")!).throwOnError();
  await enter("Germany", 100);
  await runHierarchySums();
});
afterAll(async () => ws.cleanup());

async function enter(item: string, value: number) {
  const metric = (await db().from("metrics").select("id").eq("hierarchy_item_id", items.get(item)!).eq("hierarchy_number_id", sales).single().throwOnError()).data!.id as number;
  const code = await ws.token(metric, owner.personId!);
  const quiet = { notifyCorrection: async () => {}, afterValue: async () => [] };
  expect(await submitValue({ source: "api", sender: code, text: String(value), value: { value }, period: MARCH }, quiet)).toMatchObject({ ok: true });
}
const table = (who: Actor, item: string, period = MARCH) => getItemTable(who, { itemId: items.get(item)!, period });

describe("the drill-down table", () => {
  it("shows one item and the items directly below, with the sum, how many are in and no gap while incomplete", async () => {
    const t = await table(owner, "DACH");
    expect(t.path.map((p) => p.name)).toEqual(["Group"]);
    expect(t.number).toMatchObject({ name: "Revenue", addedUp: true, span: "month" });
    expect(t.period).toMatchObject({ start: MARCH });
    expect(t.item).toMatchObject({ name: "DACH", hasBelow: true, sum: { value: 100, countIn: 1, countOf: 2 }, target: { min: 150, max: null }, gap: null });
    expect(t.below.map((r) => [r.name, r.hasBelow, r.own])).toEqual([["Austria", false, null], ["Germany", false, 100]]);
  });

  it("judges the gap once every part is in", async () => {
    await enter("Austria", 20);
    await runHierarchySums();
    expect((await table(owner, "DACH")).item).toMatchObject({ sum: { value: 120, countIn: 2, countOf: 2 }, gap: -30 });
  });

  it("gives a person with access on an item what is at and below it, and nothing above or beside", async () => {
    const t = await table(lead, "DACH");
    expect(t.path).toEqual([]);
    expect(t.below.map((r) => r.name)).toEqual(["Austria", "Germany"]);
    expect(t.item.sum?.value).toBe(120);
    expect((await table(lead, "Germany")).path.map((p) => p.name)).toEqual(["DACH"]);
    await expect(table(lead, "Group")).rejects.toThrow(ITEM_NOT_FOUND);
    await expect(table(lead, "Nordics")).rejects.toThrow(ITEM_NOT_FOUND);
    await expect(table(other, "DACH")).rejects.toThrow(ITEM_NOT_FOUND);
    await expect(getItemTable(lead, { itemId: "not-an-id" })).rejects.toThrow(ITEM_NOT_FOUND);
    await expect(table({ ...lead, key: { id: 1 } } as unknown as Actor, "DACH")).rejects.toThrow(Forbidden);
  });

  it("gives a key what its creator sees, and only with metrics:read", async () => {
    const key = (who: Actor, scopes: string[]) => ({ ...who, viaKey: true, key: { id: "k", scopes } }) as unknown as KeyActor;
    const ask = { itemId: items.get("DACH")!, period: MARCH };
    const t = await readItemWithKey(key(lead, ["metrics:read"]), ask);
    expect(t).toEqual(await table(lead, "DACH"));
    expect(t.below.map((r) => r.slug)).toEqual([expect.any(String), expect.any(String)]);
    expect((await readHierarchiesWithKey(key(lead, ["metrics:read"])))[0].items.map((i) => i.name)).toEqual(["DACH"]);
    expect(await readHierarchiesWithKey(key(other, ["metrics:read"]))).toEqual([]);
    await expect(readItemWithKey(key(lead, ["metrics:read"]), { itemId: items.get("Group")! })).rejects.toThrow("That was not found.");
    await expect(readItemWithKey(key(other, ["metrics:read"]), ask)).rejects.toThrow("That was not found.");
    await expect(readItemWithKey(key(lead, ["values:submit"]), ask)).rejects.toThrow(Forbidden);
    await expect(readHierarchiesWithKey(key(lead, []))).rejects.toThrow(Forbidden);
  });

  it("starts each person at the highest items they see", async () => {
    expect((await itemsToOpen(owner))[0].items.map((i) => i.name)).toEqual(["Group"]);
    expect((await itemsToOpen(lead))[0].items.map((i) => i.name)).toEqual(["DACH"]);
    expect(await itemsToOpen(other)).toEqual([]);
    expect([await hasItemsToOpen(lead), await hasItemsToOpen(other)]).toEqual([true, false]);
  });

  it("does not tell a cell owner without Item Access that something is below, nor judge their own figure as the total", async () => {
    await db().from("metrics").update({ owner_id: other.personId, target_min: 150 }).eq("hierarchy_item_id", items.get("DACH")!).throwOnError();
    await enter("DACH", 200);
    await runHierarchySums();
    const t = await table(other, "DACH");
    expect(t.item).toMatchObject({ name: "DACH", hasBelow: false, sum: null, own: 200, gap: null });
    expect([t.path, t.below]).toEqual([[], []]);
    expect((await table(owner, "Group")).below.find((r) => r.name === "DACH")?.hasBelow).toBe(true);
  });
});
