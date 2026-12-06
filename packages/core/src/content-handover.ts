// Handing Content over (GLOSSARY: Content, Share, Version, Audit Log; spec 0084 part C, ticket C4): an Owner or Admin gives
// ticked Dashboards and Decks to another Member, or everything one person owns ("everything of Ben's", the way to deal with
// what the Content list only counts). The owner changes and nothing else does: Shares stay, the previous owner stays on as
// Editor unless asked otherwise, each item gets a Version and an Audit Log line. It takes the step the removal of a member
// takes for what they own (`removeMember` in handover.ts: the owner column, a Version "Handed over from … to …", automatic
// Snapshots cleared so the new owner chooses again), applied to chosen things without removing anyone.
// Visibility is the product: ticked items must be ones the actor may see, answered in one sentence whether an id is missing,
// foreign or hidden; the per-person hand-over reads nothing about the items and answers only counts. No answer, Version
// or Audit Log line carries the name of an item, so a private item is never named.
import { db } from "./db";
import { Forbidden, type Actor } from "./actor";
import { ServerFault } from "./server-fault";
import { refuseInDemo } from "./demo";
import { audit } from "./audit-log";
import { recordVersion } from "./versions";
import { deliverNotice } from "./deliveries";
import { visibleDashboards, visibleDecks } from "./access";

/** The most ticked items one call takes. */
export const CONTENT_HANDOVER_MAX = 50;
/** What can be handed over. */
export const HANDOVER_KINDS = ["dashboard", "deck"] as const;
/** One kind of Content that can be handed over. */
export type HandOverKind = (typeof HANDOVER_KINDS)[number];
/** The most items the per-person hand-over moves in one call, in rounds of `CONTENT_HANDOVER_MAX`. */
const PERSON_MAX = 2000;

/** How one ticked item went: done, or why not in plain words. Never its name. */
export type ContentHandoverResult = { kind: HandOverKind; id: number; ok: boolean; message: string };
/** The answer. A ticked call gives one result per item; "everything of a person" gives counts only, naming nothing. */
export type ContentHandoverAnswer = { mode: "ids" | "person"; done: number; failed: number; results: ContentHandoverResult[] };

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const NOT_YOURS = "Not found, or you may not change it.";
const TABLE = { dashboard: "dashboards", deck: "decks" } as const;

/** Which of these people are Owners of the Workspace: one lookup for all of them. */
/** Which of these people are Owners of the Workspace; a failed lookup throws, it never reads as "none". */
export async function ownersAmong(ws: string, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const { data, error } = await db().from("memberships").select("user_id").eq("workspace_id", ws).eq("role", "owner").in("user_id", ids);
  // A failed lookup refuses the hand-over; it must never read as "none of them is an Owner".
  if (error) throw new ServerFault("Ziffr could not check who may hand this over. Try again.");
  return new Set((data ?? []).map((r) => r.user_id as string));
}

/** Moves one item of `from` to `to`; true when it moved. The owner column is written only while it still holds `from`, so
 * an item that changed hands in between is left alone. */
async function moveOne(actor: Actor, kind: HandOverKind, id: number, from: string, to: string, fromName: string, toName: string, keepEditor: boolean): Promise<boolean> {
  const ws = actor.workspaceId;
  const { data: moved, error } = await db().from(TABLE[kind]).update({ owner_id: to }).eq("id", id).eq("workspace_id", ws).eq("owner_id", from).select("id");
  if (error || !moved?.length) return false;
  if (kind === "dashboard") {
    // Its widgets follow, as at a removal; its automatic Snapshots are taken in the owner's name, so the new owner chooses again.
    await db().from("widgets").update({ owner_id: to }).eq("workspace_id", ws).eq("dashboard_id", id).eq("owner_id", from);
    await db().from("dashboards").update({ snapshot_every: null }).eq("id", id).eq("workspace_id", ws);
  }
  // Shares stay. The new owner needs none of their own; the previous owner keeps theirs as Editor, or loses their own.
  await db().from("shares").delete().eq("workspace_id", ws).eq("object_type", kind).eq("object_id", id).eq("user_id", to);
  await db().from("shares").delete().eq("workspace_id", ws).eq("object_type", kind).eq("object_id", id).eq("user_id", from);
  if (keepEditor) await db().from("shares").insert({ workspace_id: ws, object_type: kind, object_id: id, user_id: from, role: "editor" });
  await recordVersion(kind, id, actor.personId, { message: `Handed over from ${fromName} to ${toName}`, always: true, handover: { from, to } });
  await audit(actor, { kind: "content.handed_over", object: { type: kind, id }, details: { from_id: from, from_name: fromName, to_id: to, to_name: toName, keep_editor: keepEditor } });
  return true;
}

/** Hands over the ticked Dashboards and Decks (`items`, at most 50) or everything one person owns (`fromPersonId`) to a
 * current member who can own things. Only an Owner or Admin, as a person, and never in the demo. */
