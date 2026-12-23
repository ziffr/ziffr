// The rules of a Hierarchy's tree (GLOSSARY: Hierarchy, Hierarchy Item; spec 0131): places of items over months, the
// limits, and what a change from a month does to them. Pure: no database, so the tree file, the changes and the tests
// share one set of rules. Ziffr Business License, see ../../LICENSE.

import { hasUnsafeCharacters, normaliseOtherName } from "@ziffr/core/other-names";

/** What a Workspace's Hierarchies may hold. `items` counts ended ones too, `places` is every place of every item. The
 * database function `save_hierarchy` holds the same numbers for hierarchies, items and places. */
export const HIERARCHY_LIMITS = { hierarchies: 50, items: 1000, places: 5000, levels: 12, numbers: 10, name: 120 } as const;

/** The words for each limit, said by the checks here and when the database refuses. */
export const HIERARCHY_FULL = {
  hierarchies: `A Workspace holds at most ${HIERARCHY_LIMITS.hierarchies} Hierarchies.`,
  items: `A Hierarchy holds at most ${HIERARCHY_LIMITS.items.toLocaleString("en")} items, ended ones included.`,
  places: `A Hierarchy holds at most ${HIERARCHY_LIMITS.places.toLocaleString("en")} places. This change would make more.`,
} as const;

/** A Hierarchy's or an item's name from untrusted input, as it is stored, or why it is refused (`what` says whose). */
export function hierarchyName(input: unknown, what: string): { name: string } | { error: string } {
  const name = typeof input === "string" ? normaliseOtherName(input) : "";
  if (!name || [...name].length > HIERARCHY_LIMITS.name) return { error: `Give ${what} a name of at most ${HIERARCHY_LIMITS.name} characters.` };
  if (hasUnsafeCharacters(name)) return { error: `Give ${what} a name of plain text, without control characters.` };
  return { name };
}

/** One place of an item: under which parent (null: at the top), from which month and, if it ended, the last one. A month
 * is written as its first day, `YYYY-MM-01`, so months compare as text. */
export type Place = { itemId: string; parentId: string | null; from: string; last: string | null };

/** A month from untrusted input (`YYYY-MM` or `YYYY-MM-01`), as its first day, or null. */
export function monthOf(input: unknown): string | null {
  const m = typeof input === "string" ? /^((?:19|20|21)\d\d)-(0[1-9]|1[0-2])(?:-01)?$/.exec(input.trim()) : null;
  return m ? `${m[1]}-${m[2]}-01` : null;
}

/** The month before a month. */
export function monthBefore(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 10);
}

/** The places in effect in a month. */
export function placesIn(places: Place[], month: string): Place[] {
  return places.filter((p) => p.from <= month && (p.last === null || month <= p.last));
}

/** Every month at which the tree can differ from the month before. */
function boundaries(places: Place[]): string[] {
  const months = new Set<string>();
  for (const p of places) {
    months.add(p.from);
    if (p.last !== null) {
      const [y, m] = p.last.split("-").map(Number);
      months.add(new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10));
    }
  }
  return [...months].sort();
}

/** What is wrong with a tree in some month, in plain words, or null. `nameOf` names an item in the words. */
export function treeProblem(places: Place[], nameOf: (id: string) => string): string | null {
  if (new Set(places.map((p) => p.itemId)).size > HIERARCHY_LIMITS.items) return HIERARCHY_FULL.items;
  for (const month of boundaries(places)) {
    const parents = new Map<string, string | null>();
    for (const p of placesIn(places, month)) {
      if (parents.has(p.itemId) && parents.get(p.itemId) !== p.parentId) return `${nameOf(p.itemId)} would have two parents. An item has one.`;
      parents.set(p.itemId, p.parentId);
    }
    for (const [id, parent] of parents) {
      if (parent !== null && !parents.has(parent)) return `${nameOf(id)} would sit under ${nameOf(parent)}, which is not in the Hierarchy from ${month.slice(0, 7)}.`;
    }
    for (const id of parents.keys()) {
      const seen = new Set<string>();
      for (let at: string | null = id; at !== null; at = parents.get(at) ?? null) {
        if (seen.has(at)) return `${nameOf(at)} would sit under itself. A Hierarchy has no circles.`;
        seen.add(at);
      }
      if (seen.size > HIERARCHY_LIMITS.levels) return `A Hierarchy has at most ${HIERARCHY_LIMITS.levels} levels. ${nameOf(id)} would be at level ${seen.size}.`;
    }
  }
  return null;
}

/** An item's places after it goes under `parentId` from `month` on: what was before stays, what came later is replaced.
 * An item that was to end later still ends then. */
export function placesFrom(own: Place[], itemId: string, parentId: string | null, month: string): Place[] {
  const ends = own.some((p) => p.last === null) ? null : own.map((p) => p.last!).sort().at(-1) ?? null;
  return [...placesUntil(own, month), { itemId, parentId, from: month, last: ends }];
}

/** An item's places when it is in the tree no longer from `month` on. */
export function placesUntil(own: Place[], month: string): Place[] {
  const before = monthBefore(month);
  return own.filter((p) => p.from < month).map((p) => (p.last === null || p.last > before ? { ...p, last: before } : p));
}

/** The items of a tree in a month, each under its parent, siblings by name, with its level (1 is the top). */
export function treeIn<I extends { id: string; name: string }>(tree: { items: I[]; places: Place[] }, month: string): { item: I; level: number }[] {
  const parents = new Map(placesIn(tree.places, month).map((p) => [p.itemId, p.parentId]));
  const byName = tree.items.filter((i) => parents.has(i.id)).sort((a, b) => a.name.localeCompare(b.name));
  const under = (parent: string | null, level: number): { item: I; level: number }[] =>
    byName.filter((i) => parents.get(i.id) === parent).flatMap((item) => [{ item, level }, ...under(item.id, level + 1)]);
  return under(null, 1);
}

/** Access grants in the order of the items (`itemIds` in tree order; any other item after them), then by name. */
export function inTreeOrder<G extends { itemId: string }>(grants: G[], itemIds: string[], nameOf: (grant: G) => string): G[] {
  const at = new Map(itemIds.map((id, i) => [id, i]));
  const place = (g: G) => at.get(g.itemId) ?? itemIds.length;
  return [...grants].sort((a, b) => place(a) - place(b) || nameOf(a).localeCompare(nameOf(b)));
}
