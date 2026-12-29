// Content (GLOSSARY: Content, Dashboard, Deck, View Link, Snapshot, Deck Template, Finding; spec 0084 part C, ticket C1):
// the one list of what people made in a Workspace, for the Content page. Visibility is the product: the list holds only
// what the actor may see by Shares, Groups and Roles. An Owner or Admin gains no access by their Role: what they may not
// see is counted per owner ("Private items of Ben: 3"), never named. A Member gets their own things; a Guest nothing.
// A row is a dashboard, deck or Deck Template with its Findings, Snapshots and View Links as parts. The grouping is done
// only among the items the actor may already see, so it says nothing of a parent or part they may not see.
import { lockedKitThings } from "./kit-lock";
import { format } from "date-fns";
import { db } from "./db";
import { Forbidden, type Actor } from "./actor";
import { getBoardShares, visibleMetricIds } from "./access";
import { objectRoles } from "./visibility";
import { openRows } from "./sealed-columns";
import { snapshotTitle } from "./snapshot-periods";
import { writtenName } from "./placeholders";
import { widgetMetricIds } from "./widget-metrics";
import { getMetrics } from "./workspace-data";
import type { WidgetSettings } from "./types";
import { TEMPLATES } from "./widget-templates";
import { ServerFault } from "./server-fault";
import { MADE_DECKS_ON } from "./made-decks-on";

/** The kinds of thing the list holds, in the order of the spec. Anything else from a browser is refused. */
export const CONTENT_KINDS = ["dashboard", "deck", "view_link", "snapshot", "deck_template", "finding"] as const;
/** One kind of thing in the list. */
export type ContentKind = (typeof CONTENT_KINDS)[number];

/** Rows per page at most; a larger request is cut to it, whatever the browser asks. */
export const CONTENT_PAGE_MAX = 50;
/** The longest search text kept, and the most days of "not changed for". */
const SEARCH_MAX = 100;
const DAYS_MAX = 3650;
/** The most rows read per kind, so one Workspace cannot make one request unbounded. */
const READ_MAX = 5000;
/** The most parts sent with one row; `partsTotal` says how many there are. */
export const CONTENT_PARTS_MAX = 100;
/** The kinds that make a row of their own; the others are parts of a dashboard or deck. */
const ROW_KINDS = ["dashboard", "deck", "deck_template"] as const;
/** How many rows of each kind match the search and filters (the kinds asked for do not change them). */
export type ContentCounts = { all: number; dashboard: number; deck: number; deck_template: number };

/** What a person may narrow the list by; every field is checked on the server and anything unknown is refused. */
export type ContentFilters = { ownerId?: string; shared?: "private" | "shared"; unchangedDays?: number; hasViewLink?: boolean };
/** The request: kinds (all when empty), search in names, filters and the page (from 1). */
export type ContentRequest = { kinds?: readonly string[]; query?: string; filters?: ContentFilters; page?: number; pageSize?: number };

/** One item the actor may see. `name` is the dashboard, deck or template's name, a Finding's title or first written words, or a View Link's label, or a Snapshot's label. */
export type ContentItem = {
  kind: ContentKind; id: number; name: string; ownerId: string; changedAt: string;
  /** Other people who see it, by Shares and Groups: 0 means only the owner. A View Link or Snapshot says nothing of its own. */
  sharedWith: number;
  /** Whether a live View Link of its dashboard or deck exists (for the kinds that can have one). */
  hasViewLink: boolean;
  /** Held by a locked Starter Kit: a dashboard or deck itself, or one of its parts. Named, never opened. */
  locked?: boolean;
  /** An archived Dashboard or Deck: hidden from the other lists, not from here. */
  archived?: boolean;
  /** Where it lives: a Snapshot's, a Finding's or a View Link's dashboard or deck. */
  parent?: { type: "dashboard" | "deck"; id: number };
  /** A View Link's end date, whether it was revoked, and whether it is frozen. */
  link?: { expiresAt: string; revoked: boolean; frozen: boolean };
  /** `changedAt` is when it was made: no later change is on record. */
  createdOnly?: boolean;
};
/** One row: a thing with its parts, or a part whose dashboard or deck the actor may not see (or does not list). */
export type ContentRow = ContentItem & {
  /** The parts to show, newest first, at most `CONTENT_PARTS_MAX`; `partsTotal` counts them all. */
  parts: ContentItem[];
  partsTotal: number;
  /** False when the row is there only for a part: it did not match the search, filters or kinds itself. */
  matched: boolean;
};
/** Items of one owner that the actor may not see: a number only, never a name, id or title. */
export type PrivateCount = { ownerId: string; count: number };
/** One page of the list. `total` counts the rows after the search, filters and kinds. `truncated` is true when a read hit
 * the server's cap, so the list may be incomplete (fail closed: said, not hidden). */
