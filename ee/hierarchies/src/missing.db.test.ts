// The list behind "x of y in" against the database (GLOSSARY: Hierarchy, Hierarchy Item, Due Date; spec 0131): it matches
// the count on every level, is given only where the count is, and Remind follows the ordinary rules.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Forbidden, type Actor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { DemoReadOnly } from "@ziffr/core/demo";
import { submitValue } from "@ziffr/core/submissions";
import { DEMO_WORKSPACE_ID } from "@ziffr/core/team";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { createHierarchy, getHierarchy, previewHierarchy } from "./hierarchies";
import { getMissing, remindMissing } from "./missing";
import { attachNumber, giveItemAccess } from "./numbers";
import { setRollUp } from "./rollup";
import { getSums, runHierarchySums } from "./sums";
import { ITEM_NOT_FOUND } from "./table";

type Ws = Awaited<ReturnType<typeof workspace>>;
let ws: Ws, owner: Actor, lead: Actor, other: Actor, sales: string, hierarchy: string;
const items = new Map<string, string>();
const MARCH = "2026-03-01";
const NOW = new Date("2026-04-20T12:00:00Z");

const cellOf = async (item: string) => (await db().from("metrics").select("id").eq("hierarchy_item_id", items.get(item)!).eq("hierarchy_number_id", sales).single().throwOnError()).data!.id as number;

beforeAll(async () => {
  ws = await workspace("hierarchy-missing");
  owner = ws.actor(await ws.person("owner"), "owner");
  lead = ws.actor(await ws.person("member"), "member");
  other = ws.actor(await ws.person("member"), "member");
  const tree = { name: "Sales", from: "2026-01", file: "Item,Parent,Owner email\nGroup,,\nDACH,Group,\nNordics,Group,\nGermany,DACH,\nAustria,DACH,\n" };
  hierarchy = (await createHierarchy(owner, { ...tree, previewKey: (await previewHierarchy(owner, tree)).previewKey })).id;
  for (const i of (await getHierarchy(owner, hierarchy)).items) items.set(i.name, i.id);
  sales = (await attachNumber(owner, { hierarchyId: hierarchy, name: "Revenue", rule: "added_up", period: "month" })).id;
  await giveItemAccess(owner, { itemId: items.get("Group"), personId: owner.personId });
  await giveItemAccess(owner, { itemId: items.get("DACH"), personId: lead.personId });
  // The cells existed in March, and Austria is asked of the lead.
  await db().from("metrics").update({ created_at: "2026-01-02T00:00:00Z" }).eq("hierarchy_number_id", sales).throwOnError();
  await ws.token(await cellOf("Austria"), lead.personId!);
  await db().from("tokens").update({ created_at: "2026-01-02T00:00:00Z" }).eq("metric_id", await cellOf("Austria")).throwOnError();
  const code = await ws.token(await cellOf("Germany"), owner.personId!);
  const quiet = { notifyCorrection: async () => {}, afterValue: async () => [] };
  expect(await submitValue({ source: "api", sender: code, text: "100", value: { value: 100 }, period: MARCH }, quiet)).toMatchObject({ ok: true });
  await runHierarchySums();
});
afterAll(async () => ws.cleanup());

const ask = (item: string) => ({ itemId: items.get(item)!, numberId: sales, period: MARCH });
const list = (who: Actor, item: string) => getMissing(who, ask(item), NOW);

