// Content (GLOSSARY: Content, Archived Dashboard; spec 0084 part C, ticket C3): archiving Dashboards and Decks, and bringing
// them back. Archiving only hides an item from lists and pickers: whoever could open it by its address or a View Link still
// can, and nothing about who sees what changes. An Owner or Admin archives the ticked items they can see, or everything one
// person owns (counts only, naming nothing, so a private item stays private). Every change is one Audit Log line.
import { db } from "./db";
import { visibleDashboards, visibleDecks } from "./access";
import { Forbidden, type Actor } from "./actor";
import { audit } from "./audit-log";
import { CONTENT_BULK_MAX } from "./content-bulk";
import { ownersAmong } from "./content-handover";
import { deliverNotice } from "./deliveries";
import { mailName } from "./mail-links";
import { refuseInDemo } from "./demo";

/** Kinds of Content that can be archived. */
export const ARCHIVABLE_KINDS = ["dashboard", "deck"] as const;
/** A kind that can be archived. */
export type ArchivableKind = (typeof ARCHIVABLE_KINDS)[number];
/** How one ticked item went: done, or why not in plain words. Never its name. */
export type ContentArchiveResult = { kind: ArchivableKind; id: number; ok: boolean; message: string };
/** The answer. A ticked call gives one result per item; "everything of a person" gives counts only. */
export type ContentArchiveAnswer = { mode: "ids" | "person"; done: number; failed: number; results: ContentArchiveResult[] };

const NOT_YOURS = "Not found, or you may not change it.";
const TABLE = { dashboard: "dashboards", deck: "decks" } as const;
const ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Writes the flag only where it differs and the owner is still `owner`: false when nothing changed. */
async function setOne(actor: Actor, kind: ArchivableKind, id: number, owner: string, archived: boolean): Promise<boolean> {
  // Asked again right before the write: someone made an Owner since the first check is not touched by an Admin.
  if (actor.role !== "owner" && owner !== actor.personId && (await ownersAmong(actor.workspaceId, [owner])).has(owner)) return false;
  const update = db().from(TABLE[kind]).update({ archived_at: archived ? new Date().toISOString() : null }).eq("id", id).eq("workspace_id", actor.workspaceId).eq("owner_id", owner);
  const { data, error } = await (archived ? update.is("archived_at", null) : update.not("archived_at", "is", null)).select("id");
  if (error || !data?.length) return false;
  await audit(actor, { kind: archived ? "content.archived" : "content.unarchived", object: { type: kind, id }, details: { owner_id: owner } });
  return true;
}

/** Archives (`archived: true`) or brings back the ticked Dashboards and Decks (`items`, at most 50) or everything one person
 * owns (`fromPersonId`). Archiving is an Owner's or Admin's; bringing back is also open to the owner of the item. Never a
 * Guest, an Access Key or the demo. Missing, foreign, hidden and not-theirs get one answer. */
