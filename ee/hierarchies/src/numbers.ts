// Numbers on a Hierarchy and Item Access (GLOSSARY: Hierarchy Number, Hierarchy cell, Item Access; spec 0131). A number is
// attached once and every item gets a cell for it. Access is given on an item and flows down: every number at that item and
// below, nothing above or beside (worked out on read, core/hierarchy-access.ts). Only Owners and Admins, as persons, attach
// numbers or give access; owning an item gives no access to what is below it.
// Ziffr Business License, see ../../LICENSE.
import { randomUUID } from "node:crypto";
import { getGroups } from "@ziffr/core/access";
import { Refused, type Actor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { assertFeature } from "@ziffr/core/feature-access";
import { archiveCells, createMissingCells, numberHoldsValues, restoreCells, rewriteCells } from "@ziffr/core/hierarchy-cells";
import { AGGREGATIONS, FORMATS, PERIODS, POLARITIES } from "@ziffr/core/metric-choices";
import { otherNameKey } from "@ziffr/core/other-names";
import { scaleFromChoice } from "@ziffr/core/rating-scale";
import { openRows, sealRow } from "@ziffr/core/sealed-columns";
import { peopleIn } from "@ziffr/core/submissions";
import { UNIT_POSITIONS } from "@ziffr/core/units";
import { NOT_FOUND, assertAdmin, record } from "./hierarchies";
import { HIERARCHY_LIMITS, hierarchyName } from "./tree";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TOO_MANY = `A Hierarchy takes at most ${HIERARCHY_LIMITS.numbers} numbers.`;

/** How a number rolls up the tree: added up from the items below, or each item's own value only. */
export type RollUp = "added_up" | "own";
/** A number attached to a Hierarchy, as the screens read it. */
export type HierarchyNumber = { id: string; name: string; rule: RollUp; kind: "number" | "rating"; period: string; aggregation: string; unit: string; /** Whether each upper item's lead is told when everything below is in. */ tellLeads: boolean };
/** Who was given access on an item: a person or a Group. */
export type ItemAccess = { itemId: string; personId: string | null; groupId: number | null };

const one = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);

/** The Hierarchy of this Workspace, or a refusal that says no more than "not found". */
async function assertHierarchy(actor: Actor, id: unknown): Promise<string> {
  await assertAdmin(actor);
  const found = typeof id === "string" && UUID.test(id) ? (await db().from("hierarchies").select("id").eq("workspace_id", actor.workspaceId).eq("id", id).maybeSingle().throwOnError()).data : null;
  if (!found) throw new Refused(NOT_FOUND);
  return found.id as string;
}

async function numberRows(workspaceId: string, hierarchyId: string) {
  const { data } = await db().from("hierarchy_numbers").select("id, name, rule, kind, period, aggregation, unit, tell_leads").eq("workspace_id", workspaceId).eq("hierarchy_id", hierarchyId).is("removed_at", null).order("created_at").throwOnError();
  const rows = (await openRows("hierarchy_numbers", workspaceId, data)) as (Omit<HierarchyNumber, "tellLeads"> & { tell_leads: boolean })[];
  return rows.map(({ tell_leads, ...n }) => ({ ...n, tellLeads: tell_leads }));
}

/** The numbers attached to a Hierarchy. Owners and Admins only. */
export async function listNumbers(actor: Actor, hierarchyId: unknown): Promise<HierarchyNumber[]> {
  return numberRows(actor.workspaceId, await assertHierarchy(actor, hierarchyId));
}

