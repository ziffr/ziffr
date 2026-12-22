// Hierarchies against the database (GLOSSARY: Hierarchy; spec 0131): the preview writes nothing, the confirm makes what it
// showed, a change keeps earlier months, and only Owners and Admins see or change anything.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Forbidden, type Actor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { removeMember } from "@ziffr/core/handover";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { addItem, createHierarchy, endItem, getHierarchy, listHierarchies, moveItem, previewHierarchy } from "./hierarchies";
import { placesIn } from "./tree";

type Ws = Awaited<ReturnType<typeof workspace>>;
let ws: Ws, other: Ws, owner: Actor, admin: Actor, member: Actor;
beforeAll(async () => {
  ws = await workspace("hierarchies");
  other = await workspace("hierarchies-other");
  owner = ws.actor(await ws.person("owner"), "owner");
  admin = ws.actor(await ws.person("admin"), "admin");
  member = ws.actor(await ws.person("member", { email: "member@hierarchies.test" }), "member");
});
afterAll(async () => {
  await ws.cleanup();
  await other.cleanup();
});

const input = { name: "Sales", from: "2026-01", file: "Item,Parent,Owner email\nGroup,,\nDACH,Group,member@hierarchies.test\nNordics,Group,nobody@x.test\nGermany,DACH,\n" };
const count = async (table: string) => (await db().from(table).select("*", { count: "exact", head: true }).eq("workspace_id", ws.id).throwOnError()).count;

