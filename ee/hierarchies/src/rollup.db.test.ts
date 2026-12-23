// Which figure rolls up, against the database (GLOSSARY: Hierarchy Number, Own figure; spec 0131): both settings, from a
// period on, the own figure beside the sum and never in its place, who may change it, and who may see the result.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Forbidden, Refused, type Actor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { submitValue } from "@ziffr/core/submissions";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { createHierarchy, getHierarchy, previewHierarchy } from "./hierarchies";
import { attachNumber, giveItemAccess } from "./numbers";
import { listRollUps, ownCountsAt, setRollUp } from "./rollup";
import { getSums, runHierarchySums } from "./sums";
import { getItemTable } from "./table";

type Ws = Awaited<ReturnType<typeof workspace>>;
let ws: Ws, owner: Actor, lead: Actor, sales: string, hierarchy: string;
const items = new Map<string, string>();
const codes = new Map<number, string>();
const [FEB, MARCH] = ["2026-02-01", "2026-03-01"];

beforeAll(async () => {
  ws = await workspace("hierarchy-rollup");
  owner = ws.actor(await ws.person("owner"), "owner");
  lead = ws.actor(await ws.person("member"), "member");
  const tree = { name: "Sales", from: "2026-01", file: "Item,Parent,Owner email\nGroup,,\nDACH,Group,\nNordics,Group,\nGermany,DACH,\nAustria,DACH,\n" };
  hierarchy = (await createHierarchy(owner, { ...tree, previewKey: (await previewHierarchy(owner, tree)).previewKey })).id;
  for (const i of (await getHierarchy(owner, hierarchy)).items) items.set(i.name, i.id);
  sales = (await attachNumber(owner, { hierarchyId: hierarchy, name: "Revenue", rule: "added_up", period: "month" })).id;
  await giveItemAccess(owner, { itemId: items.get("Group"), personId: owner.personId });
  for (const period of [FEB, MARCH]) {
    await enter("Germany", 100, period);
    await enter("Nordics", 5, period);
    await enter("DACH", 180, period);
  }
  await runHierarchySums();
});
afterAll(async () => ws.cleanup());

const cell = async (item: string) =>
  (await db().from("metrics").select("id").eq("hierarchy_item_id", items.get(item)!).eq("hierarchy_number_id", sales).single().throwOnError()).data!.id as number;

async function enter(item: string, value: number, period: string) {
  const metric = await cell(item);
  const code = codes.get(metric) ?? (await ws.token(metric, owner.personId!));
  codes.set(metric, code);
  const quiet = { notifyCorrection: async () => {}, afterValue: async () => [] };
  expect(await submitValue({ source: "api", sender: code, text: String(value), value: { value }, period }, quiet)).toMatchObject({ ok: true });
}

const sumsOf = async (who: Actor, period: string) => {
  const found = await getSums(who, { numberId: sales, itemIds: [items.get("Group")!, items.get("DACH")!], periodStarts: [period] });
  return Object.fromEntries(found.map((s) => [s.itemId === items.get("Group") ? "Group" : "DACH", [s.value, s.countIn, s.countOf]]));
};
const set = (who: Actor, ownCounts: boolean, from: string) => setRollUp(who, { hierarchyId: hierarchy, numberId: sales, ownCounts, from });

