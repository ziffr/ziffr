// Hierarchies (GLOSSARY: Hierarchy, Hierarchy Item; spec 0131): made from a tree file after a preview, and changed from a
// month on so that earlier months keep their place. Only Owners and Admins, as persons, see or change them (others see their items' numbers through Item Access); an Access Key or Connection never does. Names are sealed with the Workspace Key.
// Ziffr Business License, see ../../LICENSE.
import { createHash, randomUUID } from "node:crypto";
import { Forbidden, Refused, can, type Actor } from "@ziffr/core/actor";
import { audit } from "@ziffr/core/audit-log";
import type { AuditKind } from "@ziffr/core/audit-kinds";
import { db } from "@ziffr/core/db";
import { refuseInDemo } from "@ziffr/core/demo";
import { assertFeature } from "@ziffr/core/feature-access";
import { otherNameKey } from "@ziffr/core/other-names";
import { createMissingCells } from "@ziffr/core/hierarchy-cells";
import { openRows, sealRow } from "@ziffr/core/sealed-columns";
import { peopleIn } from "@ziffr/core/submissions";
import { resumeCellApprovals } from "@ziffr/core/workflow-engine";
import { personBlockedIn } from "@ziffr/core/user-block";
import { HIERARCHY_FULL, HIERARCHY_LIMITS, hierarchyName, monthBefore, monthOf, placesFrom, placesIn, placesUntil, treeProblem, type Place } from "./tree";
import { readTreeFile } from "./tree-file";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const NOT_FOUND = "That Hierarchy was not found.";
const CHANGED = "This Hierarchy changed meanwhile. Look at it again, then try once more.";

/** A person who may own an item. */
export type HierarchyPerson = { id: string; name: string; email: string };
/** An item as the screens read it. */
export type HierarchyItem = { id: string; name: string; ownerId: string | null; ownerName: string | null };
/** A Hierarchy with all its items and places. */
export type Hierarchy = { id: string; name: string; version: number; items: HierarchyItem[]; places: Place[] };

/** Whether this person may open Hierarchies: an Owner or Admin, as a person. Offers the screens; it grants nothing. */
export function mayUseHierarchies(actor: Actor): boolean {
  return !actor.key && !actor.viaKey && Boolean(actor.personId && actor.workspaceId) && (actor.role === "owner" || actor.role === "admin") && can(actor, "create");
}

/** Reads the membership again: the role the caller holds is not taken on trust. */
export async function assertAdmin(actor: Actor): Promise<void> {
  refuseInDemo(actor);
  if (mayUseHierarchies(actor)) {
    const { data } = await db().from("memberships").select("role").eq("workspace_id", actor.workspaceId).eq("user_id", actor.personId!).maybeSingle();
    if ((data?.role === "owner" || data?.role === "admin") && !(await personBlockedIn(actor.personId!, actor.workspaceId))) return;
  }
  throw new Forbidden("Only an Owner or an Admin can see and change Hierarchies.");
}

/** The people who may own an item: Members of the Workspace, never Guests. Owners and Admins only. */
export async function hierarchyPeople(actor: Actor): Promise<HierarchyPerson[]> {
  await assertAdmin(actor);
  const [people, { data: members }] = await Promise.all([
    peopleIn(actor.workspaceId, { contactDetails: true }),
    db().from("memberships").select("user_id, role").eq("workspace_id", actor.workspaceId).throwOnError(),
  ]);
  const roles = new Map((members ?? []).map((m) => [m.user_id as string, m.role as string]));
  const own = people.filter((p) => roles.has(p.id) && roles.get(p.id) !== "guest");
  const blocked = await Promise.all(own.map((p) => personBlockedIn(p.id, actor.workspaceId)));
  return own.filter((_, i) => !blocked[i]).map((p) => ({ id: p.id, name: p.name, email: (p.email ?? "").toLowerCase() }));
}

type HierarchyRow = { id: string; name: string; version: number; hierarchy_items: { count: number }[] };

/** Every Hierarchy of the Workspace with its item count, in one query (at most 50 rows). */
async function hierarchyRows(workspaceId: string): Promise<HierarchyRow[]> {
  const { data } = await db().from("hierarchies").select("id, name, version, hierarchy_items(count)").eq("workspace_id", workspaceId).order("created_at").throwOnError();
  return (await openRows("hierarchies", workspaceId, data)) as HierarchyRow[];
}

