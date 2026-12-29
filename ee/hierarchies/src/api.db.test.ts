// Hierarchy definitions through a key, against the database (spec 0142; GLOSSARY: Hierarchy): an Owner's or Admin's key with
// the scope makes and changes them, everyone else is refused, and Item Access stays out of reach.
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Forbidden, hierarchyDefinerOf, type Actor, type KeyActor, type Scope } from "@ziffr/core/actor";
import { actorForKey, createAccessKey } from "@ziffr/core/access-keys";
import { changeMetricsWithKey } from "@ziffr/core/api-metric-changes";
import { setMetricArchivedWithKey } from "@ziffr/core/api-metrics";
import { db } from "@ziffr/core/db";
import { getItemShares } from "@ziffr/core/hierarchy-access";
import { insertRow, logCalls, rowsOf, workspace } from "@ziffr/core/test/db-fixtures";
import { changeHierarchyWithKey, createHierarchyWithKey, HIERARCHY_WRITES_PER_DAY, readHierarchyDefinitionWithKey } from "./api";
import { getHierarchy } from "./hierarchies";
import { giveItemAccess } from "./numbers";
import { readHierarchiesWithKey } from "./table";

type Ws = Awaited<ReturnType<typeof workspace>>;
let ws: Ws, other: Ws, owner: Actor, member: Actor, otherOwner: Actor;
// A real key for the Audit and Access Logs' rows; the other actors read only the id and the scopes.
let keyId: number;
const key = (a: Actor, ...scopes: Scope[]): KeyActor => ({ ...a, key: { id: String(keyId), scopes } });
const writes = (a: Actor) => key(a, "metrics:read", "workspace:write");
const tree = { name: "Sales", from: "2026-01", file: "Item,Parent,Owner email\nGroup,,\nDACH,Group,\n" };

beforeAll(async () => {
  ws = await workspace("hierarchy-key");
  other = await workspace("hierarchy-key-other");
  owner = ws.actor(await ws.person("owner"), "owner");
  member = ws.actor(await ws.person("member"), "member");
  otherOwner = other.actor(await other.person("owner"), "owner");
  const { secret } = await createAccessKey(owner, { name: "Agent", scopes: ["metrics:read", "workspace:write"], expiresOn: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10) });
  keyId = Number(((await actorForKey(secret)) as KeyActor).key.id);
});
afterAll(async () => {
  await ws.cleanup();
  await other.cleanup();
});

