/**
 * Item Access and Hierarchy cells (GLOSSARY: Hierarchy cell, Item Access; spec 0131). Access given on a Hierarchy Item
 * flows down: every number at that item and below, nothing above or beside. It is never stored as Shares: every read
 * works it out here from the tree as it stands this month, so a moved item takes its access with it. Read side only, in
 * the open code because `getShares` needs it; who may give access is decided in ee/hierarchies.
 */
import { db } from "./db";
import { allRows, mustRead, STRICT_WORDS } from "./workspace-data";
import type { Share } from "./types";
import { memoised } from "./workspace-row";

/** An item's place in the tree with the months it holds (the last one empty while it lasts). */
type Place = { item_id: string; parent_id: string | null; from_month: string; last_month: string | null };

/** Each item's children in a month. Built once per read, however many grants walk it. Pure. */
export function childrenIn(places: readonly Place[], month: string): Map<string, string[]> {
  const below = new Map<string, string[]>();
  for (const p of places) {
    if (p.parent_id === null || p.from_month > month || (p.last_month !== null && p.last_month < month)) continue;
    const list = below.get(p.parent_id);
    if (list) list.push(p.item_id);
    else below.set(p.parent_id, [p.item_id]);
  }
  return below;
}

/** The given items and everything below them. Pure. */
export function itemsAtAndBelow(below: ReadonlyMap<string, readonly string[]>, roots: readonly string[]): Set<string> {
  const out = new Set<string>(roots);
  // A Set is walked in the order added, so what is added here is walked too; an item is never added twice.
  for (const id of out) for (const child of below.get(id) ?? []) out.add(child);
  return out;
}

/** Whose or what Item Access a read is for: one person (with the Groups to find theirs in), or one Metric. Without it, all of it. */
export type ItemSharesFor = { person: string; groups: PromiseLike<readonly { id: number; members: readonly string[] }[]> } | { metricId: number };

type Grant = { item_id: string; user_id: string | null; group_id: number | null };

const grantRows = (ws: string) => (from: number, to: number) => db().from("hierarchy_access").select("item_id, user_id, group_id").eq("workspace_id", ws).order("id").range(from, to);
// Who was given which item, read once per render (memoised): most Workspaces have none, and the question is asked for each person.
const grantsOnce = memoised("item-access", (ws: string) => allRows<Grant>((from, to) => grantRows(ws)(from, to) as unknown as PromiseLike<{ data: Grant[] | null }>));

/** The viewer Shares that Item Access amounts to, per person or Group: one for every cell at or below each item given.
 * `only` works out no more than one person's or one Metric's, which is what nearly every caller asks. For one person,
 * what a Group was given is returned as theirs. A failed read gives less access, never more; `strict` makes it an error instead. */
export async function getItemShares(ws: string, strict = false, only?: ItemSharesFor): Promise<(Share & { workspace_id: string })[]> {
  const read = <T>(query: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>) =>
    allRows<T>((from, to) => { const q = query(from, to) as PromiseLike<{ data: T[] | null; error: { message: string } | null }>; return strict ? mustRead(q, STRICT_WORDS) : q; });
  let grants = strict ? await read<Grant>(grantRows(ws)) : [...(await grantsOnce(ws))];
  if (grants.length && only && "person" in only) {
    const mine = new Set((await only.groups).filter((g) => g.members.includes(only.person)).map((g) => g.id));
    grants = grants.filter((g) => g.user_id === only.person || (g.group_id !== null && mine.has(g.group_id))).map((g) => ({ item_id: g.item_id, user_id: only.person, group_id: null }));
  }
  if (!grants.length) return [];
  const cells = await read<{ id: number; hierarchy_item_id: string }>((from, to) => {
    const q = db().from("metrics").select("id, hierarchy_item_id").eq("workspace_id", ws).not("hierarchy_item_id", "is", null);
    return (only && "metricId" in only ? q.eq("id", only.metricId) : q).order("id").range(from, to);
  });
  if (!cells.length) return [];
  const places = await read<Place>((from, to) => db().from("hierarchy_memberships").select("item_id, parent_id, from_month, last_month").eq("workspace_id", ws).order("id").range(from, to));
  const below = childrenIn(places, `${new Date().toISOString().slice(0, 7)}-01`);
  const cellsOf = new Map<string, number[]>();
  for (const c of cells) {
    const list = cellsOf.get(c.hierarchy_item_id);
    if (list) list.push(c.id);
    else cellsOf.set(c.hierarchy_item_id, [c.id]);
  }
  // Everything one person or Group was given is walked together, so overlapping grants add nothing twice.
  const given = new Map<string, { grant: Grant; roots: string[] }>();
  for (const g of grants) {
    const key = g.user_id ?? `group ${g.group_id}`;
    const have = given.get(key);
    if (have) have.roots.push(g.item_id);
    else given.set(key, { grant: g, roots: [g.item_id] });
  }
  const out: (Share & { workspace_id: string })[] = [];
  for (const { grant, roots } of given.values()) {
    for (const item of itemsAtAndBelow(below, roots)) {
      // id 0: no stored Share stands behind it, so nothing can edit or remove it as one.
      for (const metric of cellsOf.get(item) ?? []) out.push({ id: 0, workspace_id: ws, object_type: "metric", object_id: metric, user_id: grant.user_id as string, group_id: grant.group_id, role: "viewer" });
    }
  }
  return out;
}

/** Which of these Metrics are Hierarchy cells. Throws when it cannot be read, so a caller that refuses cells fails closed. */
export async function cellsAmong(ws: string, metricIds: readonly number[]): Promise<Set<number>> {
  const ids = [...new Set(metricIds)].filter((n) => Number.isSafeInteger(n));
  const out = new Set<number>();
  for (let i = 0; i < ids.length; i += 500) {
    const { data, error } = await db().from("metrics").select("id").eq("workspace_id", ws).not("hierarchy_item_id", "is", null).in("id", ids.slice(i, i + 500));
    if (error) throw new Error("This could not be checked. Nothing was shared.");
    for (const m of data ?? []) out.add(m.id as number);
  }
  return out;
}