export async function archiveContent(actor: Actor, input: { items?: unknown; fromPersonId?: unknown; archived: unknown }): Promise<ContentArchiveAnswer> {
  refuseInDemo(actor);
  if (actor.key || !actor.personId || !actor.workspaceId || actor.role === "guest") throw new Forbidden();
  if (!input || typeof input !== "object" || typeof input.archived !== "boolean") throw new Forbidden();
  const archived = input.archived;
  const manages = actor.role === "owner" || actor.role === "admin";
  if (archived && !manages) throw new Forbidden();
  if ((input.items === undefined) === (input.fromPersonId === undefined)) throw new Error("Choose items or a person, not both.");
  const ws = actor.workspaceId;
  const me = actor.personId;

  if (input.items !== undefined) {
    const items = input.items;
    const bad = () => new Error(`Choose between 1 and ${CONTENT_BULK_MAX} Dashboards or Decks.`);
    if (!Array.isArray(items) || items.length === 0 || items.length > CONTENT_BULK_MAX) throw bad();
    const wanted: { kind: ArchivableKind; id: number }[] = [];
    for (const x of items as { kind?: unknown; id?: unknown }[]) {
      if (!x || typeof x !== "object" || !(ARCHIVABLE_KINDS as readonly unknown[]).includes(x.kind) || !Number.isInteger(x.id) || (x.id as number) < 1 || (x.id as number) >= 2 ** 31) throw bad();
      if (!wanted.some((w) => w.kind === x.kind && w.id === x.id)) wanted.push({ kind: x.kind as ArchivableKind, id: x.id as number });
    }
    // Only what the actor may see: a hidden item answers as a missing one does. Owners and Admins gain no sight by this.
    const [boards, decks] = await Promise.all([visibleDashboards(ws, me, undefined, true), visibleDecks(ws, me, undefined, true)]);
    const seen = new Map([...boards.map((d) => [`dashboard:${d.id}`, d.owner_id] as const), ...decks.map((d) => [`deck:${d.id}`, d.owner_id] as const)]);
    const owners = actor.role === "owner" ? new Set<string>() : await ownersAmong(ws, [...new Set(wanted.flatMap((w) => seen.get(`${w.kind}:${w.id}`) ?? []))]);
    const results: ContentArchiveResult[] = [];
    for (const w of wanted) {
      const owner = seen.get(`${w.kind}:${w.id}`);
      const mine = owner === me;
      // A Member brings back only their own; an Admin leaves an Owner's things alone.
      if (owner === undefined || (!manages && !mine) || (!mine && owners.has(owner))) { results.push({ ...w, ok: false, message: NOT_YOURS }); continue; }
      try {
        const moved = await setOne(actor, w.kind, w.id, owner, archived);
        results.push({ ...w, ok: moved, message: moved ? (archived ? "Archived." : "Brought back.") : archived ? "Already archived, or it could not be." : "Not archived, or it could not be brought back." });
      } catch (e) {
        console.error("content.archive failed", e instanceof Error ? e.message : "unknown");
        results.push({ ...w, ok: false, message: "That did not work. Try again." });
      }
    }
    const done = results.filter((r) => r.ok).length;
    return { mode: "ids", done, failed: results.length - done, results };
  }

  const from = input.fromPersonId;
  if (typeof from !== "string" || !ID.test(from)) throw new Error("Choose whose things.");
  if (!manages && from !== me) throw new Forbidden(NOT_YOURS);
  if (actor.role !== "owner" && from !== me && (await ownersAmong(ws, [from])).has(from)) throw new Forbidden(NOT_YOURS);
  let done = 0;
  let failed = 0;
  for (const kind of ARCHIVABLE_KINDS) {
    for (let after = 0; ;) {
      const q = db().from(TABLE[kind]).select("id").eq("workspace_id", ws).eq("owner_id", from).gt("id", after).order("id").limit(1000);
      const { data, error } = await (archived ? q.is("archived_at", null) : q.not("archived_at", "is", null));
      if (error) throw new Error("The list could not be read. Try again.");
      if (!data?.length) break;
      for (const { id } of data as { id: number }[]) {
        try { if (await setOne(actor, kind, id, from, archived)) done++; else failed++; } catch (e) {
          console.error("content.archive failed", e instanceof Error ? e.message : "unknown");
          failed++;
        }
      }
      after = (data[data.length - 1] as { id: number }).id;
    }
  }
  // The person is told once, by their Delivery Preference, as a new owner is after a hand-over: a count, never a name of a thing.
  if (archived && done > 0 && from !== me) {
    const { data: mine } = await db().from("memberships").select("profiles(name)").eq("workspace_id", ws).eq("user_id", me).maybeSingle();
    const by = mailName((mine?.profiles as unknown as { name: string } | null)?.name ?? "An Admin");
    const one = done === 1;
    await deliverNotice(ws, { recipientId: from, senderId: me, subject: `${done} of your items ${one ? "was" : "were"} archived`, text: `${by} archived ${done} of your ${one ? "Dashboards or Decks" : "Dashboards and Decks"}. Nothing is deleted: find ${one ? "it" : "them"} under Content, where you can bring ${one ? "it" : "them"} back.`, link: "/content", quiet: true }).catch(() => {});
  }
  return { mode: "person", done, failed, results: [] };
}