describe("Hierarchy definitions through a key", () => {
  it("previews, creates, changes items and numbers, and reads the definition back", async () => {
    const preview = await createHierarchyWithKey(writes(owner), tree);
    expect(preview.id).toBeNull();
    expect(await readHierarchiesWithKey(writes(owner))).toEqual([]);
    const { id } = await createHierarchyWithKey(writes(owner), { ...tree, previewKey: preview.preview!.previewKey });
    expect((await readHierarchiesWithKey(writes(owner))).map((h) => h.id)).toEqual([id]);

    const added = await changeHierarchyWithKey(writes(owner), id!, { change: "add_number", name: "Revenue", rule: "added_up", unit: "EUR" });
    let def = await readHierarchyDefinitionWithKey(writes(owner), id!);
    const group = def.items.find((i) => i.name === "Group")!.id;
    await changeHierarchyWithKey(writes(owner), id!, { change: "add_item", version: def.version, from: "2026-02", name: "Nordics", parentId: group });
    await changeHierarchyWithKey(writes(owner), id!, { change: "edit_number", numberId: added.id!, name: "Sales" });
    await changeHierarchyWithKey(writes(owner), id!, { change: "set_roll_up", numberId: added.id!, ownCounts: true, from: "2026-03" });
    def = await readHierarchyDefinitionWithKey(writes(owner), id!);
    expect(def.items.map((i) => i.name)).toEqual(["DACH", "Group", "Nordics"]);
    expect(def.numbers).toMatchObject([{ name: "Sales", unit: "EUR", rule: "added_up", polarity: "higher", rollUps: [{ fromPeriod: "2026-03-01", ownCounts: true }] }]);
    expect(await rowsOf("metrics", { hierarchy_number_id: added.id! })).toHaveLength(3);

    const nordics = def.items.find((i) => i.name === "Nordics")!.id;
    // Moving changes who sees the item: access given on the new parent flows down to it.
    const dach = def.items.find((i) => i.name === "DACH")!.id;
    await giveItemAccess(owner, { itemId: dach, personId: member.personId });
    const seen = async () => (await getItemShares(ws.id)).filter((s) => s.user_id === member.personId).length;
    expect(await seen()).toBe(1);
    const move = { change: "move_item" as const, version: def.version, from: "2026-04", itemId: nordics, parentId: dach };
    const sharing = key(owner, "metrics:read", "workspace:write", "shares:write");
    await expect(changeHierarchyWithKey(writes(owner), id!, move)).rejects.toBeInstanceOf(Forbidden);
    await expect(changeHierarchyWithKey(sharing, id!, move, { assistant: true })).rejects.toThrow("An assistant does not move");
    expect(await seen()).toBe(1);
    await changeHierarchyWithKey(sharing, id!, move);
    expect(await seen()).toBe(2);
    def = await readHierarchyDefinitionWithKey(writes(owner), id!);
    const end = { change: "end_item" as const, version: def.version, from: "2026-05", itemId: nordics };
    await expect(changeHierarchyWithKey(writes(owner), id!, end)).rejects.toBeInstanceOf(Forbidden);
    await expect(changeHierarchyWithKey(sharing, id!, end, { assistant: true })).rejects.toThrow("An assistant does not end");
    await changeHierarchyWithKey(sharing, id!, end);
    await expect(changeHierarchyWithKey(writes(owner), id!, { change: "remove_number", numberId: added.id! }, { assistant: true })).rejects.toThrow("An assistant does not remove");
    expect((await readHierarchyDefinitionWithKey(writes(owner), id!)).removedNumbers).toEqual([]);
    await changeHierarchyWithKey(writes(owner), id!, { change: "remove_number", numberId: added.id! });
    def = await readHierarchyDefinitionWithKey(writes(owner), id!);
    expect([def.numbers, def.removedNumbers.map((n) => n.name)]).toEqual([[], ["Sales"]]);
    // Every change is named as the key's in the Audit Log.
    const events = await rowsOf("audit_events", { workspace_id: ws.id, kind: "hierarchy.item_added" });
    expect(events.map((e) => e.access_key_id)).toEqual([keyId]);

    await expect(changeHierarchyWithKey(writes(owner), id!, { change: "set_tell_leads", numberId: added.id!, on: true }, { assistant: true })).rejects.toThrow("An assistant does not");
    await expect(readHierarchyDefinitionWithKey(writes(otherOwner), id!)).rejects.toThrow("not found");
    await expect(changeHierarchyWithKey(writes(otherOwner), id!, { change: "restore_number", numberId: added.id! })).rejects.toThrow("not found");
  });

  it("keeps an assistant's key from moving, ending, removing and the message to leads, however the call came in", async () => {
    const preview = await createHierarchyWithKey(writes(owner), { ...tree, name: "Kinds" });
    const { id } = await createHierarchyWithKey(writes(owner), { ...tree, name: "Kinds", previewKey: preview.preview!.previewKey });
    const { id: numberId } = await changeHierarchyWithKey(writes(owner), id!, { change: "add_number", name: "Cost", rule: "added_up" });
    const def = await readHierarchyDefinitionWithKey(writes(owner), id!);
    const itemId = def.items.find((i) => i.name === "DACH")!.id;
    const { secret } = await createAccessKey(owner, { name: "Helper", scopes: ["metrics:read", "workspace:write"], expiresOn: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10) });
    const helper = ((await actorForKey(secret)) as KeyActor).key.id;
    const client = `zc_${randomBytes(11).toString("hex")}`;
    await insertRow("oauth_clients", { id: client, name: "Claude", redirect_uris: ["http://127.0.0.1/cb"] });
    await db().from("access_keys").update({ kind: "assistant", oauth_client_id: client }).eq("id", Number(helper)).throwOnError();
    // The row alone says it is an assistant's: the call says nothing, and the Actor claims the scope for moving.
    const actor: KeyActor = { ...owner, key: { id: helper, scopes: ["metrics:read", "workspace:write", "shares:write"] } };

    await expect(changeHierarchyWithKey(actor, id!, { change: "move_item", version: def.version, from: "2026-04", itemId, parentId: null })).rejects.toThrow("An assistant does not move");
    await expect(changeHierarchyWithKey(actor, id!, { change: "end_item", version: def.version, from: "2026-01", itemId })).rejects.toThrow("An assistant does not end");
    await expect(changeHierarchyWithKey(actor, id!, { change: "remove_number", numberId: numberId! })).rejects.toThrow("An assistant does not remove");
    await expect(changeHierarchyWithKey(actor, id!, { change: "set_tell_leads", numberId: numberId!, on: true })).rejects.toThrow("An assistant does not turn on");
    const after = await readHierarchyDefinitionWithKey(writes(owner), id!);
    expect([after.version, after.removedNumbers, after.numbers.map((n) => n.tellLeads)]).toEqual([def.version, [], [false]]);
    // Nor does it archive a cell, one at a time or many; a program's key and a call through MCP are told apart.
    const cell = (await rowsOf("metrics", { hierarchy_number_id: numberId! }))[0] as { slug: string };
    const writer: KeyActor = { ...owner, key: { id: helper, scopes: ["metrics:read", "metrics:write"] } };
    const program = key(owner, "metrics:read", "metrics:write");
    await expect(setMetricArchivedWithKey(writer, cell.slug, true)).rejects.toThrow("An assistant does not archive");
    await expect(setMetricArchivedWithKey(program, cell.slug, true, { assistant: true })).rejects.toThrow("An assistant does not archive");
    for (const [who, opts] of [[writer, {}], [program, { assistant: true }], [owner, { noPeopleSteps: true }]] as const) {
      for (const dry_run of [true, false]) {
        const many = await changeMetricsWithKey(who, { change: "archive", metrics: [cell.slug], dry_run }, undefined, opts);
        expect([many.changed, many.cannot, many.metrics[0].reason]).toEqual([0, 1, expect.stringContaining("An assistant does not archive")]);
      }
    }
    expect((await rowsOf("metrics", { slug: cell.slug }))[0]).toMatchObject({ archived_at: null });
    expect((await changeMetricsWithKey(program, { change: "archive", metrics: [cell.slug], dry_run: true })).changed).toBe(1);
    // Turning the message off only quiets it, so that stays open to it.
    await changeHierarchyWithKey(actor, id!, { change: "set_tell_leads", numberId: numberId!, on: false });
  });

  it("refuses a key without the scope, a Member's key, and a key on the screens' own functions", async () => {
    await expect(createHierarchyWithKey(key(owner, "metrics:read", "metrics:write"), tree)).rejects.toBeInstanceOf(Forbidden);
    await expect(createHierarchyWithKey(writes(member), tree)).rejects.toBeInstanceOf(Forbidden);
    // The held role is not taken on trust: a Member's Actor that claims to be an Owner is read again.
    await expect(getHierarchy(hierarchyDefinerOf(writes({ ...member, role: "owner" })), "x")).rejects.toBeInstanceOf(Forbidden);
    await expect(getHierarchy({ ...owner, viaKey: true }, "x")).rejects.toBeInstanceOf(Forbidden);
  });

  it("stops after the day's writes", async () => {
    await logCalls(keyId, HIERARCHY_WRITES_PER_DAY, { method: "POST", route: "/api/v1/hierarchies", status: 200 });
    await expect(createHierarchyWithKey(writes(owner), { ...tree, name: "Second", previewKey: "x" })).rejects.toThrow("Try again later");
  });
});
