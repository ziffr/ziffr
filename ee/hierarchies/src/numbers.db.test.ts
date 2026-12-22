// Numbers and Item Access against the database (GLOSSARY: Hierarchy cell, Item Access; spec 0131): who sees which cells,
// that nothing above or beside the item is seen, that cells are shared no other way and count against no limit.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Forbidden, type Actor } from "@ziffr/core/actor";
import { visibleMetricIds } from "@ziffr/core/access";
import { accessWays } from "@ziffr/core/access-ways";
import { db } from "@ziffr/core/db";
import { assertOutsidersMayReceive } from "@ziffr/core/derived-offered";
import { share, shareWithGroup } from "@ziffr/core/sharing";
import { submitValue } from "@ziffr/core/submissions";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { visibleMetricIdsFrom } from "@ziffr/core/visibility";
import { getMetrics } from "@ziffr/core/workspace-data";
import { addItem, createHierarchy, getHierarchy, moveItem, previewHierarchy } from "./hierarchies";
import { attachNumber, giveItemAccess, listItemAccess, listNumbers, removeItemAccess } from "./numbers";

type Ws = Awaited<ReturnType<typeof workspace>>;
let ws: Ws, other: Ws, owner: Actor, member: Actor, guest: Actor, hierarchy: string, sales: string;
const items = new Map<string, string>();

beforeAll(async () => {
  ws = await workspace("item-access");
  other = await workspace("item-access-other");
  owner = ws.actor(await ws.person("owner"), "owner");
  member = ws.actor(await ws.person("member"), "member");
  guest = ws.actor(await ws.person("guest"), "guest");
  const tree = { name: "Sales", from: "2026-01", file: "Item,Parent,Owner email\nGroup,,\nDACH,Group,\nNordics,Group,\nGermany,DACH,\n" };
  hierarchy = (await createHierarchy(owner, { ...tree, previewKey: (await previewHierarchy(owner, tree)).previewKey })).id;
  for (const i of (await getHierarchy(owner, hierarchy)).items) items.set(i.name, i.id);
  sales = (await attachNumber(owner, { hierarchyId: hierarchy, name: "Revenue", rule: "added_up" })).id;
});
afterAll(async () => {
  await ws.cleanup();
  await other.cleanup();
});

/** The names of the items whose cells this person sees. */
async function sees(who: Actor): Promise<string[]> {
  const metrics = await getMetrics(ws.id);
  const seen = await visibleMetricIds(ws.id, who.personId!, metrics);
  const byId = new Map([...items].map(([name, id]) => [id, name]));
  return metrics.filter((m) => m.hierarchy_item_id && seen.has(m.id)).map((m) => byId.get(m.hierarchy_item_id!)!).sort();
}
const cellOf = async (item: string) => (await db().from("metrics").select("id").eq("hierarchy_item_id", items.get(item)!).limit(1).single().throwOnError()).data!.id as number;

describe("numbers on a Hierarchy", () => {
  it("make one cell per item, also for an item added later, and count against no limit", async () => {
    await ws.limit(1);
    const { id } = await addItem(owner, { hierarchyId: hierarchy, version: (await getHierarchy(owner, hierarchy)).version, from: "2026-01", name: "Austria", parentId: items.get("DACH") });
    items.set("Austria", id);
    const { data } = await db().from("metrics").select("hierarchy_item_id, hierarchy_cell").eq("workspace_id", ws.id).throwOnError();
    expect(data!.filter((m) => m.hierarchy_cell)).toHaveLength(5);
    await ws.metric(owner.personId!);
  });

  it("refuse what cannot be added up, a second number of a name, and anyone but an Owner or Admin", async () => {
    await expect(attachNumber(owner, { hierarchyId: hierarchy, name: "Price", rule: "added_up", aggregation: "none" })).rejects.toThrow("cannot be added up");
    await expect(attachNumber(owner, { hierarchyId: hierarchy, name: "Mood", rule: "added_up", kind: "rating" })).rejects.toThrow("cannot be added up");
    await expect(attachNumber(owner, { hierarchyId: hierarchy, name: "revenue", rule: "own" })).rejects.toThrow("already");
    await expect(attachNumber(member, { hierarchyId: hierarchy, name: "Costs", rule: "own" })).rejects.toThrow(Forbidden);
    await expect(listNumbers(member, hierarchy)).rejects.toThrow(Forbidden);
    await expect(giveItemAccess(member, { itemId: items.get("Group"), personId: member.personId })).rejects.toThrow(Forbidden);
    await expect(giveItemAccess(owner, { itemId: items.get("Group"), personId: (await other.person("member")) })).rejects.toThrow("of this Workspace");
    expect((await listNumbers(owner, hierarchy)).map((n) => n.id)).toEqual([sales]);
  });
});

