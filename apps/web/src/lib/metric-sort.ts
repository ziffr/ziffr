// The order of the Metrics list (GLOSSARY: Metric). The choice lives in the address (`?sort=due&order=reverse`), so a link keeps it.
// The address is untrusted input: only the words of SORTS are taken, any other word is the default (newest first). Sorting only
// reorders Metrics the person already sees; it adds nothing to what is sent to the browser.

/** The orders offered, with the words people see; the first is the default (the Metric made last is on top). */
export const SORTS = [
  { key: "newest", label: "Newest first" },
  { key: "created", label: "Oldest first" },
  { key: "name", label: "Name" },
  { key: "updated", label: "Last updated" },
  { key: "due", label: "Due date" },
  { key: "off", label: "Off target first" },
] as const;

/** One order of the list. */
export type SortKey = (typeof SORTS)[number]["key"];

/** The order until a person chooses one; addresses leave it out. */
export const DEFAULT_SORT: SortKey = "newest";

/** The `sort` parameter of an address; any word that is not an order is the default. */
export function sortFromParam(param: string | string[] | undefined): SortKey {
  const v = Array.isArray(param) ? param[0] : param;
  return SORTS.find((s) => s.key === v)?.key ?? DEFAULT_SORT;
}

/** The `order` parameter: true only for the word "reverse". */
export function reverseFromParam(param: string | string[] | undefined): boolean {
  return (Array.isArray(param) ? param[0] : param) === "reverse";
}

/** What the sort needs of one Metric; `createdOrder` is its place in creation order, `latest` the start of its latest period. */
export type SortRow = { createdOrder: number; name: string; latest: string | null; off: boolean; due: { date: string; late: boolean } | null };

const byCreated = (a: SortRow, b: SortRow) => a.createdOrder - b.createdOrder;

// Each order is a comparison; ties fall back to creation order so the list never jumps about.
const COMPARE: Record<SortKey, (a: SortRow, b: SortRow) => number> = {
  created: byCreated,
  newest: (a, b) => b.createdOrder - a.createdOrder,
  name: (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }),
  // Latest value first; a Metric with no value is last.
  updated: (a, b) => (a.latest === b.latest ? 0 : a.latest === null ? 1 : b.latest === null ? -1 : a.latest < b.latest ? 1 : -1),
  // Late first, then the soonest; none last.
  due: (a, b) => {
    if (!a.due || !b.due) return a.due ? -1 : b.due ? 1 : 0;
    if (a.due.late !== b.due.late) return a.due.late ? -1 : 1;
    return a.due.date < b.due.date ? -1 : a.due.date > b.due.date ? 1 : 0;
  },
  off: (a, b) => Number(b.off) - Number(a.off),
};

/** The rows in this order (a new array); `reverse` turns the order round, ties still in creation order. */
export function sortRows<T extends SortRow>(rows: readonly T[], key: SortKey, reverse = false): T[] {
  const cmp = COMPARE[key];
  return [...rows].sort((a, b) => (reverse ? -1 : 1) * cmp(a, b) || byCreated(a, b));
}
