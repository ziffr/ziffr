// Content (GLOSSARY: Content; spec 0084 part C, ticket C2): what the address of the Content page may carry, read and written
// in one place. Pure: no database. Everything from the address is checked again by the core's `listContent`.
import { CONTENT_KINDS, type ContentFilters, type ContentKind } from "@ziffr/core/content-list";

/** The choices in the address: kinds (comma-separated), search text, owner id, shared state, days unchanged, "1" for only what has a View Link, page. */
export type Params = { kinds?: string; q?: string; owner?: string; shared?: string; days?: string; link?: string; page?: string };

/** What each kind is called on the page, in the spec's order. */
export const KIND_LABELS: Record<ContentKind, string> = { dashboard: "Dashboards", deck: "Decks", view_link: "View Links", snapshot: "Snapshots", deck_template: "Deck Templates", finding: "Findings" };
/** The same, one of each, for a row. */
export const KIND_ONE: Record<ContentKind, string> = { dashboard: "Dashboard", deck: "Deck", view_link: "View Link", snapshot: "Snapshot", deck_template: "Deck Template", finding: "Finding" };

/** The "not changed for" choices, in days. */
export const DAYS_CHOICES = [30, 90, 180, 365] as const;

type Raw = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** The address's choices as the page uses them: anything unknown is dropped, so a made-up address shows the plain list. */
export function readParams(raw: Raw): { sp: Params; kinds: ContentKind[]; query: string; filters: ContentFilters; page: number } {
  const named = new Set((Array.isArray(raw.kinds) ? raw.kinds : [raw.kinds ?? ""]).flatMap((s) => s.split(",")));
  const some = CONTENT_KINDS.filter((k) => named.has(k));
  const kinds = some.length === CONTENT_KINDS.length ? [] : some;
  const query = (one(raw.q) ?? "").trim().slice(0, 100);
  const owner = one(raw.owner);
  const shared = one(raw.shared);
  const days = Number(one(raw.days));
  const page = Number(one(raw.page));
  const filters: ContentFilters = {};
  if (owner && /^[A-Za-z0-9_-]{1,64}$/.test(owner)) filters.ownerId = owner;
  if (shared === "private" || shared === "shared") filters.shared = shared;
  if ((DAYS_CHOICES as readonly number[]).includes(days)) filters.unchangedDays = days;
  if (one(raw.link) === "1") filters.hasViewLink = true;
  const pageNo = Number.isInteger(page) && page >= 1 && page <= 100000 ? page : 1;
  const sp: Params = { kinds: kinds.join(","), q: query, owner: filters.ownerId ?? "", shared: filters.shared ?? "", days: filters.unchangedDays ? String(filters.unchangedDays) : "", link: filters.hasViewLink ? "1" : "", page: pageNo > 1 ? String(pageNo) : "" };
  return { sp, kinds, query, filters, page: pageNo };
}

/** The address of the page with some choices changed; empty ones are left out. A change of any choice but the page starts at page 1. */
export function href(sp: Params, change: Params): string {
  const q = new URLSearchParams();
  const base = "page" in change ? sp : { ...sp, page: "" };
  for (const [k, v] of Object.entries({ ...base, ...change })) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `/content?${s}` : "/content";
}
