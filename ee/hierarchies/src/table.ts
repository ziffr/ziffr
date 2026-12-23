// The drill-down table of a Hierarchy (GLOSSARY: Hierarchy, Hierarchy Item, Hierarchy Number; spec 0131): one item and the
// items directly below it, one number and period at a time. Anyone in the Workspace reads what they may see and no more:
// an item's name is given to Owners, Admins and people who see one of its cells; figures and targets only from a visible
// cell; an added-up figure only where `getSums` shows it (every part visible). Ziffr Business License, see ../../LICENSE.
import { getGroups, visibleMetricIds } from "@ziffr/core/access";
import { assertScope, Forbidden, Refused, type Actor, type KeyActor } from "@ziffr/core/actor";
import { targetFor, targetGap } from "@ziffr/core/compare";
import { db } from "@ziffr/core/db";
import { yearStartOf } from "@ziffr/core/fiscal-year";
import { childrenIn } from "@ziffr/core/hierarchy-access";
import { periodStart, shiftPeriod, type YearStart, type Span } from "@ziffr/core/periods";
import { openRows } from "@ziffr/core/sealed-columns";
import type { Metric } from "@ziffr/core/types";
import { personBlockedIn } from "@ziffr/core/user-block";
import { workspaceToday } from "@ziffr/core/workspace-clock";
import { isNotApplicable } from "@ziffr/core/rating-reader";
import { getLatestObservations, getSeriesValues } from "@ziffr/core/workspace-data";
import { ownCountsAt, rollUpChanges } from "./rollup";
import { sumsSeenBy, type ItemSum } from "./sums";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const ITEM_NOT_FOUND = "That item was not found.";

/** How the figures of one number are written. */
export type NumberFormat = { unit: string; unit_position: Metric["unit_position"]; decimals: number; format: Metric["format"]; polarity: Metric["polarity"]; scale: Metric["scale"] };
/** One item with its figures for the chosen number and period, as this person may see them. */
export type TableRow = {
  itemId: string;
  name: string;
  /** True only when the person may see at least one item directly below. */
  hasBelow: boolean;
  /** The added-up figure; null where nothing is below, the number is not added up, or a part is out of sight. */
  sum: ItemSum | null;
  /** The figure a person or a Feed gave for this item itself. */
  own: number | null;
  /** Where the own figure's history and notes are: the cell's Metric, only for a cell the person may see. */
  slug: string | null;
  /** The own figure is what the level above adds up: the number says so for the period, items are below and it is given. */
  ownRollsUp: boolean;
  /** The own answer is a Rating's "Not applicable": no figure, and no gap. */
  notApplicable: boolean;
  target: { min: number | null; max: number | null } | null;
  /** The main figure (added up where items are below, else own; the own one where it rolls up) against the target;
   * null while the sum is incomplete. */
  gap: number | null;
};
/** One item of a Hierarchy and the items directly below it. */
export type ItemTable = {
  hierarchy: { id: string; name: string };
  /** The items above this one that the person may see, the top first. */
  path: { id: string; name: string }[];
  numbers: { id: string; name: string }[];
  number: ({ id: string; name: string; addedUp: boolean; span: Span } & NumberFormat) | null;
  period: { start: string; previous: string; next: string | null } | null;
  yearStart: YearStart;
  /** In this period the level above adds up each item's own figure where given, not what is below. */
  ownCounts: boolean;
  item: TableRow;
  below: TableRow[];
};

type Place = { item_id: string; parent_id: string | null; from_month: string; last_month: string | null };
type NumberRow = { id: string; name: string; rule: string; period: Span } & NumberFormat;
type Cell = Metric & { hierarchy_item_id: string; hierarchy_number_id: string };
export type Who = { ws: string; person: string; admin: boolean; guest: boolean };

/** A signed-in person of the Workspace, any role, never a key; their role is read, not taken on trust. */
export async function who(actor: Actor): Promise<Who> {
  if (actor.key || actor.viaKey) throw new Forbidden("Sign in to see a Hierarchy.");
  return memberOf(actor.workspaceId, actor.personId);
}

/** A person in a Workspace with what their role there allows, read from the database. */
export async function memberOf(ws: string | undefined, person: string | null | undefined): Promise<Who> {
  if (!ws || !person) throw new Forbidden("Sign in to see a Hierarchy.");
  const { data: member } = await db().from("memberships").select("role").eq("workspace_id", ws).eq("user_id", person).maybeSingle().throwOnError();
  if (!member || (await personBlockedIn(person, ws))) throw new Forbidden("You are not in this Workspace.");
  return { ws, person, admin: member.role === "owner" || member.role === "admin", guest: member.role === "guest" };
}