describe("the list of what is missing", () => {
  it("still matches the count where own figures count above", async () => {
    const tree = { name: "Rolled", from: "2026-01", file: "Item,Parent,Owner email\nTop,,\nMid,Top,\nOne,Mid,\nTwo,Mid,\nThree,Top,\n" };
    const h = (await createHierarchy(owner, { ...tree, previewKey: (await previewHierarchy(owner, tree)).previewKey })).id;
    const ids = new Map((await getHierarchy(owner, h)).items.map((i) => [i.name, i.id]));
    const number = (await attachNumber(owner, { hierarchyId: h, name: "Deals", rule: "added_up", period: "month" })).id;
    await giveItemAccess(owner, { itemId: ids.get("Top"), personId: owner.personId });
    await setRollUp(owner, { hierarchyId: h, numberId: number, ownCounts: true, from: MARCH });
    const mid = (await db().from("metrics").select("id").eq("hierarchy_item_id", ids.get("Mid")!).eq("hierarchy_number_id", number).single().throwOnError()).data!.id as number;
    const code = await ws.token(mid, owner.personId!);
    expect(await submitValue({ source: "api", sender: code, text: "7", value: { value: 7 }, period: MARCH }, { notifyCorrection: async () => {}, afterValue: async () => [] })).toMatchObject({ ok: true });
    await runHierarchySums();
    const top = { itemId: ids.get("Top")!, numberId: number, period: MARCH };
    const [sum] = await getSums(owner, { numberId: number, itemIds: [top.itemId], periodStarts: [MARCH] });
    const m = (await getMissing(owner, top, NOW))!;
    expect([sum.countIn, sum.countOf]).toEqual([2, 3]);
    expect(m.countOf - m.cells.length).toBe(sum.countIn);
    expect(m.cells.map((c) => c.path)).toEqual([["Three"]]);
    // Mid's own figure does not stand for what is below it in its own count.
    expect((await getMissing(owner, { ...top, itemId: ids.get("Mid")! }, NOW))!.cells).toHaveLength(2);
    // Who sees the leaves but not Mid's own figure is shown no count, and so no list.
    await db().from("metrics").update({ owner_id: other.personId }).eq("hierarchy_number_id", number).neq("id", mid).throwOnError();
    expect(await getMissing(other, top, NOW)).toBeNull();
    expect(await getSums(other, { numberId: number, itemIds: [top.itemId], periodStarts: [MARCH] })).toEqual([]);
  });

  it("matches the count on every level, with the path, who and when it was due", async () => {
    for (const item of ["Group", "DACH"]) {
      const [sum] = await getSums(owner, { numberId: sales, itemIds: [items.get(item)!], periodStarts: [MARCH] });
      const m = (await list(owner, item))!;
      expect([m.countOf, m.countOf - m.cells.length]).toEqual([sum.countOf, sum.countIn]);
    }
    const group = (await list(owner, "Group"))!;
    expect(group.cells.map((c) => [c.path.join("/"), c.sentBy, c.held])).toEqual([["DACH/Austria", "people", null], ["Nordics", "nobody", null]]);
    expect(group.cells[0]).toMatchObject({ due: expect.stringMatching(/^2026-04-/), canRemind: true });
    expect(group.cells[0].who).toHaveLength(1);
    expect(group.cells[1]).toMatchObject({ due: null, who: [], canRemind: false });
  });

  it("is given only where every part is seen, and lets only the cell's owner or an Admin remind", async () => {
    expect((await list(lead, "DACH"))!.cells.map((c) => [c.path, c.canRemind])).toEqual([[["Austria"], false]]);
    expect(await list(lead, "Group")).toBeNull();
    expect(await list(other, "DACH")).toBeNull();
    await expect(remindMissing(lead, ask("Austria"), NOW)).rejects.toThrow(Forbidden);
    await expect(remindMissing(other, ask("Austria"), NOW)).rejects.toThrow(ITEM_NOT_FOUND);
  });

  it("is not given where no item directly below is seen", async () => {
    const tree = { name: "Deep", from: "2026-01", file: "Item,Parent,Owner email\nTop,,\nMiddle,Top,\nBottom,Middle,\n" };
    const deep = (await createHierarchy(owner, { ...tree, previewKey: (await previewHierarchy(owner, tree)).previewKey })).id;
    const ids = new Map((await getHierarchy(owner, deep)).items.map((i) => [i.name, i.id]));
    const number = (await attachNumber(owner, { hierarchyId: deep, name: "Visits", rule: "added_up", period: "month" })).id;
    await db().from("metrics").update({ owner_id: other.personId }).eq("hierarchy_item_id", ids.get("Bottom")!).throwOnError();
    await giveItemAccess(owner, { itemId: ids.get("Top"), personId: owner.personId });
    const at = { itemId: ids.get("Top")!, numberId: number, period: MARCH };
    expect((await getMissing(owner, at, NOW))!.cells).toHaveLength(1);
    expect(await getMissing(other, at, NOW)).toBeNull();
    expect(await getMissing(other, { ...at, itemId: ids.get("Middle")! }, NOW)).not.toBeNull();
  });

  it("names nobody else to a Guest", async () => {
    const guest = ws.actor(await ws.person("guest"), "guest");
    await giveItemAccess(owner, { itemId: items.get("DACH"), personId: guest.personId });
    const [austria] = (await list(guest, "DACH"))!.cells;
    expect([austria.who, austria.canRemind]).toEqual([["Someone"], false]);
    // The role is read fresh, not taken from the actor.
    const [stale] = (await list({ ...guest, role: "member" }, "DACH"))!.cells;
    expect([stale.who, stale.canRemind]).toEqual([["Someone"], false]);
  });

  it("refuses Remind in the demo", async () => {
    await expect(remindMissing({ ...owner, workspaceId: DEMO_WORKSPACE_ID }, ask("Austria"), NOW)).rejects.toThrow(DemoReadOnly);
  });

  it("reminds once, then rests", async () => {
    expect(await remindMissing(owner, ask("Austria"), NOW)).toEqual({ asked: 1 });
    expect(await remindMissing(owner, ask("Austria"), NOW)).toEqual({ asked: 0 });
    expect(await remindMissing(owner, ask("Germany"), NOW)).toEqual({ asked: 0 });
  });

  it("lists a value waiting for approval or rejected, saying which", async () => {
    const metric = await cellOf("Germany");
    await db().from("period_states").insert({ workspace_id: ws.id, metric_id: metric, period_start: MARCH, state: "approval" }).throwOnError();
    expect((await list(owner, "DACH"))!.cells.map((c) => c.held)).toEqual([null, "waiting"]);
    await db().from("period_states").update({ state: "submitted", rejected: true }).eq("metric_id", metric).eq("period_start", MARCH).throwOnError();
    expect((await list(owner, "DACH"))!.cells.map((c) => c.held)).toEqual([null, "rejected"]);
  });
});
