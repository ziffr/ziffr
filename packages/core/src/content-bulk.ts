// Content (GLOSSARY: Content, View Link; spec 0084 part C, ticket C3): tidying the Content list in bulk. An Owner or Admin
// ticks rows and revokes the View Links among them. Each id is checked on the server to be in this Workspace and something
// the actor may see and change, then goes through the single operation (`revokeViewLink`), so its rules and its Audit Log
// line are the same as for one. One failure never hides the others, and an id that is missing, foreign or not the actor's to
// see gets the same plain answer, so the call never says whether such an item exists.
import { db } from "./db";
import { Forbidden, Refused, type Actor } from "./actor";
import { refuseInDemo } from "./demo";
import { createViewLink, revokeViewLink } from "./view-links";
import { audit } from "./audit-log";
import { effectiveLimit } from "./limits";

/** The most ids one call takes. */
export const CONTENT_BULK_MAX = 50;
/** What can be done to many items at once. */
export const CONTENT_BULK_ACTIONS = ["revoke_view_links", "archive"] as const;
/** One of the bulk actions. */
export type ContentBulkAction = (typeof CONTENT_BULK_ACTIONS)[number];
/** Kinds of Content that can be archived. None of the listed kinds has an archive yet (only Metrics, which are not in the
 * list), so `archive` says so for every id until one does. */
export const ARCHIVABLE_KINDS: readonly string[] = [];

/** How one id went: done, or why not in plain words. */
export type ContentBulkResult = { id: number; ok: boolean; message: string };
/** The answer: one result per distinct id, in the order given, and how many were done. */
export type ContentBulkAnswer = { action: ContentBulkAction; done: number; results: ContentBulkResult[] };

const NOT_YOURS = "Not found, or you may not change it.";

/** Revokes the View Links, or archives the items, that the Owner or Admin chose. Refuses a bad shape or a Role that may not
 * (a Member, a Guest, any Access Key) before anything is read; otherwise answers one result per id. */
export async function bulkContentAction(actor: Actor, input: { action: string; ids: unknown; kind?: string }): Promise<ContentBulkAnswer> {
  refuseInDemo(actor);
  if (actor.key || !actor.personId || !actor.workspaceId) throw new Forbidden();
  if (actor.role !== "owner" && actor.role !== "admin") throw new Forbidden();
  if (!input || typeof input !== "object") throw new Forbidden();
  const action = input.action;
  if (!(CONTENT_BULK_ACTIONS as readonly string[]).includes(action)) throw new Forbidden();
  const ids = input.ids;
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > CONTENT_BULK_MAX || !ids.every((x) => Number.isInteger(x) && x > 0 && x < 2 ** 31)) {
    throw new Error(`Choose between 1 and ${CONTENT_BULK_MAX} items.`);
  }
  const distinct = [...new Set(ids as number[])];
  const results: ContentBulkResult[] = [];

  if (action === "archive") {
    // Nothing in the list can be archived yet: refused for each, whatever the ids.
    const kind = typeof input.kind === "string" ? input.kind : "";
    for (const id of distinct) results.push({ id, ok: false, message: ARCHIVABLE_KINDS.includes(kind) ? NOT_YOURS : "This kind of item cannot be archived yet." });
    return { action: "archive", done: 0, results };
  }

  // One read for the lot, in this Workspace only: what is not in it is the same as what does not exist.
  const ws = actor.workspaceId;
  const me = actor.personId;
  const { data: links, error } = await db().from("view_links").select("id, object_type, object_id, created_by, revoked_at").eq("workspace_id", ws).in("id", distinct);
  if (error) throw new Error("The View Links could not be read. Try again.");
  const byId = new Map((links ?? []).map((l) => [l.id as number, l]));
  // Who owns the dashboards and decks behind them: a link is the actor's to see when they made it or own what it shows.
  const owners = new Map<string, string>();
  for (const type of ["dashboard", "deck"] as const) {
    const objIds = [...new Set((links ?? []).filter((l) => l.object_type === type).map((l) => l.object_id as number))];
    if (!objIds.length) continue;
    const { data, error: e } = await db().from(type === "dashboard" ? "dashboards" : "decks").select("id, owner_id").eq("workspace_id", ws).in("id", objIds);
    if (e) throw new Error("The View Links could not be read. Try again.");
    for (const o of data ?? []) owners.set(`${type}:${o.id}`, o.owner_id as string);
  }
  for (const id of distinct) {
    const l = byId.get(id);
    const seen = l && (l.created_by === me || owners.get(`${l.object_type}:${l.object_id}`) === me);
    if (!l || !seen) { results.push({ id, ok: false, message: NOT_YOURS }); continue; }
    if (l.revoked_at) { results.push({ id, ok: false, message: "Already revoked." }); continue; }
    try {
      await revokeViewLink(actor, id);
      results.push({ id, ok: true, message: "Revoked." });
    } catch (e) {
      // A refusal is said in plain words; anything else is a fault for this one, never for the rest.
      results.push({ id, ok: false, message: e instanceof Forbidden ? "Only the owner of what it shows can revoke it." : "Could not be revoked. Try again." });
    }
  }
  return { action: "revoke_view_links", done: results.filter((r) => r.ok).length, results };
}

