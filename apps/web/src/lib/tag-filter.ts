// The filters of the Metrics list (Tag, Origin, Kind) live in the address. The Tag filter (GLOSSARY: Tag; spec 0038): `?tag=finance&tag=monthly` shows the
// Metrics that carry all of them, so a filtered list can be bookmarked and shared. The address is untrusted input: it is
// cut to a few short words here and compared by the core against the Tags the person sees, never built into a query.
import { DEFAULT_SORT } from "@/lib/metric-sort";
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
export type MoreFilters = { origin?: string | null; kind?: MetricKind | null; updated?: Recency | null; sort?: string | null; reverse?: boolean; q?: string; page?: number };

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

/** The Updated filter's values: how long ago a Metric's latest value is. */
export type Recency = "week" | "month" | "quarter" | "older" | "none";

/** The words of each range. */
export const RECENCY_LABEL: Record<Recency, string> = { week: "Last 7 days", month: "Last 30 days", quarter: "Last 90 days", older: "Older than 90 days", none: "No value yet" };

/** The `updated` parameter of an address; any other word is no filter. */
export function recencyFromParam(param: string | string[] | undefined): Recency | null {
  const v = first(param);
  return v === "week" || v === "month" || v === "quarter" || v === "older" || v === "none" ? v : null;
}

const DAY = 86_400_000;
/** How long ago the start of a Metric's latest period is, as a range: `latest` and `today` are yyyy-mm-dd, null for no value. A range holds the shorter ones too (the last 90 days include the last 7), except the two that stand alone. Pure. */
export function recencyMatches(range: Recency, latest: string | null, today: string): boolean {
  if (range === "none") return latest === null;
  if (latest === null) return false;
  const days = Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${latest}T00:00:00Z`)) / DAY);
  if (Number.isNaN(days)) return false;
  return range === "week" ? days <= 7 : range === "month" ? days <= 30 : range === "quarter" ? days <= 90 : days > 90;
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
  if (more.updated) q.set("updated", more.updated);
  // The default order (newest first) stays out of the address.
  if (more.sort && more.sort !== DEFAULT_SORT) {
    q.set("sort", more.sort);
    if (more.reverse) q.set("order", "reverse");
  }
  if (more.q) q.set("q", more.q);
  if (archived) q.set("show", "archived");
  // The first page stays out of the address.
  if (more.page && more.page > 1) q.set("page", String(more.page));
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

/** How many rows the Metrics list draws at once: a Workspace with a thousand Metrics would otherwise send megabytes for one look. */
export const LIST_PAGE = 100;

/** The part of a list one page shows, from the `page` parameter of an address (untrusted: any other word is the first page, a
 * number past the end is the last). `from` and `to` are the row numbers to say, counted from 1. Pure. */
export function listPage<T>(rows: readonly T[], param: string | string[] | undefined, size = LIST_PAGE): { rows: T[]; page: number; pages: number; from: number; to: number } {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const asked = /^\d{1,6}$/.test(first(param) ?? "") ? Number(first(param)) : 1;
  const page = Math.min(Math.max(asked, 1), pages);
  const start = (page - 1) * size;
  const shown = rows.slice(start, start + size);
  return { rows: shown, page, pages, from: shown.length ? start + 1 : 0, to: start + shown.length };
}
