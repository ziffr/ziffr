// Who submits for many items at once (GLOSSARY: Submitter, Hierarchy cell; spec 0131): Owners and Admins add or remove
// people on an item and everything below it, for one number or all. The items are those below it today: one added or
// moved there later is not covered until it is run again. Which cells is decided here; the writing is in the open core
// (core/hierarchy-submitters.ts). Removing is never held back by the plan.
// Ziffr Business License, see ../../LICENSE.
import { Refused, type Actor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { assertFeature } from "@ziffr/core/feature-access";
import { childrenIn, itemsAtAndBelow } from "@ziffr/core/hierarchy-access";
import { changeCellSubmitters, type CellSubmitterChange } from "@ziffr/core/hierarchy-submitters";
import { peopleFor } from "@ziffr/core/access";
import { NOT_FOUND, assertAdmin } from "./hierarchies";
import { cellsOfItems, placesOf } from "./table";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A change as a browser sends it. `numberId` null means all numbers. */
export type SubmitterRequest = { hierarchyId: unknown; itemId: unknown; numberId: unknown; personIds: unknown; remove: unknown };

/** Someone who can be picked, by name only. */
export type SubmitterPick = { id: string; name: string };

/** Who can be named: Members, Guests and Contacts of the Workspace, names only. Owners and Admins. */
export async function submitterPicks(actor: Actor): Promise<SubmitterPick[]> {
  await assertAdmin(actor);
  const [people, { data: members }, { data: contacts }] = await Promise.all([
    peopleFor(actor),
    db().from("memberships").select("user_id, role").eq("workspace_id", actor.workspaceId).throwOnError(),
    db().from("contacts").select("person_id").eq("workspace_id", actor.workspaceId).throwOnError(),
  ]);
  const roles = new Map((members ?? []).map((m) => [m.user_id as string, m.role as string]));
  const external = new Set((contacts ?? []).map((c) => c.person_id as string));
  return people
    .filter((p) => roles.has(p.id) || external.has(p.id))
    .map((p) => ({ id: p.id, name: roles.get(p.id) === "guest" ? `${p.name} (Guest)` : roles.has(p.id) ? p.name : `${p.name} (Contact)` }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The cells of the item and everything below it, for the number given or all. Another Workspace's reads as not found. */
async function cellsFor(actor: Actor, input: SubmitterRequest): Promise<number[]> {
  await assertAdmin(actor);
  const ws = actor.workspaceId;
  const { hierarchyId, itemId, numberId } = input;
  if (![hierarchyId, itemId].every((v) => typeof v === "string" && UUID.test(v))) throw new Refused(NOT_FOUND);
  if (numberId !== null && !(typeof numberId === "string" && UUID.test(numberId))) throw new Refused(NOT_FOUND);
  const { data: item } = await db().from("hierarchy_items").select("id").eq("workspace_id", ws).eq("hierarchy_id", hierarchyId as string).eq("id", itemId as string).maybeSingle().throwOnError();
  if (!item) throw new Refused(NOT_FOUND);
  const month = `${new Date().toISOString().slice(0, 7)}-01`;
  const items = itemsAtAndBelow(childrenIn(await placesOf(ws, hierarchyId as string), month), [item.id as string]);
  const cells = await cellsOfItems(ws, [...items]);
  return cells.filter((c) => numberId === null || c.hierarchy_number_id === numberId).map((c) => c.id);
}

/** What the change would do, without doing it: how many of the cells change. */
export async function previewSubmitterChange(actor: Actor, input: SubmitterRequest): Promise<CellSubmitterChange & { of: number }> {
  return run(actor, input, false);
}

/** Adds or removes the people on every one of those cells. Sends nothing to anyone. */
export async function applySubmitterChange(actor: Actor, input: SubmitterRequest): Promise<CellSubmitterChange & { of: number }> {
  return run(actor, input, true);
}

async function run(actor: Actor, input: SubmitterRequest, apply: boolean) {
  const cells = await cellsFor(actor, input);
  const remove = input.remove === true;
  if (!remove) await assertFeature(actor, "hierarchies");
  return { ...(await changeCellSubmitters(actor, cells, input.personIds, { remove, apply })), of: cells.length };
}
