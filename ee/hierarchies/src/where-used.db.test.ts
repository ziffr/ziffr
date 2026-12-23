// Where used for a Hierarchy cell against the database (spec 0120 and 0131; GLOSSARY: Where used, Hierarchy, Hierarchy
// Item, Hierarchy Number): the Hierarchy, item and number, the added-up figures above, the items below, the roll-up
// setting, what each person and an Access Key are given, the structure without names, and an Installation without it.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { actorForSecret, createAccessKey } from "@ziffr/core/access-keys";
import type { Actor, KeyActor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { unregisterHierarchyFlow } from "@ziffr/core/hierarchy-flow-hook";
import { metricFlow, metricFlowStructure, metricFlowWithKey, type MetricFlow } from "@ziffr/core/metric-flow";
import { periodStart, shiftPeriod } from "@ziffr/core/periods";
import { submitValue } from "@ziffr/core/submissions";
import { organisationIdOf, workspace } from "@ziffr/core/test/db-fixtures";
import { workspaceToday } from "@ziffr/core/workspace-clock";
import { createHierarchy, getHierarchy, previewHierarchy } from "./hierarchies";
import { attachNumber, giveItemAccess } from "./numbers";
import { setRollUp } from "./rollup";
import { runHierarchySums } from "./sums";
import { registerHierarchyWhereUsed } from "./where-used";

type Ws = Awaited<ReturnType<typeof workspace>>;
let ws: Ws, owner: Actor, member: Actor, lead: Actor, hierarchy: string, revenue: string, month: string;
const items = new Map<string, string>();
const codes = new Map<number, string>();
let signedIn: string | undefined;

const cellOf = async (item: string) => (await db().from("metrics").select("id, slug").eq("hierarchy_item_id", items.get(item)!).eq("hierarchy_number_id", revenue).single().throwOnError()).data as { id: number; slug: string };
async function enter(item: string, value: number) {
  const { id } = await cellOf(item);
  const code = codes.get(id) ?? (await ws.token(id, owner.personId!));
  codes.set(id, code);
  const quiet = { notifyCorrection: async () => {}, afterValue: async () => [] };
  expect(await submitValue({ source: "api", sender: code, text: String(value), value: { value }, period: month }, quiet)).toMatchObject({ ok: true });
}
const flowOf = async (item: string, who = owner) => metricFlow(who, (await cellOf(item)).id);
const all = (flow: MetricFlow) => [...flow.nodes, ...flow.left];
/** The Hierarchy boxes as [name or count, figure, note], by kind. */
const boxes = (flow: MetricFlow, kind: string) => all(flow).filter((n) => n.kind === kind).sort((a, b) => (a.step ?? 0) - (b.step ?? 0) || (a.name ?? "").localeCompare(b.name ?? "")).map((n) => [n.name, n.figure?.value, n.note]);

beforeAll(async () => {
  registerHierarchyWhereUsed();
  ws = await workspace("hierarchy-where-used");
  owner = ws.actor(await ws.person("owner"), "owner");
  member = ws.actor(await ws.person("member"), "member");
  lead = ws.actor(await ws.person("member"), "member");
  const tree = { name: "Sales", from: "2026-01", file: "Item,Parent,Owner email\nGroup,,\nDACH,Group,\nNordics,Group,\nGermany,DACH,\nAustria,DACH,\nSweden,Nordics,\n" };
  hierarchy = (await createHierarchy(owner, { ...tree, previewKey: (await previewHierarchy(owner, tree)).previewKey })).id;
  for (const i of (await getHierarchy(owner, hierarchy)).items) items.set(i.name, i.id);
  revenue = (await attachNumber(owner, { hierarchyId: hierarchy, name: "Revenue", rule: "added_up", period: "month" })).id;
  await giveItemAccess(owner, { itemId: items.get("Group"), personId: owner.personId });
  await giveItemAccess(owner, { itemId: items.get("DACH"), personId: lead.personId });
  month = shiftPeriod(periodStart(await workspaceToday(ws.id), "month", 1), "month", -1);
  await enter("Germany", 100);
  await enter("Austria", 20);
  await enter("Sweden", 7);
  await runHierarchySums();
});
afterAll(async () => {
  await db().from("organisation_admins").delete().eq("person_id", owner.personId!);
  if (signedIn) await db().auth.admin.deleteUser(signedIn);
  await ws.cleanup();
});

describe("Where used for a Hierarchy cell", () => {
  it("shows a leaf its Hierarchy, item and number and every added-up figure up to the top", async () => {
    const flow = await flowOf("Germany");
    expect(boxes(flow, "hierarchy")).toEqual([["Sales", undefined, "Germany, Revenue"]]);
    expect(boxes(flow, "added-up")).toEqual([["DACH, Revenue", 120, "Added up"], ["Group, Revenue", 127, "Added up"]]);
    expect(boxes(flow, "item-below")).toEqual([]);
    expect(all(flow).find((n) => n.kind === "added-up")!.link).toEqual({ id: items.get("DACH"), slug: revenue });
    const centre = flow.nodes.find((n) => n.column === 2)!.id;
    const dach = all(flow).find((n) => n.name === "DACH, Revenue")!.id;
    expect(flow.edges).toContainEqual({ from: centre, to: dach });
    expect(flow.edges).toContainEqual({ from: dach, to: all(flow).find((n) => n.name === "Group, Revenue")!.id });
  });

  it("shows a middle item the sum above and the items below, the top only the items below", async () => {
    const dach = await flowOf("DACH");
    expect(boxes(dach, "hierarchy")).toEqual([["Sales", 120, "DACH, Revenue · added up from below"]]);
    expect(boxes(dach, "added-up")).toEqual([["Group, Revenue", 127, "Added up · adds up what is below DACH, not its own figure"]]);
    expect(boxes(dach, "item-below")).toEqual([["Austria, Revenue", 20, "Adds up into DACH"], ["Germany, Revenue", 100, "Adds up into DACH"]]);
    const top = await flowOf("Group");
    expect(boxes(top, "added-up")).toEqual([]);
    expect(boxes(top, "item-below")).toEqual([["DACH, Revenue", 120, "Adds up into Group"], ["Nordics, Revenue", 7, "Adds up into Group"]]);
  });

  it("changes the figure above when one leaf value changes", async () => {
    await enter("Germany", 150);
    await runHierarchySums();
    expect(boxes(await flowOf("Germany"), "added-up").map((b) => b[1])).toEqual([170, 177]);
    await enter("Germany", 100);
    await runHierarchySums();
  });

  it("follows the number's roll-up setting", async () => {
    await enter("DACH", 500);
    await runHierarchySums();
    // Off: the figure above adds up what is below DACH.
    expect(boxes(await flowOf("Germany"), "added-up").map((b) => b[1])).toEqual([120, 127]);
    await setRollUp(owner, { hierarchyId: hierarchy, numberId: revenue, ownCounts: true, from: "2026-01-01" });
    await runHierarchySums();
    expect(boxes(await flowOf("DACH"), "added-up")).toEqual([["Group, Revenue", 507, "Added up · takes DACH’s own figure"]]);
    // From a leaf the line stops at DACH: the level above takes DACH's own figure instead.
    expect(boxes(await flowOf("Germany"), "added-up")).toEqual([["DACH, Revenue", 120, "Added up · the level above takes DACH’s own figure instead"]]);
    await setRollUp(owner, { hierarchyId: hierarchy, numberId: revenue, ownCounts: false, from: "2026-01-01" });
    await runHierarchySums();
  });

  it("names and counts nothing outside a person's branch", async () => {
    for (const item of ["DACH", "Germany"]) {
      const flow = await flowOf(item, lead);
      const text = JSON.stringify(flow);
      for (const secret of ["Group", "Nordics", "Sweden", items.get("Group")!, items.get("Nordics")!]) expect(text).not.toContain(secret);
      expect(all(flow).map((n) => n.figure?.value)).not.toContain(127);
    }
    expect(boxes(await flowOf("Germany", lead), "added-up")).toEqual([["DACH, Revenue", 120, "Added up"]]);
    expect(boxes(await flowOf("DACH", lead), "added-up")).toEqual([]);
    expect(boxes(await flowOf("DACH", lead), "item-below").map((b) => b[0])).toEqual(["Austria, Revenue", "Germany, Revenue"]);
    // Someone with no Item Access is not given the cell at all.
    await expect(flowOf("Germany", member)).rejects.toThrow();
  });

  it("says nothing of items below that a person may not see", async () => {
    // The Owner of the DACH cell sees it, and nothing below it.
    const cell = await cellOf("DACH");
    await db().from("metrics").update({ owner_id: member.personId }).eq("id", cell.id).throwOnError();
    const flow = await flowOf("DACH", member);
    expect(boxes(flow, "item-below")).toEqual([]);
    expect(boxes(flow, "added-up")).toEqual([]);
    expect(boxes(flow, "hierarchy")).toEqual([["Sales", undefined, "DACH, Revenue"]]);
    const text = JSON.stringify(flow);
    for (const secret of ["Germany", "Austria", "Group"]) expect(text).not.toContain(secret);
  });

  it("gives an Access Key the names it may see and no figures", async () => {
    const { secret } = await createAccessKey(lead, { name: "Flow", scopes: ["metrics:read"], expiresOn: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) });
    const flow = await metricFlowWithKey((await actorForSecret(secret)) as KeyActor, (await cellOf("Germany")).slug);
    expect(boxes(flow, "added-up")).toEqual([["DACH, Revenue", undefined, "Added up"]]);
    expect(all(flow).some((n) => n.figure)).toBe(false);
    expect(JSON.stringify(flow)).not.toContain("Group");
  });

  it("draws the structure with counts and no names or figures", async () => {
    // An Organisation Admin who has just signed in.
    const password = `pw-${randomUUID()}`, email = `where-used-${randomUUID().slice(0, 8)}@example.test`;
    const { data } = await db().auth.admin.createUser({ email, password, email_confirm: true });
    signedIn = data.user!.id;
    await db().from("profiles").update({ auth_user_id: signedIn }).eq("id", owner.personId!).throwOnError();
    const headers = { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY!, "content-type": "application/json" };
    expect((await fetch(`${process.env.SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: "POST", headers, body: JSON.stringify({ email, password }) })).ok).toBe(true);
    await db().from("organisation_admins").insert({ organisation_id: await organisationIdOf(ws.id), person_id: owner.personId }).throwOnError();
    const flow = await metricFlowStructure(owner, (await cellOf("DACH")).id, { sessionStartedAt: new Date() });
    const tree = all(flow).filter((n) => ["hierarchy", "added-up", "item-below"].includes(n.kind));
    expect(tree.map((n) => [n.kind, n.count]).sort()).toEqual([["added-up", 1], ["hierarchy", 1], ["item-below", 2]]);
    expect(tree.every((n) => n.unseen && !n.name && !n.link && !n.note && !n.figure)).toBe(true);
    for (const secret of ["Sales", "Germany", "Group", "Revenue"]) expect(JSON.stringify(flow)).not.toContain(secret);

    // With the roll-up setting on and an own figure at DACH the app stops a leaf's line there. The structure counts the
    // tree alone, so it cannot tell whether that figure exists.
    const counted = async () => all(await metricFlowStructure(owner, (await cellOf("Germany")).id, { sessionStartedAt: new Date() })).filter((n) => ["hierarchy", "added-up"].includes(n.kind)).map((n) => [n.kind, n.count]).sort();
    await setRollUp(owner, { hierarchyId: hierarchy, numberId: revenue, ownCounts: true, from: "2026-01-01" });
    await runHierarchySums();
    expect(boxes(await flowOf("Germany"), "added-up")).toHaveLength(1);
    expect(await counted()).toEqual([["added-up", 2], ["hierarchy", 1]]);
    await setRollUp(owner, { hierarchyId: hierarchy, numberId: revenue, ownCounts: false, from: "2026-01-01" });
    await runHierarchySums();
  });

  it("is left as it was where Hierarchies are not there", async () => {
    unregisterHierarchyFlow();
    const flow = await flowOf("DACH");
    expect(all(flow).filter((n) => ["hierarchy", "added-up", "item-below"].includes(n.kind))).toEqual([]);
    expect(flow.nodes.length).toBeGreaterThan(0);
    registerHierarchyWhereUsed();
  });
});