describe("a Hierarchy", () => {
  it("is previewed without writing, made as shown, and changed from a month on", async () => {
    const preview = await previewHierarchy(owner, input);
    expect(preview.items.map((i) => i.level)).toEqual([1, 2, 2, 3]);
    expect(preview.notes).toHaveLength(1);
    expect(await count("hierarchies")).toBe(0);
    expect(await count("hierarchy_items")).toBe(0);
    await expect(createHierarchy(owner, { ...input, from: "2026-02", previewKey: preview.previewKey })).rejects.toThrow("since the preview");

    const { id } = await createHierarchy(owner, { ...input, previewKey: preview.previewKey });
    let h = await getHierarchy(admin, id);
    const item = (n: string) => h.items.find((i) => i.name === n)!;
    const parentOf = (n: string, month: string) => placesIn(h.places.filter((p) => p.itemId === item(n).id), month)[0]?.parentId;
    expect(item("DACH").ownerId).toBe(member.personId);
    expect(item("Nordics").ownerId).toBe(owner.personId);
    expect(await listHierarchies(owner)).toEqual([{ id, name: "Sales", items: 4 }]);
    const stored = await db().from("hierarchy_items").select("name").eq("hierarchy_id", id).throwOnError();
    expect(stored.data!.map((r) => r.name)).not.toContain("DACH");

    const base = () => ({ hierarchyId: id, version: h.version });
    await moveItem(admin, { ...base(), from: "2026-04", itemId: item("Germany").id, parentId: item("Nordics").id });
    await expect(moveItem(owner, { ...base(), from: "2026-05", itemId: item("Germany").id, parentId: null })).rejects.toThrow("changed meanwhile");
    h = await getHierarchy(owner, id);
    expect(parentOf("Germany", "2026-03-01")).toBe(item("DACH").id);
    expect(parentOf("Germany", "2026-04-01")).toBe(item("Nordics").id);

    await expect(moveItem(owner, { ...base(), from: "2026-04", itemId: item("Group").id, parentId: item("Germany").id })).rejects.toThrow("no circles");
    await expect(endItem(owner, { ...base(), from: "2026-06", itemId: item("Nordics").id })).rejects.toThrow("still sits under");
    await addItem(owner, { ...base(), from: "2026-06", name: "Austria", parentId: item("DACH").id });
    h = await getHierarchy(owner, id);
    expect(parentOf("Austria", "2026-05-01")).toBeUndefined();
    await endItem(owner, { ...base(), from: "2026-08", itemId: item("Austria").id });
    h = await getHierarchy(owner, id);
    expect(parentOf("Austria", "2026-07-01")).toBe(item("DACH").id);
    expect(parentOf("Austria", "2026-08-01")).toBeUndefined();
  });

  it("is for Owners and Admins only, and never read from another Workspace", async () => {
    const [{ id }] = await listHierarchies(owner);
    for (const run of [() => listHierarchies(member), () => getHierarchy(member, id), () => previewHierarchy(member, input), () => listHierarchies({ ...member, role: "owner" }), () => listHierarchies({ ...owner, viaKey: true })]) {
      await expect(run()).rejects.toBeInstanceOf(Forbidden);
    }
    const stranger = other.actor(await other.person("owner"), "owner");
    await expect(getHierarchy(stranger, id)).rejects.toThrow("not found");
  });

  it("hands a removed Member's items to the successor", async () => {
    const [{ id }] = await listHierarchies(owner);
    const owned = (h: Awaited<ReturnType<typeof getHierarchy>>) => h.items.find((i) => i.name === "DACH")!.ownerId;
    expect(owned(await getHierarchy(owner, id))).toBe(member.personId);
    await removeMember(owner, member.personId!, admin.personId!);
    expect(owned(await getHierarchy(owner, id))).toBe(admin.personId);
  });

  it("takes plain names only", async () => {
    const [{ id }] = await listHierarchies(owner);
    const h = await getHierarchy(owner, id);
    await expect(previewHierarchy(owner, { ...input, name: "Sales\u202e2" })).rejects.toThrow("plain text");
    await expect(previewHierarchy(owner, { ...input, name: "Other", file: "Item,Parent\nGro\u200bup,\n" })).rejects.toThrow("plain text");
    await expect(addItem(owner, { hierarchyId: id, version: h.version, from: "2026-09", name: "x\u0007y", parentId: null })).rejects.toThrow("plain text");
    await expect(addItem(owner, { hierarchyId: id, version: h.version, from: "2026-09", name: "x".repeat(121), parentId: null })).rejects.toThrow("at most 120");
  });

  it("stops at its limits, also when the database is asked directly", async () => {
    const [{ id }] = await listHierarchies(owner);
    const h = await getHierarchy(owner, id);
    const save = (over: Record<string, unknown>) => db().rpc("save_hierarchy", { p_workspace: ws.id, p_id: id, p_name: "x", p_person: owner.personId, p_version: h.version, p_items: [], p_touched: [], p_places: [], p_known: [], ...over });
    const fill = async (table: string, n: number, row: (i: number) => object) => { await db().from(table).insert(Array.from({ length: n }, (_, i) => row(i))).throwOnError(); };

    // A create that did not see every Hierarchy is refused: its name was not compared with all of them.
    expect((await save({ p_id: crypto.randomUUID(), p_version: 0 })).error?.code).toBe("ZF4H1");

    await fill("hierarchy_items", 1000 - h.items.length, (i) => ({ id: crypto.randomUUID(), workspace_id: ws.id, hierarchy_id: id, name: `n${i}` }));
    await expect(addItem(owner, { hierarchyId: id, version: h.version, from: "2026-09", name: "One more", parentId: null })).rejects.toThrow("at most 1,000 items");
    expect((await save({ p_items: [{ id: crypto.randomUUID(), name: "x", owner_id: owner.personId }] })).error?.code).toBe("ZF4H3");

    const item = h.items[0].id;
    const month = (i: number) => new Date(Date.UTC(1900, i, 1)).toISOString().slice(0, 10);
    expect((await save({ p_touched: [item], p_places: Array.from({ length: 5001 }, (_, i) => ({ item_id: item, parent_id: null, from_month: month(i), last_month: month(i) })) })).error?.code).toBe("ZF4H4");

    await fill("hierarchies", 49, (i) => ({ id: crypto.randomUUID(), workspace_id: ws.id, name: `h${i}` }));
    const all = await listHierarchies(owner);
    expect(all).toHaveLength(50);
    expect(all.find((x) => x.id === id)!.items).toBe(1000);
    expect((await save({ p_id: crypto.randomUUID(), p_version: 0, p_known: all.map((x) => x.id) })).error?.code).toBe("ZF4H2");
    await expect(previewHierarchy(owner, { ...input, name: "Fifty one" })).rejects.toThrow("at most 50");
  });
});