/** Attaches a number and makes its cell for every item. A Rating and a number that is not summed over time cannot be added up. */
export async function attachNumber(actor: Actor, input: { hierarchyId: unknown; name: unknown; rule: unknown; kind?: unknown; period?: unknown; aggregation?: unknown; format?: unknown; unit?: unknown; unitPosition?: unknown; polarity?: unknown; decimals?: unknown; scalePreset?: unknown; scale?: unknown }): Promise<{ id: string }> {
  const hierarchyId = await assertHierarchy(actor, input.hierarchyId);
  await assertFeature(actor, "hierarchies");
  const named = hierarchyName(input.name, "the number");
  if ("error" in named) throw new Refused(named.error);
  const { name } = named;
  if (input.rule !== "added_up" && input.rule !== "own") throw new Refused("Choose whether the number is added up.");
  const rating = input.kind === "rating";
  const aggregation = rating ? "last" : one(input.aggregation, AGGREGATIONS, "sum");
  if (input.rule === "added_up" && rating) throw new Refused("A Rating cannot be added up.");
  if (input.rule === "added_up" && aggregation === "none") throw new Refused("A number whose values are never summed cannot be added up.");
  if (rating) await assertFeature(actor, "goals_ratings");
  const existing = await numberRows(actor.workspaceId, hierarchyId);
  if (existing.length >= HIERARCHY_LIMITS.numbers) throw new Refused(TOO_MANY);
  if (existing.some((n) => otherNameKey(n.name) === otherNameKey(name))) throw new Refused(`There is already a number called ${name}.`);
  const format = rating ? "number" : one(input.format, FORMATS, "number");
  const id = randomUUID();
  const words = await sealRow("hierarchy_numbers", actor.workspaceId, { id, name });
  const { error } = await db().from("hierarchy_numbers").insert({
    id, workspace_id: actor.workspaceId, hierarchy_id: hierarchyId, name: words.name, rule: input.rule, created_by: actor.personId,
    kind: rating ? "rating" : "number", scale: rating ? scaleFromChoice(input.scalePreset ?? (input.scale === undefined ? undefined : "custom"), input.scale) : null,
    period: one(input.period, PERIODS, "month"), aggregation, format,
    unit: rating ? "" : typeof input.unit === "string" && input.unit ? input.unit.slice(0, 20) : format === "percent" ? "%" : "",
    unit_position: rating ? "after" : one(input.unitPosition, UNIT_POSITIONS, "after"),
    polarity: one(input.polarity, POLARITIES, "higher"),
    decimals: rating ? 0 : Math.min(6, Math.max(0, Math.round(Number(input.decimals) || 0))),
  });
  if (error?.code === "ZF4H5") throw new Refused(TOO_MANY);
  if (error) throw error;
  await record(actor, "hierarchy.number_added", { hierarchy: hierarchyId, number: id });
  await createMissingCells(actor, hierarchyId);
  return { id };
}

/** The number of this Workspace's Hierarchy, or "not found". Owners and Admins only. */
export async function assertNumber(actor: Actor, hierarchyId: unknown, numberId: unknown): Promise<{ hierarchyId: string; number: HierarchyNumber; numbers: HierarchyNumber[] }> {
  const id = await assertHierarchy(actor, hierarchyId);
  const numbers = await numberRows(actor.workspaceId, id);
  const number = numbers.find((n) => n.id === numberId);
  if (!number) throw new Refused("That number was not found.");
  return { hierarchyId: id, number, numbers };
}

/** Changes a number's name, rule, unit or period, in the number and in every item's cell. The period changes only while
 * no item holds a value, target or projection, which are kept by period. Owners and Admins only. */
export async function editNumber(actor: Actor, input: { hierarchyId: unknown; numberId: unknown; name: unknown; rule: unknown; unit: unknown; period: unknown }): Promise<void> {
  const { hierarchyId, number, numbers } = await assertNumber(actor, input.hierarchyId, input.numberId);
  await assertFeature(actor, "hierarchies");
  const named = hierarchyName(input.name, "the number");
  if ("error" in named) throw new Refused(named.error);
  const { name } = named;
  if (numbers.some((n) => n.id !== number.id && otherNameKey(n.name) === otherNameKey(name))) throw new Refused(`There is already a number called ${name}.`);
  if (input.rule !== "added_up" && input.rule !== "own") throw new Refused("Choose whether the number is added up.");
  if (input.rule === "added_up" && number.kind === "rating") throw new Refused("A Rating cannot be added up.");
  if (input.rule === "added_up" && number.aggregation === "none") throw new Refused("A number whose values are never summed cannot be added up.");
  const period = one(input.period, PERIODS, number.period as (typeof PERIODS)[number]);
  const unit = number.kind === "rating" || typeof input.unit !== "string" ? number.unit : input.unit.slice(0, 20);
  if (period !== number.period && (await numberHoldsValues(actor, number.id))) throw new Refused("The period cannot be changed: values, targets or projections are already recorded for it. Add a new number with the period you want.");
  const words = await sealRow("hierarchy_numbers", actor.workspaceId, { id: number.id, name });
  // The message to leads is on only after setTellLeads: a change to or from an own figure turns it off.
  const quiet = input.rule === "own" || number.rule === "own" ? { tell_leads: false } : {};
  await db().from("hierarchy_numbers").update({ name: words.name, rule: input.rule, unit, period, ...quiet }).eq("workspace_id", actor.workspaceId).eq("id", number.id).throwOnError();
  await record(actor, "hierarchy.number_changed", { hierarchy: hierarchyId, number: number.id });
  await rewriteCells(actor, number.id, { name, unit, period });
  await createMissingCells(actor, hierarchyId);
}

