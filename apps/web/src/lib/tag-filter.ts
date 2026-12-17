// The filters of the Metrics list (Tag, Origin, Kind) live in the address. The Tag filter (GLOSSARY: Tag; spec 0038): `?tag=finance&tag=monthly` shows the
// Metrics that carry all of them, so a filtered list can be bookmarked and shared. The address is untrusted input: it is
// cut to a few short words here and compared by the core against the Tags the person sees, never built into a query.
import { TAG_NAME_MAX, TAGS_PER_METRIC, normaliseTagName } from "@ziffr/pack/tag-names";

/** The Tag words of an address's `tag` parameter: normalised, without repeats (ignoring case), at most as many as a Metric carries. */
export function tagsFromParam(param: string | string[] | undefined): string[] {
  const raw = Array.isArray(param) ? param : param === undefined ? [] : [param];
  const seen = new Map<string, string>();
  for (const r of raw.slice(0, TAGS_PER_METRIC * 2)) {
    const n = normaliseTagName(String(r).slice(0, TAG_NAME_MAX * 2));
    if (n && n.length <= TAG_NAME_MAX && !seen.has(n.toLowerCase())) seen.set(n.toLowerCase(), n);
  }
  return [...seen.values()].slice(0, TAGS_PER_METRIC);
}

/** The Origin filter's value for the Metrics made from no Pack. A Pack's id always holds a "/", so none is this. */
export const MADE_HERE = "here";

/** The Kind filter's values (GLOSSARY: Derived Metric): a Metric that takes values, or a calculated one. */
export type MetricKind = "values" | "calculated";

/** The filters beside the Tag filter, each one choice or none. */
export type MoreFilters = { origin?: string | null; kind?: MetricKind | null; sort?: string | null; reverse?: boolean; q?: string };

const first = (param: string | string[] | undefined) => (Array.isArray(param) ? param[0] : param);

/** The `origin` parameter of an address, cut to the length of a Pack id. It is only ever compared with the choices. */
export function originFromParam(param: string | string[] | undefined): string | null {
  return String(first(param) ?? "").slice(0, 100) || null;
}

/** The `kind` parameter of an address; any other word is no filter. */
export function kindFromParam(param: string | string[] | undefined): MetricKind | null {
  const kind = first(param);
  return kind === "values" || kind === "calculated" ? kind : null;
}

/** One choice of the Origin or Kind filter, with how many Metrics of this view it has. */
export type Choice<V extends string = string> = { value: V; label: string; n: number };

/** The choices a filter row offers: those with a Metric in this view, and the picked one. None, so no row, when there is
 * nothing to choose between and nothing picked to take back. */
export function offeredChoices<V extends string>(all: readonly Choice<V>[], picked: string | null): Choice<V>[] {
  const listed = all.filter((c) => c.n > 0 || c.value === picked);
  return listed.length > 1 || listed.some((c) => c.value === picked) ? listed : [];
}

/** The Metrics list's address for these Tags, the Archived view when asked, and the Origin and Kind filters. */
export function tagFilterHref(tags: readonly string[], archived = false, more: MoreFilters = {}): string {
  const q = new URLSearchParams();
  for (const t of tags) q.append("tag", t);
  if (more.origin) q.set("origin", more.origin);
  if (more.kind) q.set("kind", more.kind);
  // The default order (creation order) stays out of the address.
  if (more.sort && more.sort !== "created") {
    q.set("sort", more.sort);
    if (more.reverse) q.set("order", "reverse");
  }
  if (more.q) q.set("q", more.q);
  if (archived) q.set("show", "archived");
  const s = q.toString();
  return s ? `/metrics?${s}` : "/metrics";
}

/** The longest search the Metrics list takes; a longer one is cut. */
export const SEARCH_MAX = 100;

/** The `q` parameter of an address: one line of words, spaces folded, cut to SEARCH_MAX. It is only ever compared with text
 * already in memory for this person, never built into a query. */
export function searchFromParam(param: string | string[] | undefined): string {
  return String(first(param) ?? "").replace(/\s+/g, " ").trim().slice(0, SEARCH_MAX);
}

/** Whether a Metric answers a search: every word of it is found, ignoring case, in its name, description, other names or Tag
 * names. Only text of a Metric the person already sees is passed in, so a search never shows more than the list does. */
export function metricMatchesSearch(search: string, m: { name: string; description?: string | null; other_names?: string | null }, tagNames: readonly string[] = []): boolean {
  const words = search.toLowerCase().split(" ").filter(Boolean);
  if (!words.length) return true;
  const hay = [m.name, m.description ?? "", m.other_names ?? "", ...tagNames].join("\n").toLowerCase();
  return words.every((w) => hay.includes(w));
}
