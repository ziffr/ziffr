/**
 * Item Access and Hierarchy cells (GLOSSARY: Hierarchy cell, Item Access; spec 0131). Access given on a Hierarchy Item
 * flows down: every number at that item and below, nothing above or beside. It is never stored as Shares: every read
 * works it out here from the tree as it stands this month, so a moved item takes its access with it. Read side only, in
 * the open code because `getShares` needs it; who may give access is decided in ee/hierarchies.
 */
import { db } from "./db";
import { allRows, mustRead, STRICT_WORDS } from "./workspace-data";
import type { Share } from "./types";

/** An item's place in the tree with the months it holds (the last one empty while it lasts). */
type Place = { item_id: string; parent_id: string | null; from_month: string; last_month: string | null };

/** The given items and everything below them in a month. Pure. */
export function itemsAtAndBelow(places: readonly Place[], roots: readonly string[], month: string): Set<string> {
  const below = new Map<string, string[]>();
  for (const p of places) {
    if (p.parent_id === null || p.from_month > month || (p.last_month !== null && p.last_month < month)) continue;
    const list = below.get(p.parent_id);
    if (list) list.push(p.item_id);
    else below.set(p.parent_id, [p.item_id]);
  }
  const out = new Set<string>(roots);
  // A Set is walked in the order added, so what is added here is walked too; an item is never added twice.
  for (const id of out) for (const child of below.get(id) ?? []) out.add(child);
  return out;
}

/** The viewer Shares that Item Access amounts to, per person or Group: one for every cell at or below each item given.
 * A failed read gives less access, never more; `strict` makes it an error instead. */
export async function getItemShares(ws: string, strict = false): Promise<(Share & { workspace_id: string })[]> {
  const read = <T>(query: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>) =>
    allRows<T>((from, to) => { const q = query(from, to) as PromiseLike<{ data: T[] | null; error: { message: string } | null }>; return strict ? mustRead(q, STRICT_WORDS) : q; });
  const grants = await read<{ item_id: string; user_id: string | null; group_id: number | null }>((from, to) => db().from("hierarchy_access").select("item_id, user_id, group_id").eq("workspace_id", ws).order("id").range(from, to));
  if (!grants.length) return [];
  const [places, cells] = await Promise.all([
    read<Place>((from, to) => db().from("hierarchy_memberships").select("item_id, parent_id, from_month, last_month").eq("workspace_id", ws).order("id").range(from, to)),
    read<{ id: number; hierarchy_item_id: string }>((from, to) => db().from("metrics").select("id, hierarchy_item_id").eq("workspace_id", ws).not("hierarchy_item_id", "is", null).order("id").range(from, to)),
  ]);
  const month = `${new Date().toISOString().slice(0, 7)}-01`;
  const cellsOf = new Map<string, number[]>();
  for (const c of cells) cellsOf.set(c.hierarchy_item_id, [...(cellsOf.get(c.hierarchy_item_id) ?? []), c.id]);
  const out: (Share & { workspace_id: string })[] = [];
  for (const g of grants) {
    for (const item of itemsAtAndBelow(places, [g.item_id], month)) {
      // id 0: no stored Share stands behind it, so nothing can edit or remove it as one.
      for (const metric of cellsOf.get(item) ?? []) out.push({ id: 0, workspace_id: ws, object_type: "metric", object_id: metric, user_id: g.user_id as string, group_id: g.group_id, role: "viewer" });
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
