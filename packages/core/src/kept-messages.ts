// Kept Messages (spec 0077, "Capture"; GLOSSARY: Kept Message, Quick add): a message that recorded nothing, because no
// Metric the sender submits to fitted it or a choice is still to be made, waits for its sender for 7 days, so that
// nothing they sent is lost. The capture operation (capture.ts) keeps them; the sender sees and discards their own, and
// finishes one through kept-message-finish.ts.
// Visibility: every read and write is by Workspace and the acting person, so nobody else's message is ever returned or
// changed, whatever their Workspace Role; an Access Key is refused. The words are the sender's own, sealed with the
// Workspace Key; their length and their number are bounded.
import { randomUUID } from "node:crypto";
import { Forbidden, type Actor } from "./actor";
import { CAPTURE_CHARS } from "./capture-reading";
import type { CapturedPart, CaptureWay } from "./capture";
import { db } from "./db";
import { openRows, sealRow } from "./sealed-columns";

/** How many days a Kept Message waits. */
export const KEPT_DAYS = 7;
/** The most Kept Messages of one person in one Workspace; the oldest goes first. */
export const KEPT_MESSAGES = 50;
/** How long a claim by someone finishing a message holds, should the request die before it lets go. */
const CLAIM_MINUTES = 5;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One Kept Message, for its sender. `until` is when it is removed; `done` holds the places (as a pick's `part`) of
 * the values of it that were sent since. */
export type KeptMessage = { id: string; message: string; way: CaptureWay; keptAt: string; until: string; done: number[] };

/** A Kept Message belongs to a signed-in or proven person, never to a key. */
function own(actor: Actor): string {
  if (actor.key || !actor.personId) throw new Forbidden();
  return actor.personId;
}

/** Messages kept before this moment have run out. */
const cutoff = () => new Date(Date.now() - KEPT_DAYS * 86_400_000).toISOString();
const unread = () => new Error("Your kept messages could not be read.");
const unsaved = () => new Error("The message could not be kept.");

type Row = { id: string; way: string; words: string; done_parts: number[]; claimed_at: string | null; kept_at: string };

/** The acting person's unexpired rows in this Workspace, the latest first, words opened. */
async function rowsOf(actor: Actor, id?: string): Promise<Row[]> {
  const person = own(actor);
  const query = db().from("kept_messages").select("id, way, words, done_parts, claimed_at, kept_at").eq("workspace_id", actor.workspaceId).eq("person_id", person).gt("kept_at", cutoff());
  const { data, error } = await (id === undefined ? query : query.eq("id", id)).order("kept_at", { ascending: false }).order("id").limit(KEPT_MESSAGES);
  if (error) throw unread();
  if (!data?.length) return [];
  // Words that do not open are left out: they can be shown to no one, and never as ciphertext.
  return ((await openRows("kept_messages", actor.workspaceId, data as Record<string, unknown>[])) as unknown as Row[]).filter((r) => typeof r.words === "string" && r.words !== "");
}

const asKept = (r: Row): KeptMessage => ({
  id: r.id, message: r.words, way: r.way as CaptureWay, keptAt: r.kept_at,
  until: new Date(Date.parse(r.kept_at) + KEPT_DAYS * 86_400_000).toISOString(), done: r.done_parts.map(Number),
});

/** The acting person's Kept Messages in this Workspace, the latest first. */
export async function listKeptMessages(actor: Actor): Promise<KeptMessage[]> {
  return (await rowsOf(actor)).map(asKept);
}

/** Removes one of the acting person's Kept Messages. An id that is not theirs here changes nothing and says nothing. */
export async function discardKeptMessage(actor: Actor, id: string): Promise<void> {
  const person = own(actor);
  if (typeof id !== "string" || !UUID.test(id)) return;
  const { error } = await db().from("kept_messages").delete().eq("id", id).eq("workspace_id", actor.workspaceId).eq("person_id", person);
  if (error) throw new Error("The message could not be removed. Try again in a moment.");
}

/** Takes one of the acting person's Kept Messages for finishing it, so that no second request does the same at once.
 * Null where they have no such message (any longer); `busy` while another request holds it. */
export async function claimKeptMessage(actor: Actor, id: string): Promise<KeptMessage | "busy" | null> {
  const person = own(actor);
  if (typeof id !== "string" || !UUID.test(id)) return null;
  const [row] = await rowsOf(actor, id);
  if (!row) return null;
  if (row.claimed_at && Date.now() - Date.parse(row.claimed_at) < CLAIM_MINUTES * 60_000) return "busy";
  const update = db().from("kept_messages").update({ claimed_at: new Date().toISOString() }).eq("id", row.id).eq("workspace_id", actor.workspaceId).eq("person_id", person);
  // Only if the claim is still what was just read: of two requests, one wins.
  const { data, error } = await (row.claimed_at ? update.eq("claimed_at", row.claimed_at) : update.is("claimed_at", null)).select("done_parts");
  if (error) throw unread();
  // What was sent since the row was read counts too.
  return data?.length ? asKept({ ...row, done_parts: data[0].done_parts as number[] }) : "busy";
}

/** Lets a claimed Kept Message go again. One that is gone by now changes nothing. */
export async function releaseKeptMessage(actor: Actor, id: string): Promise<void> {
  const person = own(actor);
  if (typeof id !== "string" || !UUID.test(id)) return;
  const { error } = await db().from("kept_messages").update({ claimed_at: null }).eq("id", id).eq("workspace_id", actor.workspaceId).eq("person_id", person);
  if (error) throw unsaved();
}

/** The id of the acting person's Kept Message with exactly these words, or null. */
export async function keptIdOf(actor: Actor, message: string): Promise<string | null> {
  return (await rowsOf(actor)).find((r) => r.words === message)?.id ?? null;
}

/** Runs `send` while the acting person's Kept Message is claimed, handing it the words kept: so that two requests at
 * once record a value once. Refuses a whole-message resend once a part of it was sent, and a pick for a sent part.
 * Throws where they have no such message. */
export async function holdingKeptMessage<T>(actor: Actor, id: string, pick: { part?: number } | null | undefined, send: (message: string) => Promise<T>): Promise<T> {
  const kept = await claimKeptMessage(actor, id);
  if (kept === null) throw new Error("That message is no longer kept.");
  if (kept === "busy") throw new Error("That message is being sent. Try again in a moment.");
  try {
    if (kept.done.length) {
      if (pick === undefined || pick === null) throw new Error("Part of this message was sent. Choose which value is still to be sent.");
      if (kept.done.includes(pick.part ?? 0)) throw new Error("That value was sent already.");
    }
    return await send(kept.message);
  } finally {
    // Never turns an answer into a failure: a claim that stays runs out by itself.
    await releaseKeptMessage(actor, id).catch(() => {});
  }
}

/** Whether this outcome leaves the sender's words waiting: nothing fitted them, they cannot be placed, or there is a
 * choice to make. What must be written again, was refused or may be in already is not kept. */
const waits = (p: CapturedPart) =>
  p.kind === "no_match" || p.kind === "which_metric" || (p.kind === "which_period" && p.choices.length > 0) || (p.kind === "unclear" && p.why === "unread_words");

/** Brings the acting person's Kept Messages up to what a capture just did with `message`; only capture.ts calls this,
 * for a proven sender who is in the Workspace. A message that recorded nothing and still waits is kept (once, however
 * often it is sent). One kept earlier, with the same words, has the values that went in noted as sent, and goes once
 * none is left to send. A choice (`picked`) keeps nothing new. `values` is how many the message holds. */
export async function settleKeptMessage(actor: Actor, sent: { message: string; way: CaptureWay; picked: boolean; values: number }, parts: CapturedPart[]): Promise<void> {
  const person = own(actor);
  const ws = actor.workspaceId;
  const { message, way, picked, values } = sent;
  if (!message || message.length > CAPTURE_CHARS) return;
  const went = parts.filter((p) => p.kind === "recorded" || p.kind === "proposed");
  // One that failed may or may not be in: it is not offered for sending again.
  const spent = parts.filter((p) => p.kind === "recorded" || p.kind === "proposed" || p.kind === "failed").map((p) => p.part);
  const keep = !picked && !spent.length && parts.some(waits);
  if (!keep && !spent.length) return;
  const same = (await rowsOf(actor)).filter((r) => r.words === message).map((r) => r.id);
  const remove = async (ids: string[]) => {
    if (!ids.length) return;
    const { error } = await db().from("kept_messages").delete().eq("workspace_id", ws).eq("person_id", person).in("id", ids);
    if (error) throw unsaved();
  };
  if (!keep) {
    // Sent again as a whole, with nothing left that a choice could finish: it waits no longer.
    if (!picked && went.length && !parts.some(waits)) return remove(same);
    for (const id of same) {
      const { data, error } = await db().rpc("note_kept_parts", { p_id: id, p_parts: spent });
      if (error) throw unsaved();
      if (Array.isArray(data) && data.length >= values) await remove([id]);
    }
    return;
  }
  // Sending or finishing it again never makes it wait longer, and brings back nothing that was sent.
  if (same.length) return;
  const row = await sealRow("kept_messages", ws, { id: randomUUID(), workspace_id: ws, person_id: person, way, words: message });
  const added = await db().from("kept_messages").insert(row);
  if (added.error) throw unsaved();
  const over = await db().from("kept_messages").select("id").eq("workspace_id", ws).eq("person_id", person)
    .order("kept_at", { ascending: false }).order("id").range(KEPT_MESSAGES, KEPT_MESSAGES + 99);
  if (over.error) throw unsaved();
  await remove((over.data ?? []).map((r) => r.id as string));
}

/** Deletes every Kept Message that has run out, whoever's it is: the scheduled job's, which answers nothing of them. */
export async function purgeExpiredKeptMessages(): Promise<void> {
  const { error } = await db().from("kept_messages").delete().lt("kept_at", cutoff());
  if (error) throw new Error("Old kept messages could not be removed.");
}