async function pages<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error("The Hierarchy could not be read.");
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

/** Every place of one Hierarchy's items. */
export const placesOf = (ws: string, hierarchyId: string) =>
  pages<Place>((a, b) => db().from("hierarchy_memberships").select("item_id, parent_id, from_month, last_month").eq("workspace_id", ws).eq("hierarchy_id", hierarchyId).order("id").range(a, b));

/** The cells of these items, sealed as stored: check what may be seen before using them. */
export async function cellsOfItems(ws: string, itemIds: readonly string[]): Promise<Cell[]> {
  const out: Cell[] = [];
  for (let i = 0; i < itemIds.length; i += 100) {
    const ids = itemIds.slice(i, i + 100);
    out.push(...(await pages<Cell>((a, b) => db().from("metrics").select("*").eq("workspace_id", ws).in("hierarchy_item_id", ids).order("id").range(a, b))));
  }
  return out;
}

/** The names of these items, opened: give one only to who may see the item. */
export async function namesOf(ws: string, itemIds: readonly string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (let i = 0; i < itemIds.length; i += 100) {
    const { data } = await db().from("hierarchy_items").select("id, name").eq("workspace_id", ws).in("id", itemIds.slice(i, i + 100)).throwOnError();
    for (const r of (await openRows("hierarchy_items", ws, (data ?? []) as { id: string; name: string }[])) as { id: string; name: string }[]) out.set(r.id, r.name);
  }
  return out;
}

/** One item with the items directly below it in the tree of the period's month, for one number (the first the person
 * sees unless another is asked for) and one period (the last one that has ended unless another is asked for). An item
 * the person may not see is answered like one that does not exist. */
export async function getItemTable(actor: Actor, ask: { itemId: string; numberId?: string; period?: string }): Promise<ItemTable> {
  return tableFor(await who(actor), ask);
}

/** `getItemTable` for the API and MCP: an Access Key with "metrics:read" (or its creator) reads what its creator sees on
 * the web, no more. An item out of sight is "That was not found.", which the API answers with 404. */
export async function readItemWithKey(actor: Actor | KeyActor, ask: { itemId: string; numberId?: string; period?: string }): Promise<ItemTable> {
  assertScope(actor, "metrics:read");
  try {
    return await tableFor(await memberOf(actor.workspaceId, actor.personId), ask);
  } catch (e) {
    if (e instanceof Refused && e.message === ITEM_NOT_FOUND) throw new Forbidden("That was not found.");
    throw e;
  }
}

/** The Hierarchies this key's creator may open, each with the items where their view starts (see `itemsToOpen`). */
export async function readHierarchiesWithKey(actor: Actor | KeyActor): Promise<{ id: string; name: string; items: { id: string; name: string }[] }[]> {
  assertScope(actor, "metrics:read");
  return (await openFor(await memberOf(actor.workspaceId, actor.personId))).map((h) => ({ id: h.hierarchyId, name: h.name, items: h.items }));
}