/** Turns the message to each upper item's lead, that everything below is in, on or off for an added-up number. Owners
 * and Admins only; turning it off is not held back by the plan. */
export async function setTellLeads(actor: Actor, input: { hierarchyId: unknown; numberId: unknown; on: unknown }): Promise<void> {
  const { hierarchyId, number } = await assertNumber(actor, input.hierarchyId, input.numberId);
  const on = input.on === true;
  if (on) await assertFeature(actor, "hierarchies");
  if (on && number.rule !== "added_up") throw new Refused("Only an added-up number has something below to wait for.");
  await db().from("hierarchy_numbers").update({ tell_leads: on }).eq("workspace_id", actor.workspaceId).eq("id", number.id).throwOnError();
  await record(actor, "hierarchy.number_changed", { hierarchy: hierarchyId, number: number.id });
}

/** Takes a number off a Hierarchy. Its cells are archived, not deleted: every recorded value is kept. Not held back by
 * the plan, so a number can always be removed. Owners and Admins only. */
export async function removeNumber(actor: Actor, input: { hierarchyId: unknown; numberId: unknown }): Promise<void> {
  const { hierarchyId, number } = await assertNumber(actor, input.hierarchyId, input.numberId);
  // The cells first: if this stops half way, the number is still listed and can be removed again.
  await archiveCells(actor, number.id);
  await db().from("hierarchy_numbers").update({ removed_at: new Date().toISOString(), tell_leads: false }).eq("workspace_id", actor.workspaceId).eq("id", number.id).throwOnError();
  await record(actor, "hierarchy.number_removed", { hierarchy: hierarchyId, number: number.id });
}

/** The numbers taken off a Hierarchy, which can be brought back, the latest first. Owners and Admins only. */
export async function listRemovedNumbers(actor: Actor, hierarchyId: unknown): Promise<{ id: string; name: string }[]> {
  const id = await assertHierarchy(actor, hierarchyId);
  const { data } = await db().from("hierarchy_numbers").select("id, name").eq("workspace_id", actor.workspaceId).eq("hierarchy_id", id).not("removed_at", "is", null).order("removed_at", { ascending: false }).limit(100).throwOnError();
  return ((await openRows("hierarchy_numbers", actor.workspaceId, data)) as { id: string; name: string }[]).map((n) => ({ id: n.id, name: n.name }));
}

/** Brings a removed number back with the cells and values it had, and makes cells for items added since. Refused while
 * ten numbers are attached or another has its name. Owners and Admins only. */
export async function restoreNumber(actor: Actor, input: { hierarchyId: unknown; numberId: unknown }): Promise<void> {
  const removed = await listRemovedNumbers(actor, input.hierarchyId);
  const hierarchyId = input.hierarchyId as string;
  await assertFeature(actor, "hierarchies");
  const number = removed.find((n) => n.id === input.numberId);
  if (!number) throw new Refused("That number was not found.");
  const numbers = await numberRows(actor.workspaceId, hierarchyId);
  if (numbers.length >= HIERARCHY_LIMITS.numbers) throw new Refused(TOO_MANY);
  if (numbers.some((n) => otherNameKey(n.name) === otherNameKey(number.name))) throw new Refused(`There is already a number called ${number.name}. Change its name first.`);
  // A number removed or brought back starts with the message to leads off.
  const mark = (at: string | null) => db().from("hierarchy_numbers").update({ removed_at: at, tell_leads: false }).eq("workspace_id", actor.workspaceId).eq("id", number.id);
  const { error } = await mark(null);
  if (error?.code === "ZF4H5") throw new Refused(TOO_MANY);
  if (error) throw error;
  try {
    await restoreCells(actor, number.id);
  } catch (e) {
    // Back on the list of removed numbers, so that it can be tried again; its cells that came back go with it first. Were
    // they not archived again, the number stays attached instead: no live cell stands under a removed number.
    await archiveCells(actor, number.id).then(() => mark(new Date().toISOString()).throwOnError(), () => {});
    throw e;
  }
  await record(actor, "hierarchy.number_restored", { hierarchy: hierarchyId, number: number.id });
  await createMissingCells(actor, hierarchyId);
}

/** The item, if it is one of this Workspace's. */
async function assertItem(actor: Actor, id: unknown): Promise<{ id: string; hierarchyId: string }> {
  await assertAdmin(actor);
  const found = typeof id === "string" && UUID.test(id) ? (await db().from("hierarchy_items").select("id, hierarchy_id").eq("workspace_id", actor.workspaceId).eq("id", id).maybeSingle().throwOnError()).data : null;
  if (!found) throw new Refused("That item was not found.");
  return { id: found.id as string, hierarchyId: found.hierarchy_id as string };
}