/** What can get a View Link from Content. */
export const LINKABLE_KINDS = ["dashboard", "deck"] as const;
/** How long a View Link made from Content lasts, as in the form on the item itself (30 days, the Workspace's longest if shorter). */
export const BULK_LINK_DAYS = 30;
/** How one item went. The token is the address's secret, sent back once to the person who made it; it is never logged or put in a URL. */
export type ViewLinkMade = { kind: (typeof LINKABLE_KINDS)[number]; id: number; ok: boolean; message: string; token?: string };

/** Makes one live View Link, with the form's defaults (no label, no names), for each chosen Dashboard or Deck, through
 * `createViewLink` so its rules (only the owner of the item, share permission, Workspace limits, Tags, trial end) and its Audit
 * Log line are the same as for one. A Member, an Owner or an Admin may ask, as people; Guests and Access Keys never. An item that is
 * missing, foreign, hidden or not theirs gets one answer, so it is never named. The summary line in the Audit Log holds counts only. */
export async function bulkCreateViewLinks(actor: Actor, input: { items: unknown }): Promise<{ done: number; results: ViewLinkMade[] }> {
  refuseInDemo(actor);
  if (actor.key || !actor.personId || !actor.workspaceId) throw new Forbidden();
  if (actor.role === "guest") throw new Forbidden();
  const items = input && typeof input === "object" ? input.items : undefined;
  const bad = () => new Error(`Choose between 1 and ${CONTENT_BULK_MAX} Dashboards or Decks.`);
  if (!Array.isArray(items) || items.length === 0 || items.length > CONTENT_BULK_MAX) throw bad();
  const wanted: { kind: (typeof LINKABLE_KINDS)[number]; id: number }[] = [];
  for (const x of items as { kind?: unknown; id?: unknown }[]) {
    if (!x || typeof x !== "object" || !(LINKABLE_KINDS as readonly unknown[]).includes(x.kind) || !Number.isInteger(x.id) || (x.id as number) < 1 || (x.id as number) >= 2 ** 31) throw bad();
    if (!wanted.some((w) => w.kind === x.kind && w.id === x.id)) wanted.push({ kind: x.kind as (typeof LINKABLE_KINDS)[number], id: x.id as number });
  }
  const days = Math.min(BULK_LINK_DAYS, await effectiveLimit("viewLinkDays", actor.workspaceId));
  const expires = new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
  const results: ViewLinkMade[] = [];
  for (const w of wanted) {
    try {
      const token = await createViewLink(actor, w.kind, w.id, { label: "", expires, frozen: false });
      results.push({ ...w, ok: true, message: "View Link made.", token });
    } catch (e) {
      // Not the owner of it, or no such item: the same words. A plain refusal (a Tag widget, a trial limit) is said as it is
      // (only an owner reaches those, and they name nothing); anything else is a fault for this one only.
      results.push({ ...w, ok: false, message: e instanceof Forbidden ? NOT_YOURS : e instanceof Refused ? e.message : "The View Link could not be made. Try again." });
    }
  }
  const done = results.filter((r) => r.ok).length;
  // The links exist and their owner can see and revoke them, so a failed summary line must never throw the tokens away.
  try {
    await audit(actor, { kind: "content.view_links_created", object: { type: "workspace", id: actor.workspaceId }, details: { asked: wanted.length, made: done, failed: wanted.length - done } });
  } catch (e) {
    console.error("content.view_links_created: summary audit write failed", e instanceof Error ? e.message : "unknown"); // never the tokens
  }
  return { done, results };
}
