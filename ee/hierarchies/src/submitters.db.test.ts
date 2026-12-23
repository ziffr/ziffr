// Who submits for an item and everything below it, against the database (GLOSSARY: Submitter, Hierarchy cell; spec 0131):
// which cells change, that nothing else does, that nothing is sent, and who may.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { visibleMetricIds } from "@ziffr/core/access";
import { Forbidden, type Actor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { getMetrics } from "@ziffr/core/workspace-data";
import { createHierarchy, getHierarchy, previewHierarchy } from "./hierarchies";
import { attachNumber } from "./numbers";
import { applySubmitterChange, previewSubmitterChange, submitterPicks, type SubmitterRequest } from "./submitters";

type Ws = Awaited<ReturnType<typeof workspace>>;
let ws: Ws, other: Ws, owner: Actor, admin: Actor, member: Actor, hierarchy: string, revenue: string;
const items = new Map<string, string>();

beforeAll(async () => {
  ws = await workspace("cell-submitters");
  other = await workspace("cell-submitters-other");
  owner = ws.actor(await ws.person("owner"), "owner");
  admin = ws.actor(await ws.person("admin"), "admin");
  member = ws.actor(await ws.person("member"), "member");
  const tree = { name: "Sales", from: "2026-01", file: "Item,Parent,Owner email\nGroup,,\nDACH,Group,\nNordics,Group,\nGermany,DACH,\n" };
  hierarchy = (await createHierarchy(owner, { ...tree, previewKey: (await previewHierarchy(owner, tree)).previewKey })).id;
  for (const i of (await getHierarchy(owner, hierarchy)).items) items.set(i.name, i.id);
  revenue = (await attachNumber(owner, { hierarchyId: hierarchy, name: "Revenue", rule: "added_up" })).id;
  await attachNumber(owner, { hierarchyId: hierarchy, name: "Costs", rule: "own" });
});
afterAll(async () => {
  await ws.cleanup();
  await other.cleanup();
});

const request = (over: Partial<SubmitterRequest> = {}): SubmitterRequest => ({ hierarchyId: hierarchy, itemId: items.get("DACH"), numberId: null, personIds: [member.personId], remove: false, ...over });
/** "Item" of every cell the person submits for. */
async function submits(person: string): Promise<string[]> {
  const { data } = await db().from("tokens").select("metric_id").eq("workspace_id", ws.id).eq("submitter_id", person).throwOnError();
  const byId = new Map([...items].map(([name, id]) => [id, name]));
  const metrics = await getMetrics(ws.id);
  return (data ?? []).map((t) => byId.get(metrics.find((m) => m.id === t.metric_id)!.hierarchy_item_id!)!).sort();
}
const logged = async (kind: string) => (await db().from("audit_events").select("id").eq("workspace_id", ws.id).eq("kind", kind).throwOnError()).data!.length;

describe("Submitters for an item and everything below it", () => {
  it("previews without changing, then adds them, sends nothing and logs each", async () => {
    expect(await previewSubmitterChange(admin, request())).toEqual({ cells: 4, submitters: 4, of: 4 });
    expect(await submits(member.personId!)).toEqual([]);

    expect(await applySubmitterChange(admin, request())).toEqual({ cells: 4, submitters: 4, of: 4 });
    expect(await submits(member.personId!)).toEqual(["DACH", "DACH", "Germany", "Germany"]);
    expect(await logged("metric.submitter_added")).toBe(4);
    for (const table of ["prompts", "deliveries"] as const) {
      expect((await db().from(table).select("id").eq("workspace_id", ws.id).throwOnError()).data).toEqual([]);
    }
    // Being named shows no cell.
    const seen = await visibleMetricIds(ws.id, member.personId!, await getMetrics(ws.id));
    expect(seen.size).toBe(0);
    // Again: nothing left to do.
    expect(await applySubmitterChange(admin, request())).toEqual({ cells: 0, submitters: 0, of: 4 });
    expect(await logged("metric.submitter_added")).toBe(4);
  });

  it("takes them off one number, leaving the other and what is above", async () => {
    await applySubmitterChange(owner, request({ itemId: items.get("Group"), numberId: revenue, personIds: [owner.personId, member.personId] }));
    expect(await applySubmitterChange(owner, request({ numberId: revenue, remove: true }))).toEqual({ cells: 2, submitters: 2, of: 2 });
    expect(await submits(member.personId!)).toEqual(["DACH", "Germany", "Group", "Nordics"]);
    expect(await submits(owner.personId!)).toEqual(["DACH", "Germany", "Group", "Nordics"]);
    expect(await logged("metric.submitter_removed")).toBe(2);
  });

  it("is for Owners and Admins of this Workspace, about its own people and items", async () => {
    await expect(applySubmitterChange(member, request())).rejects.toBeInstanceOf(Forbidden);
    await expect(submitterPicks(member)).rejects.toBeInstanceOf(Forbidden);
    await expect(applySubmitterChange({ ...admin, role: "admin", personId: member.personId }, request())).rejects.toBeInstanceOf(Forbidden);
    const stranger = await other.person("owner");
    await expect(applySubmitterChange(owner, request({ personIds: [stranger] }))).rejects.toBeInstanceOf(Forbidden);
    await expect(applySubmitterChange(other.actor(stranger, "owner"), request())).rejects.toThrow(/not found/i);
    await expect(applySubmitterChange(owner, request({ itemId: "Germany" }))).rejects.toThrow(/not found/i);
    await expect(applySubmitterChange(owner, request({ personIds: Array.from({ length: 21 }, (_, i) => `p${i}`) }))).rejects.toThrow(/1 to 20/);
    expect((await submitterPicks(owner)).map((p) => p.id)).toContain(member.personId);
  });
});