describe("which figure rolls up", () => {
  it("adds up what is below unless it says otherwise", async () => {
    expect(await sumsOf(owner, MARCH)).toEqual({ Group: [105, 2, 3], DACH: [100, 1, 2] });
  });

  it("is changed by Owners and Admins only, for a number that is added up", async () => {
    await expect(set(lead, true, MARCH)).rejects.toThrow(Forbidden);
    await expect(listRollUps(lead, hierarchy, [sales])).rejects.toThrow(Forbidden);
    await expect(set(owner, "yes" as never, MARCH)).rejects.toThrow(Refused);
    await expect(set(owner, true, "soon")).rejects.toThrow(Refused);
    const own = (await attachNumber(owner, { hierarchyId: hierarchy, name: "Mood", rule: "own", period: "month" })).id;
    await expect(setRollUp(owner, { hierarchyId: hierarchy, numberId: own, ownCounts: true, from: MARCH })).rejects.toThrow(Refused);
  });

  it("counts an own figure as complete from the chosen period on, and leaves the item's own count", async () => {
    await set(owner, true, "2026-03-17");
    expect(await listRollUps(owner, hierarchy, [sales])).toEqual({ [sales]: [{ fromPeriod: MARCH, ownCounts: true }] });
    // Nothing old is shown while it is worked out again.
    expect((await sumsOf(owner, MARCH)).Group[0]).toBeNull();
    await runHierarchySums();
    expect(await sumsOf(owner, MARCH)).toEqual({ Group: [185, 3, 3], DACH: [100, 1, 2] });
    expect(await sumsOf(owner, FEB)).toEqual({ Group: [105, 2, 3], DACH: [100, 1, 2] });
    const t = await getItemTable(owner, { itemId: items.get("Group")!, period: MARCH });
    expect(t.ownCounts).toBe(true);
    expect(t.below.find((r) => r.name === "DACH")).toMatchObject({ own: 180, ownRollsUp: true, sum: { value: 100, countIn: 1, countOf: 2 } });
    expect(t.below.find((r) => r.name === "DACH")?.slug).toBeTruthy();
    const log = await db().from("audit_events").select("id").eq("workspace_id", owner.workspaceId!).eq("kind", "hierarchy.rollup_changed").throwOnError();
    expect(log.data).toHaveLength(1);
  });

  it("keeps the sums when the person who made the setting is erased", async () => {
    await db().from("hierarchy_rollups").update({ created_by: null }).eq("workspace_id", owner.workspaceId!).throwOnError();
    expect(await sumsOf(owner, MARCH)).toEqual({ Group: [185, 3, 3], DACH: [100, 1, 2] });
  });

  it("follows a new own figure", async () => {
    await enter("DACH", 200, MARCH);
    await runHierarchySums();
    expect((await sumsOf(owner, MARCH)).Group).toEqual([205, 3, 3]);
  });

  it("shows a sum with an own figure in it only to someone who may see that figure", async () => {
    // The leaves below Group, and Group, but not DACH's own figure.
    await db().from("metrics").update({ owner_id: lead.personId }).in("id", [await cell("Germany"), await cell("Austria"), await cell("Nordics")]).throwOnError();
    expect((await sumsOf(lead, FEB)).Group).toEqual([105, 2, 3]);
    expect((await sumsOf(lead, MARCH)).Group).toBeUndefined();
  });

  it("goes back to what is below from a later period, and replaces later changes", async () => {
    await set(owner, false, MARCH);
    await runHierarchySums();
    expect((await sumsOf(owner, MARCH)).Group).toEqual([105, 2, 3]);
    await set(owner, true, "2026-04-01");
    await set(owner, false, FEB);
    expect(await listRollUps(owner, hierarchy, [sales])).toEqual({});
  });

  const stored = async () => ({
    rows: (await db().from("hierarchy_rollups").select("from_period, own_counts").eq("number_id", sales).order("from_period").throwOnError()).data,
    lines: (await db().from("audit_events").select("id").eq("workspace_id", owner.workspaceId!).eq("kind", "hierarchy.rollup_changed").throwOnError()).data!.length,
  });

  it("logs one line for saves made at once, and changes nothing when the line cannot be written", async () => {
    const before = await stored();
    await Promise.all([1, 2, 3, 4, 5].map(() => set(owner, true, MARCH)));
    const after = await stored();
    expect(after).toEqual({ rows: [{ from_period: MARCH, own_counts: true }], lines: before.lines + 1 });
    // An event the database refuses (its id is taken): the delete and insert of the same save are undone with it.
    const taken = (await db().from("audit_events").select("*").eq("workspace_id", owner.workspaceId!).limit(1).single().throwOnError()).data!;
    const { error } = await db().rpc("set_hierarchy_rollup", { p_workspace: owner.workspaceId, p_number: sales, p_from: FEB, p_counts: true, p_person: owner.personId, p_event: { ...taken, kind: "hierarchy.rollup_changed", actor_id: owner.personId } });
    expect(error).not.toBeNull();
    expect(await stored()).toEqual(after);
  });

  it("takes the latest change at or before a period", () => {
    const changes = [{ fromPeriod: MARCH, ownCounts: true }, { fromPeriod: "2026-05-01", ownCounts: false }];
    expect([FEB, MARCH, "2026-04-01", "2026-05-01"].map((p) => ownCountsAt(changes, p))).toEqual([false, true, true, false]);
  });
});
