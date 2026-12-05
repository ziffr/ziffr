// Content (GLOSSARY: Content, View Link; spec 0084 part C, ticket C3): tidying the Content list in bulk. An Owner or Admin
// ticks rows and revokes the View Links among them. Each id is checked on the server to be in this Workspace and something
// the actor may see and change, then goes through the single operation (`revokeViewLink`), so its rules and its Audit Log
// line are the same as for one. One failure never hides the others, and an id that is missing, foreign or not the actor's to
// see gets the same plain answer, so the call never says whether such an item exists.
import { db } from "./db";
import { Forbidden, type Actor } from "./actor";
import { refuseInDemo } from "./demo";
import { revokeViewLink } from "./view-links";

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