/** The Workspace's Hierarchies with how many items each holds. Owners and Admins only. */
export async function listHierarchies(actor: Actor): Promise<{ id: string; name: string; items: number }[]> {
  await assertAdmin(actor);
  return (await hierarchyRows(actor.workspaceId)).map((h) => ({ id: h.id, name: h.name, items: h.hierarchy_items[0]?.count ?? 0 }));
}

/** One Hierarchy with its items and places. Owners and Admins only; another Workspace's reads as not found. */
export async function getHierarchy(actor: Actor, id: string): Promise<Hierarchy> {
  await assertAdmin(actor);
  const h = UUID.test(id) ? (await hierarchyRows(actor.workspaceId)).find((r) => r.id === id) : undefined;
  if (!h) throw new Refused(NOT_FOUND);
  // At most 1,000 items, but a much moved item has several places: both reads are paged past the database's cap.
  const [items, places, people] = await Promise.all([
    allRows<{ id: string; name: string; owner_id: string | null }>("hierarchy_items", "id, name, owner_id", h.id),
    allRows<{ item_id: string; parent_id: string | null; from_month: string; last_month: string | null }>("hierarchy_memberships", "id, item_id, parent_id, from_month, last_month", h.id),
    peopleIn(actor.workspaceId),
  ]);
  const names = new Map(people.map((p) => [p.id, p.name]));
  const open = (await openRows("hierarchy_items", actor.workspaceId, items)) as typeof items;
  return {
    id: h.id,
    name: h.name,
    version: h.version,
    items: open.map((i) => ({ id: i.id, name: i.name, ownerId: i.owner_id, ownerName: i.owner_id ? names.get(i.owner_id) ?? null : null })).sort((a, b) => a.name.localeCompare(b.name)),
    places: places.map((p) => ({ itemId: p.item_id, parentId: p.parent_id, from: p.from_month, last: p.last_month })),
  };
}

async function allRows<T>(table: "hierarchy_items" | "hierarchy_memberships", columns: string, hierarchyId: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data } = await db().from(table).select(columns).eq("hierarchy_id", hierarchyId).order("id").range(from, from + 999).throwOnError();
    out.push(...((data ?? []) as T[]));
    if ((data ?? []).length < 1000) return out;
  }
}

/** The input of a preview and of a create: the name, the first month and the file's text. All untrusted. */
export type TreeInput = { name: unknown; from: unknown; file: unknown };
/** What a confirm would make, shown before anything is made. */
export type TreePreview = {
  name: string;
  from: string;
  /** Each item with its parent's name, its owner and its level (1 is the top), in the file's order. */
  items: { name: string; parent: string | null; ownerName: string; level: number }[];
  /** Plain-word remarks: an owner the file names who cannot own an item. */
  notes: string[];
  /** To be sent back with the confirm, which refuses if it would make anything else. */
  previewKey: string;
};

/** `known` are the Hierarchies the name was compared with: the database refuses a create if there is another by then. */
type Planned = TreePreview & { owners: string[]; known: string[] };

async function plan(actor: Actor, input: TreeInput): Promise<Planned> {
  await assertAdmin(actor);
  await assertFeature(actor, "hierarchies");
  const named = hierarchyName(input?.name, "the Hierarchy");
  if ("error" in named) throw new Refused(named.error);
  const { name } = named;
  const from = monthOf(input.from);
  if (!from) throw new Refused("Choose the month the Hierarchy starts.");
  const existing = await hierarchyRows(actor.workspaceId);
  if (existing.length >= HIERARCHY_LIMITS.hierarchies) throw new Refused(HIERARCHY_FULL.hierarchies);
  if (existing.some((h) => otherNameKey(h.name) === otherNameKey(name))) throw new Refused(`There is already a Hierarchy called ${name}.`);
  const file = readTreeFile(input.file);
  if ("error" in file) throw new Refused(file.error);

  const rowId = new Map(file.rows.map((r, i) => [otherNameKey(r.name), String(i)]));
  const places = file.rows.map((r, i) => ({ itemId: String(i), parentId: r.parent ? rowId.get(otherNameKey(r.parent))! : null, from, last: null }));
  const problem = treeProblem(places, (id) => file.rows[Number(id)].name);
  if (problem) throw new Refused(problem);

  const people = await hierarchyPeople(actor);
  const byEmail = new Map(people.map((p) => [p.email, p]));
  const me = people.find((p) => p.id === actor.personId)!;
  const notes: string[] = [];
  const owners = file.rows.map((r) => {
    const owner = r.ownerEmail ? byEmail.get(r.ownerEmail) : me;
    if (!owner) notes.push(`${r.name}: ${r.ownerEmail} is not a Member of this Workspace, so you will own it.`);
    return owner ?? me;
  });
  const level = (i: number): number => (places[i].parentId === null ? 1 : 1 + level(Number(places[i].parentId)));
  const items = file.rows.map((r, i) => ({ name: r.name, parent: r.parent ? file.rows[Number(places[i].parentId)].name : null, ownerName: owners[i].name, level: level(i) }));
  const ownerIds = owners.map((o) => o.id);
  const previewKey = createHash("sha256").update(JSON.stringify([name, from, items, ownerIds])).digest("hex");
  return { name, from, items, notes, previewKey, owners: ownerIds, known: existing.map((h) => h.id) };
}