export async function handOverContent(
  actor: Actor,
  input: { items?: unknown; fromPersonId?: unknown; toPersonId: unknown; keepEditor?: unknown },
): Promise<ContentHandoverAnswer> {
  refuseInDemo(actor);
  if (actor.key || !actor.personId || !actor.workspaceId) throw new Forbidden();
  if (actor.role !== "owner" && actor.role !== "admin") throw new Forbidden();
  if (!input || typeof input !== "object") throw new Forbidden();
  const ws = actor.workspaceId;
  const to = input.toPersonId;
  if (typeof to !== "string" || !ID.test(to)) throw new Error("Choose who takes it over.");
  const keepEditor = input.keepEditor === undefined ? true : input.keepEditor === true;
  if ((input.items === undefined) === (input.fromPersonId === undefined)) throw new Error("Choose items or a person, not both.");

  // The target must be a current member of this Workspace who can own things.
  const { data: target } = await db().from("memberships").select("role, profiles(name)").eq("workspace_id", ws).eq("user_id", to).maybeSingle();
  if (!target || target.role === "guest") throw new Error("Pick another member, not a Guest, to take it over.");
  const toName = (target.profiles as unknown as { name: string } | null)?.name ?? "a member";
  const nameOf = async (id: string) => {
    const { data } = await db().from("memberships").select("profiles(name)").eq("workspace_id", ws).eq("user_id", id).maybeSingle();
    return (data?.profiles as unknown as { name: string } | null)?.name ?? "a former member";
  };

  let answer: ContentHandoverAnswer;
  if (input.items !== undefined) {
    const items = input.items;
    if (!Array.isArray(items) || items.length === 0 || items.length > CONTENT_HANDOVER_MAX) throw new Error(`Choose between 1 and ${CONTENT_HANDOVER_MAX} items.`);
    const wanted: { kind: HandOverKind; id: number }[] = [];
    for (const x of items as { kind?: unknown; id?: unknown }[]) {
      if (!x || typeof x !== "object" || !(HANDOVER_KINDS as readonly unknown[]).includes(x.kind) || !Number.isInteger(x.id) || (x.id as number) < 1 || (x.id as number) >= 2 ** 31) throw new Error(`Choose between 1 and ${CONTENT_HANDOVER_MAX} items.`);
      if (!wanted.some((w) => w.kind === x.kind && w.id === x.id)) wanted.push({ kind: x.kind as HandOverKind, id: x.id as number });
    }
    // Only what the actor may see: a hidden item answers as a missing one does. Owners and Admins gain no sight by this.
    const [dash, decks] = await Promise.all([visibleDashboards(ws, actor.personId, undefined, true), visibleDecks(ws, actor.personId, undefined, true)]);
    const owner = new Map<string, string>();
    for (const d of dash) owner.set(`dashboard:${d.id}`, d.owner_id as string);
    for (const d of decks) owner.set(`deck:${d.id}`, d.owner_id as string);
    // As `removeMember` (handover.ts: "Only Owners remove an Owner"): an Admin may not take an Owner's things, private ones
    // least of all. One lookup for every owner involved; an Admin is told the plain "not yours".
    const ownerIds = actor.role === "owner" ? new Set<string>() : await ownersAmong(ws, [...new Set(owner.values())]);
    const names = new Map<string, string>();
    const results: ContentHandoverResult[] = [];
    for (const w of wanted) {
      const from = owner.get(`${w.kind}:${w.id}`);
      if (!from) { results.push({ ...w, ok: false, message: NOT_YOURS }); continue; }
      if (from !== actor.personId && ownerIds.has(from)) { results.push({ ...w, ok: false, message: NOT_YOURS }); continue; }
      if (from === to) { results.push({ ...w, ok: false, message: "It already belongs to them." }); continue; }
      if (!names.has(from)) names.set(from, await nameOf(from));
      try {
        const ok = await moveOne(actor, w.kind, w.id, from, to, names.get(from)!, toName, keepEditor);
        results.push({ ...w, ok, message: ok ? "Handed over." : "It changed hands meanwhile; look again." });
      } catch {
        results.push({ ...w, ok: false, message: "Could not be handed over. Try again." });
      }
    }
    const done = results.filter((r) => r.ok).length;
    answer = { mode: "ids", done, failed: results.length - done, results };
  } else {
    const from = input.fromPersonId;
    if (typeof from !== "string" || !ID.test(from)) throw new Error("Choose whose things to hand over.");
    if (from === to) throw new Error("They already own these.");
    // Same rule as `removeMember`: only an Owner hands over an Owner's things.
    if (actor.role !== "owner" && from !== actor.personId && (await ownersAmong(ws, [from])).has(from)) throw new Forbidden(NOT_YOURS);
    // Everything they own, private included, by count only: names and content are never read.
    const fromName = await nameOf(from);
    const todo: { kind: HandOverKind; id: number }[] = [];
    for (const kind of HANDOVER_KINDS) {
      const { data, error } = await db().from(TABLE[kind]).select("id").eq("workspace_id", ws).eq("owner_id", from).order("id").limit(PERSON_MAX);
      if (error) throw new Error("Their things could not be read. Try again.");
      for (const r of data ?? []) todo.push({ kind, id: r.id as number });
    }
    let done = 0;
    // Pages of 50: one failing item never stops the rest.
    for (let i = 0; i < todo.length && i < PERSON_MAX; i += CONTENT_HANDOVER_MAX) {
      for (const w of todo.slice(i, i + CONTENT_HANDOVER_MAX)) {
        try { if (await moveOne(actor, w.kind, w.id, from, to, fromName, toName, keepEditor)) done++; } catch { /* counted as not done */ }
      }
    }
    answer = { mode: "person", done, failed: todo.length - done, results: [] };
  }

  // One notice for the lot, naming no item: the new owner finds them in Content.
  if (answer.done > 0) {
    const by = await nameOf(actor.personId);
    const n = answer.done;
    await deliverNotice(ws, { recipientId: to, senderId: actor.personId, subject: `You now own ${n} ${n === 1 ? "item" : "items"}`, text: `${by} handed ${n} ${n === 1 ? "Dashboard or Deck" : "Dashboards and Decks"} over to you. You decide who sees ${n === 1 ? "it" : "them"}. Find ${n === 1 ? "it" : "them"} under Content.`, link: "/content", quiet: true }).catch(() => {});
  }
  return answer;
}