async function tableFor(me: Who, ask: { itemId: string; numberId?: string; period?: string }): Promise<ItemTable> {
  if (!UUID.test(ask.itemId)) throw new Refused(ITEM_NOT_FOUND);
  const { data: found } = await db().from("hierarchy_items").select("id, hierarchy_id").eq("workspace_id", me.ws).eq("id", ask.itemId).maybeSingle().throwOnError();
  if (!found) throw new Refused(ITEM_NOT_FOUND);
  const hierarchyId = found.hierarchy_id as string;
  const [hierarchy, places, numberRows, today, yearStart] = await Promise.all([
    db().from("hierarchies").select("id, name").eq("workspace_id", me.ws).eq("id", hierarchyId).single().throwOnError(),
    placesOf(me.ws, hierarchyId),
    db().from("hierarchy_numbers").select("id, name, rule, period, unit, unit_position, decimals, format, polarity, scale").eq("workspace_id", me.ws).eq("hierarchy_id", hierarchyId).is("removed_at", null).order("created_at").order("id").throwOnError(),
    workspaceToday(me.ws),
    yearStartOf(me.ws),
  ]);
  const all = (await openRows("hierarchy_numbers", me.ws, (numberRows.data ?? []) as NumberRow[])) as NumberRow[];

  // The period is the asked number's: a first guess picks the month of the tree, and visibility then picks the number.
  const guess = all.find((n) => n.id === ask.numberId) ?? all[0];
  const periodFor = (span: Span) => {
    const current = periodStart(today, span, yearStart);
    const asked = ask.period && DAY.test(ask.period) && !Number.isNaN(Date.parse(ask.period)) ? periodStart(ask.period, span, yearStart) : null;
    const start = asked && asked <= current ? asked : shiftPeriod(current, span, -1);
    return { start, previous: shiftPeriod(start, span, -1), next: start < current ? shiftPeriod(start, span, 1) : null };
  };
  const period = guess ? periodFor(guess.period) : null;
  const month = `${(period?.start ?? today).slice(0, 7)}-01`;

  const children = childrenIn(places, month);
  const parent = new Map<string, string>();
  for (const [p, list] of children) for (const c of list) parent.set(c, p);
  const above: string[] = [];
  for (let x = parent.get(ask.itemId); x && x !== ask.itemId && !above.includes(x); x = parent.get(x)) above.push(x);
  const belowIds = children.get(ask.itemId) ?? [];

  // The grandchildren's cells are read only to decide whether a row may say that something is below it.
  const cells = await cellsOfItems(me.ws, [ask.itemId, ...above, ...belowIds, ...belowIds.flatMap((id) => children.get(id) ?? [])]);
  const visible = await visibleMetricIds(me.ws, me.person, cells);
  const seen = cells.filter((c) => visible.has(c.id));
  const sees = new Set(seen.map((c) => c.hierarchy_item_id));
  const mayName = (id: string) => me.admin || sees.has(id);
  if (!mayName(ask.itemId)) throw new Refused(ITEM_NOT_FOUND);

  // Access flows down, so the path stops at the first item above that is out of sight.
  const path: string[] = [];
  for (const id of above) {
    if (!mayName(id)) break;
    path.unshift(id);
  }
  const shown = belowIds.filter(mayName);
  const here = [ask.itemId, ...shown];
  // A number is offered where the person sees one of its cells on this screen.
  const offered = all.filter((n) => me.admin || seen.some((c) => c.hierarchy_number_id === n.id && here.includes(c.hierarchy_item_id)));
  const number = offered.find((n) => n.id === ask.numberId) ?? offered.find((n) => n.id === guess?.id) ?? offered[0] ?? null;
  const at = number ? periodFor(number.period) : null;
  // Another number with another span may lie in another month, whose tree can differ: read again with it named.
  if (number && at && `${at.start.slice(0, 7)}-01` !== month) return tableFor(me, { itemId: ask.itemId, numberId: number.id, period: at.start });

  const mine = new Map(seen.filter((c) => c.hierarchy_number_id === number?.id && here.includes(c.hierarchy_item_id)).map((c) => [c.hierarchy_item_id, c]));
  const ids = [...mine.values()].map((c) => c.id);
  const [names, opened, values, series, sums, rollUps] = await Promise.all([
    namesOf(me.ws, [...here, ...path]),
    openRows("metrics", me.ws, [...mine.values()]) as Promise<Cell[]>,
    at && ids.length ? getLatestObservations(me.ws, { metricIds: ids, from: at.start, to: at.start }) : [],
    ids.length ? getSeriesValues(me.ws, ids) : null,
    number && at && number.rule === "added_up" ? sumsSeenBy(me.ws, me.person, { numberId: number.id, itemIds: here, periodStarts: [at.start] }) : [],
    number && number.rule === "added_up" ? rollUpChanges(me.ws, [number.id]) : null,
  ]);
  const ownCounts = Boolean(at && number && ownCountsAt(rollUps?.get(number.id) ?? [], at.start));
  const cellOf = new Map(opened.map((c) => [c.hierarchy_item_id, c]));
  const valueOf = new Map(values.filter((o) => o.period_start === at?.start).map((o) => [o.metric_id, o.value]));
  const sumOf = new Map(sums.map((s) => [s.itemId, s]));

  const row = (itemId: string): TableRow => {
    const cell = cellOf.get(itemId);
    const sum = sumOf.get(itemId) ?? null;
    const recorded = cell ? valueOf.get(cell.id) ?? null : null;
    const notApplicable = isNotApplicable(recorded);
    const own = notApplicable ? null : recorded;
    const t = cell && at ? targetFor(cell, at.start, series?.targets[cell.id]) : null;
    const target = t && (t.min !== null || t.max !== null) ? { min: t.min === null ? null : Number(t.min), max: t.max === null ? null : Number(t.max) } : null;
    // Said only where the person may see a child: owning a cell alone must not reveal that something is below.
    const hasBelow = (children.get(itemId) ?? []).some(mayName);
    // Not judged while the sum is incomplete, being worked out, or not shown to this person. This takes the whole tree:
    // the own figure of an item with hidden items below is not the total.
    // Where own figures count above, a given one is the item's figure, complete whatever is below.
    const ownRollsUp = ownCounts && own !== null && children.has(itemId);
    const main = children.has(itemId) && number?.rule === "added_up" && !ownRollsUp ? (sum && !sum.updating && sum.countIn === sum.countOf ? sum.value : null) : own;
    return { itemId, name: names.get(itemId) ?? "", hasBelow, sum, own, slug: cell?.slug ?? null, ownRollsUp: ownRollsUp && hasBelow, notApplicable, target, gap: cell && target && main !== null ? targetGap(cell, main, target) : null };
  };

  const [h] = (await openRows("hierarchies", me.ws, [hierarchy.data as { id: string; name: string }])) as { id: string; name: string }[];
  return {
    hierarchy: { id: h.id, name: h.name },
    path: path.map((id) => ({ id, name: names.get(id) ?? "" })),
    numbers: offered.map((n) => ({ id: n.id, name: n.name })),
    number: number && { id: number.id, name: number.name, addedUp: number.rule === "added_up", span: number.period, unit: number.unit ?? "", unit_position: number.unit_position, decimals: number.decimals, format: number.format, polarity: number.polarity, scale: number.scale },
    period: at,
    yearStart,
    ownCounts,
    item: row(ask.itemId),
    below: shown.map(row).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/** The items where this person's view of each Hierarchy starts: the top ones for an Owner or Admin, else the highest
 * items they see a cell of, in this month's tree. */
export async function itemsToOpen(actor: Actor): Promise<{ hierarchyId: string; name: string; items: { id: string; name: string }[] }[]> {
  return openFor(await who(actor));
}

async function openFor(me: Who): Promise<{ hierarchyId: string; name: string; items: { id: string; name: string }[] }[]> {
  const [{ data: list }, places, today] = await Promise.all([
    db().from("hierarchies").select("id, name").eq("workspace_id", me.ws).order("created_at").order("id").throwOnError(),
    pages<Place & { hierarchy_id: string }>((a, b) => db().from("hierarchy_memberships").select("hierarchy_id, item_id, parent_id, from_month, last_month").eq("workspace_id", me.ws).order("id").range(a, b)),
    workspaceToday(me.ws),
  ]);
  const month = `${today.slice(0, 7)}-01`;
  const now = places.filter((p) => p.from_month <= month && (p.last_month === null || p.last_month >= month));
  let sees: Set<string> | null = null;
  if (!me.admin) {
    const cells = await pages<Cell>((a, b) => db().from("metrics").select("*").eq("workspace_id", me.ws).not("hierarchy_item_id", "is", null).order("id").range(a, b));
    const visible = await visibleMetricIds(me.ws, me.person, cells);
    sees = new Set(cells.filter((c) => visible.has(c.id)).map((c) => c.hierarchy_item_id));
  }
  const tops = now.filter((p) => (sees ? sees.has(p.item_id) && !(p.parent_id && sees.has(p.parent_id)) : p.parent_id === null));
  const [names, hierarchies] = await Promise.all([
    namesOf(me.ws, tops.map((p) => p.item_id)),
    openRows("hierarchies", me.ws, (list ?? []) as { id: string; name: string }[]) as Promise<{ id: string; name: string }[]>,
  ]);
  return hierarchies
    .map((h) => ({ hierarchyId: h.id, name: h.name, items: tops.filter((p) => p.hierarchy_id === h.id).map((p) => ({ id: p.item_id, name: names.get(p.item_id) ?? "" })).sort((a, b) => a.name.localeCompare(b.name)) }))
    .filter((h) => h.items.length > 0 || me.admin);
}

/** Whether this person has anything of a Hierarchy to open without being an Owner or Admin: access on an item, their own
 * or a Group's, or a cell of their own. Offers a link; the pages decide again. */
export async function hasItemsToOpen(actor: Actor): Promise<boolean> {
  const me = await who(actor);
  const [groups, { data: owned }] = await Promise.all([
    getGroups(me.ws),
    db().from("metrics").select("id").eq("workspace_id", me.ws).eq("owner_id", me.person).not("hierarchy_item_id", "is", null).limit(1).throwOnError(),
  ]);
  if (owned?.length) return true;
  const mine = groups.filter((g) => g.members.includes(me.person)).map((g) => g.id);
  const grants = () => db().from("hierarchy_access").select("item_id").eq("workspace_id", me.ws);
  const [{ data: direct }, { data: byGroup }] = await Promise.all([
    grants().eq("user_id", me.person).limit(1).throwOnError(),
    mine.length ? grants().in("group_id", mine).limit(1).throwOnError() : Promise.resolve({ data: [] }),
  ]);
  return Boolean(direct?.length || byGroup?.length);
}