/** What the file would make. Writes nothing. Owners and Admins only. */
export async function previewHierarchy(actor: Actor, input: TreeInput): Promise<TreePreview> {
  const { owners, known, ...preview } = await plan(actor, input);
  void owners;
  void known;
  return preview;
}

type NewItem = { id: string; name: string; ownerId: string };

async function save(actor: Actor, h: { id: string; name: string; version: number }, items: NewItem[], touched: string[], places: Place[], known: string[] = []): Promise<void> {
  const sealedName = (await sealRow("hierarchies", actor.workspaceId, { id: h.id, name: h.name })).name;
  const sealedItems = await Promise.all(items.map(async (i) => ({ id: i.id, owner_id: i.ownerId, name: (await sealRow("hierarchy_items", actor.workspaceId, { id: i.id, name: i.name })).name })));
  const { error } = await db().rpc("save_hierarchy", {
    p_workspace: actor.workspaceId, p_id: h.id, p_name: sealedName, p_person: actor.personId, p_version: h.version,
    p_items: sealedItems, p_touched: touched, p_known: known,
    p_places: places.map((p) => ({ item_id: p.itemId, parent_id: p.parentId, from_month: p.from, last_month: p.last })),
  });
  if (error?.code === "ZF4H1") throw new Refused(CHANGED);
  if (error?.code === "ZF4H2") throw new Refused(HIERARCHY_FULL.hierarchies);
  if (error?.code === "ZF4H3") throw new Refused(HIERARCHY_FULL.items);
  if (error?.code === "ZF4H4") throw new Refused(HIERARCHY_FULL.places);
  if (error) throw error;
}

export async function record(actor: Actor, kind: AuditKind, details: Record<string, string | number>): Promise<void> {
  // Names of items are the Workspace's words; the log keeps only ids, counts and months.
  await audit(actor, { kind, object: { type: "workspace", id: actor.workspaceId }, details });
}

/** Makes exactly the Hierarchy that was previewed. Owners and Admins, on a plan with Hierarchies. */
export async function createHierarchy(actor: Actor, input: TreeInput & { previewKey: unknown }): Promise<{ id: string }> {
  const p = await plan(actor, input);
  if (input.previewKey !== p.previewKey) throw new Refused("Something changed since the preview. Look at it again, then confirm.");
  const id = randomUUID();
  const ids = new Map(p.items.map((i) => [otherNameKey(i.name), randomUUID()]));
  const items = p.items.map((i, n) => ({ id: ids.get(otherNameKey(i.name))!, name: i.name, ownerId: p.owners[n] }));
  const places = p.items.map((i, n) => ({ itemId: items[n].id, parentId: i.parent ? ids.get(otherNameKey(i.parent))! : null, from: p.from, last: null }));
  await save(actor, { id, name: p.name, version: 0 }, items, items.map((i) => i.id), places, p.known);
  await record(actor, "hierarchy.created", { hierarchy: id, items: items.length, from: p.from });
  return { id };
}

/** The start of every change: the right person, the plan, the Hierarchy as it was looked at, and the month. */
async function change(actor: Actor, input: { hierarchyId: unknown; version: unknown; from: unknown }): Promise<{ h: Hierarchy; from: string; nameOf: (id: string) => string }> {
  await assertAdmin(actor);
  await assertFeature(actor, "hierarchies");
  const h = await getHierarchy(actor, String(input.hierarchyId));
  if (input.version !== h.version) throw new Refused(CHANGED);
  const from = monthOf(input.from);
  if (!from) throw new Refused("Choose the month the change applies from.");
  const names = new Map(h.items.map((i) => [i.id, i.name]));
  return { h, from, nameOf: (id) => names.get(id) ?? "An item" };
}