export type ContentPage = { items: ContentRow[]; counts: ContentCounts; privateCounts: PrivateCount[]; /** For Owners and Admins: everyone who owns a Dashboard or Deck here, with how many (a number only). */ owners: PrivateCount[]; total: number; page: number; pageSize: number; truncated: boolean };

type Raw = { kind: ContentKind; id: number; name: string; ownerId: string; changedAt: string; createdOnly?: boolean; archived?: boolean; parent?: ContentItem["parent"]; link?: ContentItem["link"]; seen: boolean };

const STORY_VIEWS = Object.values(TEMPLATES).filter((t) => t.kind === "story").map((t) => t.id as string);
const ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Checks a request from a browser and returns it in the shape the reader uses; refuses what it does not know. */
function checked(input: ContentRequest): { kinds: ContentKind[]; query: string; filters: ContentFilters; page: number; pageSize: number } {
  if (!input || typeof input !== "object") throw new Forbidden();
  const kinds: ContentKind[] = [];
  for (const k of input.kinds ?? []) {
    if (typeof k !== "string" || !(CONTENT_KINDS as readonly string[]).includes(k)) throw new Forbidden();
    if (!kinds.includes(k as ContentKind)) kinds.push(k as ContentKind);
  }
  const query = typeof input.query === "string" ? input.query.trim().slice(0, SEARCH_MAX).toLowerCase() : "";
  if (input.filters === null) throw new Forbidden();
  const f = input.filters ?? {};
  if (typeof f !== "object" || f === null) throw new Forbidden();
  const out: ContentFilters = {};
  if (f.ownerId !== undefined) { if (typeof f.ownerId !== "string" || !ID.test(f.ownerId)) throw new Forbidden(); out.ownerId = f.ownerId; }
  if (f.shared !== undefined) { if (f.shared !== "private" && f.shared !== "shared") throw new Forbidden(); out.shared = f.shared; }
  if (f.unchangedDays !== undefined) { if (!Number.isInteger(f.unchangedDays) || f.unchangedDays < 1 || f.unchangedDays > DAYS_MAX) throw new Forbidden(); out.unchangedDays = f.unchangedDays; }
  if (f.hasViewLink !== undefined) { if (typeof f.hasViewLink !== "boolean") throw new Forbidden(); out.hasViewLink = f.hasViewLink; }
  const page = input.page === undefined ? 1 : input.page;
  const size = input.pageSize === undefined ? CONTENT_PAGE_MAX : input.pageSize;
  if (!Number.isInteger(page) || page < 1 || page > 100000 || !Number.isInteger(size) || size < 1) throw new Forbidden();
  return { kinds: kinds.length ? kinds : [...CONTENT_KINDS], query, filters: out, page, pageSize: Math.min(size, CONTENT_PAGE_MAX) };
}

/** The Content list for the actor: Owners and Admins see what they may see plus counts of the rest by owner, a Member
 * only what they own (no counts), a Guest and any Access Key nothing. No audit line: a read changes nothing. */