/** A person or Group of this Workspace, from untrusted input: exactly one of the two. */
async function grantee(actor: Actor, input: { personId?: unknown; groupId?: unknown }): Promise<{ user_id: string } | { group_id: number }> {
  const nobody = "Choose a person or a Group of this Workspace.";
  if (typeof input.personId === "string" && input.personId && !input.groupId) {
    const { data } = await db().from("memberships").select("user_id").eq("workspace_id", actor.workspaceId).eq("user_id", input.personId).maybeSingle().throwOnError();
    if (!data) throw new Refused(nobody);
    return { user_id: data.user_id as string };
  }
  const groupId = Number(input.groupId);
  if (!input.personId && Number.isSafeInteger(groupId) && groupId > 0) {
    const { data } = await db().from("groups").select("id").eq("workspace_id", actor.workspaceId).eq("id", groupId).maybeSingle().throwOnError();
    if (!data) throw new Refused(nobody);
    return { group_id: data.id as number };
  }
  throw new Refused(nobody);
}

/** Lets a person or Group see every number at this item and below, nothing above or beside. Giving it twice changes nothing.
 * Owners and Admins only; a Guest sees only the numbers this covers, under the Guest rules as for any Share. */
export async function giveItemAccess(actor: Actor, input: { itemId: unknown; personId?: unknown; groupId?: unknown }): Promise<void> {
  const item = await assertItem(actor, input.itemId);
  await assertFeature(actor, "hierarchies");
  const who = await grantee(actor, input);
  const { error } = await db().from("hierarchy_access").insert({ workspace_id: actor.workspaceId, item_id: item.id, created_by: actor.personId, ...who });
  if (error?.code === "23505") return;
  if (error) throw error;
  await record(actor, "hierarchy.access_given", { hierarchy: item.hierarchyId, item: item.id, ..."user_id" in who ? { person: who.user_id } : { group: who.group_id } });
}

/** Takes access on an item away again. Access given on an item above still covers it. Owners and Admins only. */
export async function removeItemAccess(actor: Actor, input: { itemId: unknown; personId?: unknown; groupId?: unknown }): Promise<void> {
  const item = await assertItem(actor, input.itemId);
  const who = await grantee(actor, input);
  const q = db().from("hierarchy_access").delete().eq("workspace_id", actor.workspaceId).eq("item_id", item.id);
  const { data } = await ("user_id" in who ? q.eq("user_id", who.user_id) : q.eq("group_id", who.group_id)).select("item_id").throwOnError();
  if (data?.length) await record(actor, "hierarchy.access_removed", { hierarchy: item.hierarchyId, item: item.id, ..."user_id" in who ? { person: who.user_id } : { group: who.group_id } });
}

/** Who was given access on which item of a Hierarchy. Owners and Admins only. */
export async function listItemAccess(actor: Actor, hierarchyId: unknown): Promise<ItemAccess[]> {
  const id = await assertHierarchy(actor, hierarchyId);
  const out: ItemAccess[] = [];
  for (let from = 0; ; from += 1000) {
    const { data } = await db().from("hierarchy_access").select("item_id, user_id, group_id, hierarchy_items!inner(hierarchy_id)").eq("workspace_id", actor.workspaceId).eq("hierarchy_items.hierarchy_id", id).order("id").range(from, from + 999).throwOnError();
    for (const a of data ?? []) out.push({ itemId: a.item_id as string, personId: a.user_id as string | null, groupId: a.group_id as number | null });
    if ((data ?? []).length < 1000) return out;
  }
}

/** Who can be given access: everyone in the Workspace, Guests included and said so, and its Groups. Owners and Admins only. */
export async function accessChoices(actor: Actor): Promise<{ people: { id: string; name: string }[]; groups: { id: number; name: string }[] }> {
  await assertAdmin(actor);
  const [people, groups, { data: members }] = await Promise.all([
    peopleIn(actor.workspaceId),
    getGroups(actor.workspaceId, true),
    db().from("memberships").select("user_id, role").eq("workspace_id", actor.workspaceId).throwOnError(),
  ]);
  const roles = new Map((members ?? []).map((m) => [m.user_id as string, m.role as string]));
  return {
    people: people.filter((p) => roles.has(p.id)).map((p) => ({ id: p.id, name: roles.get(p.id) === "guest" ? `${p.name} (Guest)` : p.name })),
    groups: groups.map((g) => ({ id: g.id, name: g.name })),
  };
}