/** The item's parent from input: null for the top, else an item of this Hierarchy. */
function parentIn(h: Hierarchy, input: unknown): string | null {
  if (input === null || input === "") return null;
  if (typeof input !== "string" || !h.items.some((i) => i.id === input)) throw new Refused("Choose a parent from this Hierarchy.");
  return input;
}

async function apply(actor: Actor, h: Hierarchy, items: NewItem[], itemId: string, own: Place[], nameOf: (id: string) => string): Promise<void> {
  const problem = treeProblem([...h.places.filter((p) => p.itemId !== itemId), ...own], nameOf);
  if (problem) throw new Refused(problem);
  await save(actor, h, items, [itemId], own);
}

/** Adds an item from a month on. Without an owner the person adding it owns it. */
export async function addItem(actor: Actor, input: { hierarchyId: unknown; version: unknown; from: unknown; name: unknown; parentId: unknown; ownerId?: unknown }): Promise<{ id: string }> {
  const { h, from, nameOf } = await change(actor, input);
  if (h.items.length >= HIERARCHY_LIMITS.items) throw new Refused(HIERARCHY_FULL.items);
  const named = hierarchyName(input.name, "the item");
  if ("error" in named) throw new Refused(named.error);
  const { name } = named;
  if (h.items.some((i) => otherNameKey(i.name) === otherNameKey(name))) throw new Refused(`There is already an item called ${name}.`);
  const ownerId = input.ownerId ? String(input.ownerId) : actor.personId!;
  if (!(await hierarchyPeople(actor)).some((p) => p.id === ownerId)) throw new Refused("Choose an owner who is a Member of this Workspace.");
  const id = randomUUID();
  await apply(actor, h, [{ id, name, ownerId }], id, [{ itemId: id, parentId: parentIn(h, input.parentId), from, last: null }], (i) => (i === id ? name : nameOf(i)));
  // The new item gets a cell for every number the Hierarchy has.
  // Recorded first: the item exists now, whatever becomes of its numbers.
  await record(actor, "hierarchy.item_added", { hierarchy: h.id, item: id, from });
  try {
    await createMissingCells(actor, h.id);
  } catch {
    throw new Refused("The item was added, but not every number could be made for it. They are made the next time you add or change a number of this Hierarchy.");
  }
  return { id };
}

/** Puts an item, with everything below it, under another parent from a month on. Earlier months keep its place. */
export async function moveItem(actor: Actor, input: { hierarchyId: unknown; version: unknown; from: unknown; itemId: unknown; parentId: unknown }): Promise<void> {
  const { h, from, nameOf } = await change(actor, input);
  const itemId = String(input.itemId);
  const own = h.places.filter((p) => p.itemId === itemId);
  if (!placesIn(own, from).length) throw new Refused("That item is not in the Hierarchy in that month.");
  await apply(actor, h, [], itemId, placesFrom(own, itemId, parentIn(h, input.parentId), from), nameOf);
  await record(actor, "hierarchy.item_moved", { hierarchy: h.id, item: itemId, from });
  // Access moves with the item, so an Approver may see a waiting value now.
  await resumeCellApprovals(actor.workspaceId).catch((e) => console.error("Held values could not be asked again:", e instanceof Error ? e.message : e));
}

/** Takes an item out of the Hierarchy from a month on. Earlier months keep it. Items below it must go first. */
export async function endItem(actor: Actor, input: { hierarchyId: unknown; version: unknown; from: unknown; itemId: unknown }): Promise<void> {
  const { h, from, nameOf } = await change(actor, input);
  const itemId = String(input.itemId);
  const own = h.places.filter((p) => p.itemId === itemId);
  if (!own.some((p) => p.last === null || p.last >= from)) throw new Refused("That item is not in the Hierarchy from that month.");
  const below = h.places.find((p) => p.parentId === itemId && (p.last === null || p.last > monthBefore(from)));
  if (below) throw new Refused(`${nameOf(below.itemId)} still sits under ${nameOf(itemId)} from that month. Move or end the items below first.`);
  // Ended from its first month, it never counted anywhere: its places go, the item stays for the record.
  await apply(actor, h, [], itemId, placesUntil(own, from), nameOf);
  await record(actor, "hierarchy.item_ended", { hierarchy: h.id, item: itemId, from });
}