export async function listContent(actor: Actor, input: ContentRequest): Promise<ContentPage> {
  // An Access Key or other non-person is not an Actor of a person: refused before anything is read.
  if (actor.key || !actor.personId || !actor.workspaceId) throw new Forbidden();
  if (actor.role !== "owner" && actor.role !== "admin" && actor.role !== "member") throw new Forbidden();
  const req = checked(input);
  const ws = actor.workspaceId;
  const me = actor.personId;
  const wide = actor.role !== "member";
  const want = new Set(req.kinds);
  let truncated = false;
  // A failed read is a server fault, never an empty list (an empty list would read as "nothing is hidden").
  const rowsOf = <T,>(r: { data: unknown; error: { message: string } | null }): T[] => {
    if (r.error) throw new ServerFault("The Content list could not be read.");
    const d = (r.data ?? []) as T[];
    if (d.length >= READ_MAX) truncated = true;
    return d;
  };
  const [shares, dashRows, deckRows, kitLocked] = await Promise.all([
    getBoardShares(ws),
    db().from("dashboards").select("id, name, owner_id, kind, created_at, workspace_id, archived_at").eq("workspace_id", ws).order("id").limit(READ_MAX),
    db().from("decks").select("id, name, owner_id, updated_at, workspace_id, archived_at").eq("workspace_id", ws).order("id").limit(READ_MAX),
    lockedKitThings(ws),
  ]);
  const dashboards = rowsOf<{ id: number; name: string; owner_id: string; kind: string; created_at: string; workspace_id: string; archived_at: string | null }>(dashRows as never);
  const decks = rowsOf<{ id: number; name: string; owner_id: string; updated_at: string; workspace_id: string; archived_at: string | null }>(deckRows as never);
  const dashRoles = objectRoles(ws, me, "dashboard", dashboards, shares);
  const deckRoles = objectRoles(ws, me, "deck", decks, shares);
  const dashById = new Map(dashboards.map((d) => [d.id, d]));
  const dashSeen = (id: number) => dashRoles.has(id);
  // Whether the actor owns the object: only an owner may read its View Links (the same rule as `listViewLinks`).
  const dashOwn = (id: number) => dashById.get(id)?.owner_id === me;
  const deckOwn = (id: number) => decks.find((d) => d.id === id)?.owner_id === me;
  const deckSeen = (id: number) => deckRoles.has(id);
  // People who see an object besides its owner: Shares, Groups expanded, counted once each.
  const sharedWith = (type: "dashboard" | "deck", id: number, owner: string) => new Set(shares.filter((s) => s.object_type === type && s.object_id === id && s.user_id && s.user_id !== owner).map((s) => s.user_id)).size;

  // A dashboard row has no "updated" time of its own: the last change is its newest Version (only asked for the seen ones).
  const changed = new Map<number, string>();
  const seenIds = [...dashRoles.keys()].map(Number);
  for (let i = 0; i < seenIds.length; i += 500) {
    const res = await db().rpc("dashboard_change_times", { p_workspace: ws, p_ids: seenIds.slice(i, i + 500) });
    if (res.error) throw new ServerFault("The Content list could not be read.");
    for (const r of (res.data ?? []) as { dashboard_id: number; changed_at: string }[]) changed.set(r.dashboard_id, r.changed_at);
  }

  const raw: Raw[] = [];
  for (const d of dashboards) raw.push({ kind: "dashboard", id: d.id, name: d.name, ownerId: d.owner_id, changedAt: changed.get(d.id) ?? d.created_at, createdOnly: !changed.has(d.id), archived: !!d.archived_at, seen: dashSeen(d.id) });
  for (const d of decks) raw.push({ kind: "deck", id: d.id, name: d.name, ownerId: d.owner_id, changedAt: d.updated_at, archived: !!d.archived_at, seen: deckSeen(d.id) });

  // View Links: never the token (it is the secret that opens the link). Seen only when the actor made it or owns its
  // object, as in `listViewLinks`: seeing a dashboard or deck through a Share is not seeing who made links to it.
  const linkedObjects = new Set<string>();
  const linkRes = await db().from("view_links").select("id, object_type, object_id, created_by, label, expires_at, revoked_at, created_at, frozenType:frozen->>type").eq("workspace_id", ws).order("id").limit(READ_MAX);
  const links = rowsOf<unknown>(linkRes as never);
  const today = new Date().toISOString().slice(0, 10);
  for (const l of links as unknown as { id: number; object_type: "dashboard" | "deck"; object_id: number; created_by: string; label: string; expires_at: string; revoked_at: string | null; created_at: string; frozenType: string | null }[]) {
    const owned = l.object_type === "dashboard" ? dashOwn(l.object_id) : deckOwn(l.object_id);
    // The flag follows the same rule: an object the actor does not own says nothing of its links.
    if (owned && !l.revoked_at && l.expires_at >= today) linkedObjects.add(`${l.object_type}:${l.object_id}`);
    const seen = l.created_by === me || owned;
    raw.push({ kind: "view_link", id: l.id, name: l.label, ownerId: l.created_by, changedAt: l.created_at, parent: { type: l.object_type, id: l.object_id }, link: { expiresAt: l.expires_at, revoked: Boolean(l.revoked_at), frozen: Boolean(l.frozenType) }, seen });
  }

  // Snapshots: a deleted one is a bare marker and not listed; a draft is for those who write the dashboard, so it is left out here (never counted by name).
  {
    const snapRes = await db().from("dashboard_snapshots").select("id, dashboard_id, label, interim, taken_at, shown_at").eq("workspace_id", ws).is("deleted_at", null).order("id").limit(READ_MAX);
    for (const s of rowsOf<{ id: number; dashboard_id: number; label: string; interim: boolean; taken_at: string; shown_at: string | null }>(snapRes as never)) {
      // A draft is in neither the list nor the counts, whoever sees its dashboard.
      if (!s.shown_at) continue;
      const dash = dashById.get(s.dashboard_id);
      if (!dash) continue;
      const seen = dashSeen(s.dashboard_id);
      raw.push({ kind: "snapshot", id: s.id, name: snapshotTitle({ label: s.label, interim: s.interim, takenAt: s.taken_at }, (iso) => format(new Date(iso), "d MMM yyyy")), ownerId: dash.owner_id, changedAt: s.taken_at, parent: { type: "dashboard", id: s.dashboard_id }, seen });
    }
  }

  // Findings: the widgets of dashboards drawn as editorial graphics; their words are sealed, opened only for the ones seen.
  // A Finding is named by its title, else by its first written words as the dashboard shows them (never filled in: see `writtenName`).
  // Its card hides those words from who does not see every Metric it draws (widget-body.tsx), so they get the title only, also in
  // the search. An Offered Metric is not among the Workspace's visible ones here, so such a Finding keeps to its title too.
  if (STORY_VIEWS.length) {
    const findRes = await db().from("widgets").select("id, dashboard_id, template, title, settings, metric_ids, created_at, workspace_id").eq("workspace_id", ws).not("dashboard_id", "is", null).in("template", STORY_VIEWS).order("id").limit(READ_MAX);
    const rows = rowsOf<{ id: number; dashboard_id: number; template: string; title: string | null; settings: WidgetSettings | null; metric_ids: number[]; created_at: string; workspace_id: string }>(findRes as never);
    const shown = await openRows("widgets", ws, rows.filter((w) => dashSeen(w.dashboard_id)));
    const drawn = new Map(shown.map((w) => [w.id, widgetMetricIds(w.metric_ids, w.settings ?? undefined)]));
    // Read only when some Finding draws a Metric.
    const sees = [...drawn.values()].some((ids) => ids.length) ? await visibleMetricIds(ws, me, await getMetrics(ws)) : new Set<number>();
    const names = new Map(shown.map((w) => {
      if (!drawn.get(w.id)!.every((id) => sees.has(id))) return [w.id, w.title ?? ""];
      const s = w.settings ?? {};
      // Only a composed Finding draws a kicker and a footnote.
      const words = w.template === "story" ? [s.headline, s.kicker, s.subline, s.footnote, s.source] : [s.headline, s.subline, s.source];
      return [w.id, kitLocked.dashboard.has(w.dashboard_id) ? w.title ?? "" : writtenName([w.title, ...words])];
    }));
    for (const w of rows) {
      const dash = dashById.get(w.dashboard_id);
      if (!dash) continue;
      const seen = dashSeen(w.dashboard_id);
      raw.push({ kind: "finding", id: w.id, name: seen ? names.get(w.id) ?? "" : "", ownerId: dash.owner_id, changedAt: w.created_at, parent: { type: "dashboard", id: w.dashboard_id }, seen });
    }
  }

  // Deck Templates are the Workspace's to see (everyone sees them, only their maker changes them), so none is hidden;
  // a made one is left out while made decks are off, as `listDeckTemplates` does.
  {
    const tplRes = await db().from("team_templates").select("id, name, owner_id, updated_at, body").eq("workspace_id", ws).eq("kind", "deck").order("id").limit(READ_MAX);
    for (const t of rowsOf<{ id: number; name: string; owner_id: string; updated_at: string; body: { made?: unknown } | null }>(tplRes as never)) if (MADE_DECKS_ON || !t.body?.made) raw.push({ kind: "deck_template", id: t.id, name: t.name, ownerId: t.owner_id, changedAt: t.updated_at, seen: true });
  }

  // A Member's page is their own things; an Owner or Admin's is what they may see.
  const mine = wide ? raw : raw.filter((r) => r.ownerId === me);
  const privateByOwner = new Map<string, number>();
  if (wide) for (const r of mine) if (!r.seen && want.has(r.kind)) privateByOwner.set(r.ownerId, (privateByOwner.get(r.ownerId) ?? 0) + 1);

  const cutoff = req.filters.unchangedDays ? Date.now() - req.filters.unchangedDays * 86400000 : null;
  // Everything below works on what the actor may see and nothing else.
  const visible: { item: ContentItem; match: boolean }[] = [];
  for (const r of mine) {
    if (!r.seen) continue;
    const base = r.kind === "dashboard" ? { type: "dashboard" as const, id: r.id } : r.kind === "deck" ? { type: "deck" as const, id: r.id } : r.parent;
    const own = r.kind === "dashboard" || r.kind === "deck";
    const shared = own ? sharedWith(base!.type, r.id, r.ownerId) : 0;
    const hasViewLink = base ? linkedObjects.has(`${base.type}:${base.id}`) : false;
    const match =
      (!req.query || r.name.toLowerCase().includes(req.query)) &&
      (!req.filters.ownerId || r.ownerId === req.filters.ownerId) &&
      (cutoff === null || Date.parse(r.changedAt) <= cutoff) &&
      (req.filters.shared !== "private" || (own && shared === 0)) &&
      (req.filters.shared !== "shared" || (own && shared > 0)) &&
      (req.filters.hasViewLink === undefined || hasViewLink === req.filters.hasViewLink);
    // A parent the actor may not see is not named, not even by its id (a View Link they made on it stays a row of its own).
    const parent = r.parent && (r.parent.type === "dashboard" ? dashSeen(r.parent.id) : deckSeen(r.parent.id)) ? r.parent : undefined;
    const locked = base ? kitLocked[base.type].has(base.id) : false;
    visible.push({ match, item: { kind: r.kind, id: r.id, name: r.name, ownerId: r.ownerId, changedAt: r.changedAt, sharedWith: shared, hasViewLink, ...(r.createdOnly ? { createdOnly: true } : {}), ...(r.archived ? { archived: true } : {}), ...(parent ? { parent } : {}), ...(r.link ? { link: r.link } : {}), ...(locked ? { locked: true } : {}) } });
  }

  // Newest change first; ties by kind then id, so a page is the same every time.
  const order = (a: ContentItem, b: ContentItem) => b.changedAt.localeCompare(a.changedAt) || CONTENT_KINDS.indexOf(a.kind) - CONTENT_KINDS.indexOf(b.kind) || a.id - b.id;
  const isThing = (i: ContentItem) => (ROW_KINDS as readonly string[]).includes(i.kind);
  const partsOf = new Map<string, typeof visible>(visible.filter((v) => isThing(v.item)).map((v) => [`${v.item.kind}:${v.item.id}`, []]));
  const alone: typeof visible = [];
  for (const v of visible) {
    if (isThing(v.item)) continue;
    // Nested only under a thing that is in this list; otherwise (unseen, or not the Member's own) the part stands alone.
    const under = v.item.parent && partsOf.get(`${v.item.parent.type}:${v.item.parent.id}`);
    if (under) under.push(v);
    else alone.push(v);
  }
  const wantsParts = CONTENT_KINDS.some((k) => want.has(k) && !(ROW_KINDS as readonly string[]).includes(k));
  const counts: ContentCounts = { all: 0, dashboard: 0, deck: 0, deck_template: 0 };
  const rows: ContentRow[] = [];
  for (const v of visible) {
    if (!isThing(v.item)) continue;
    const kind = v.item.kind as (typeof ROW_KINDS)[number];
    const all = partsOf.get(`${kind}:${v.item.id}`)!;
    const hits = all.filter((p) => p.match);
    if (v.match || hits.length) { counts[kind] += 1; counts.all += 1; }
    // A row that matches shows all its parts, else only the matching ones; kinds picked in the filters narrow them further.
    const matched = want.has(kind) && v.match;
    let shown = matched ? all : hits;
    if (want.has(kind) ? wantsParts : true) shown = shown.filter((p) => want.has(p.item.kind));
    if (!matched && !(want.has(kind) ? hits.length : shown.length)) continue;
    const parts = shown.map((p) => p.item).sort(order);
    rows.push({ ...v.item, parts: parts.slice(0, CONTENT_PARTS_MAX), partsTotal: parts.length, matched });
  }
  for (const v of alone) {
    if (!v.match) continue;
    counts.all += 1;
    if (want.has(v.item.kind)) rows.push({ ...v.item, parts: [], partsTotal: 0, matched: true });
  }
  rows.sort(order);
  const from = (req.page - 1) * req.pageSize;
  const items = rows.slice(from, from + req.pageSize);

  // The counts of hidden things follow the kinds asked for but not the search or filters, so a row never says less than the whole of what is hidden.
  const privateCounts = [...privateByOwner.entries()].map(([ownerId, count]) => ({ ownerId, count })).sort((a, b) => b.count - a.count || a.ownerId.localeCompare(b.ownerId));
  const owned = new Map<string, number>();
  if (wide) for (const r of raw) if (r.kind === "dashboard" || r.kind === "deck") owned.set(r.ownerId, (owned.get(r.ownerId) ?? 0) + 1);
  const owners = [...owned.entries()].map(([ownerId, count]) => ({ ownerId, count })).sort((a, b) => a.ownerId.localeCompare(b.ownerId));
  return { items, counts, privateCounts, owners, total: rows.length, page: req.page, pageSize: req.pageSize, truncated };
}