describe("Item Access", () => {
  it("shows the item and below, nothing above or beside, and follows a move", async () => {
    expect(await sees(member)).toEqual([]);
    await giveItemAccess(owner, { itemId: items.get("DACH"), personId: member.personId });
    expect(await sees(member)).toEqual(["Austria", "DACH", "Germany"]);
    expect(await listItemAccess(owner, hierarchy)).toHaveLength(1);
    const ways = await accessWays(owner, "metric", await cellOf("Germany"));
    expect(ways.find((w) => w.personId === member.personId)?.ways).toEqual([{ kind: "item" }]);

    await moveItem(owner, { hierarchyId: hierarchy, version: (await getHierarchy(owner, hierarchy)).version, from: "2026-01", itemId: items.get("Germany"), parentId: items.get("Nordics") });
    expect(await sees(member)).toEqual(["Austria", "DACH"]);

    await removeItemAccess(owner, { itemId: items.get("DACH"), personId: member.personId });
    expect(await sees(member)).toEqual([]);
  });

  it("gives a Guest only what was given, also through a Group", async () => {
    const group = (await db().from("groups").insert({ workspace_id: ws.id, name: `Partners ${ws.id}` }).select("id").single().throwOnError()).data!.id as number;
    await db().from("group_members").insert({ workspace_id: ws.id, group_id: group, user_id: guest.personId }).throwOnError();
    await giveItemAccess(owner, { itemId: items.get("Nordics"), groupId: group });
    expect(await sees(guest)).toEqual(["Germany", "Nordics"]);
    expect(await sees(member)).toEqual([]);
  });

  it("is the only way a cell is shared", async () => {
    const cell = await cellOf("Group");
    await expect(share(owner, "metric", cell, member.personId!, "viewer")).rejects.toThrow("only through the Hierarchy");
    const group = (await db().from("groups").select("id").eq("workspace_id", ws.id).limit(1).single().throwOnError()).data!.id as number;
    await expect(shareWithGroup(owner, "metric", cell, group, "viewer")).rejects.toThrow("only through the Hierarchy");
    const { error } = await db().from("shares").insert({ workspace_id: ws.id, object_type: "metric", object_id: cell, user_id: member.personId, role: "viewer" });
    expect(error?.code).toBe("ZF4H6");
    await expect(assertOutsidersMayReceive(ws.id, [cell], "link")).rejects.toThrow("only through the Hierarchy");
    // A dashboard of their own that names a cell gives no sight of it.
    const metrics = await getMetrics(ws.id);
    const facts = { metrics: metrics.map((m) => ({ ...m, workspace_id: ws.id })), tokens: [], shares: [], deckDocuments: [], dashboardWidgets: [{ workspace_id: ws.id, metric_ids: [cell], settings: {} }] };
    expect(visibleMetricIdsFrom(ws.id, member.personId!, facts as Parameters<typeof visibleMetricIdsFrom>[2]).has(cell)).toBe(false);
  });

  it("is not got round by naming a Submitter, who may still send the value by their link", async () => {
    const cell = await cellOf("Austria");
    const submitter = ws.actor(await ws.person("member"), "member");
    const code = await ws.token(cell, submitter.personId!);
    expect(await sees(submitter)).toEqual([]);
    expect((await accessWays(owner, "metric", cell)).some((w) => w.personId === submitter.personId)).toBe(false);
    expect(await submitValue({ source: "web_form", sender: code, text: "7" }, { notifyCorrection: async () => {}, afterValue: async () => [] })).toMatchObject({ ok: true });
  });

  it("keeps cells out of Release Lists", async () => {
    const cell = await cellOf("Austria");
    const list = (await db().from("release_lists").insert({ workspace_id: ws.id, owner_id: owner.personId, name: "Investors" }).select("id").single().throwOnError()).data!.id as string;
    const item = await db().from("release_list_items").insert({ workspace_id: ws.id, list_id: list, metric_id: cell, position: 1 });
    expect(item.error?.code).toBe("ZF4H6");
    const release = await db().from("releases").insert({ workspace_id: ws.id, list_id: list, metric_id: cell, version: 1, metric_name: "Revenue", format: "number", period_start: "2026-01-01", value: 1, reason: "test" });
    expect(release.error?.code).toBe("ZF4H6");
  });
});
