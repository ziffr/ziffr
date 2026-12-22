// The Inbox of a Practice Workspace (spec 0129; GLOSSARY: Inbox, Practice Workspace): the one place every message a
// Practice Workspace would send comes to, as email or as chat, where its person reads it and answers from. Nothing leaves
// Ziffr: an answer is read by the same code that reads a real reply, with no mail, no chat app and no address in between.
// SECURITY (AGENTS.md rules 2 to 4): every operation takes the acting person and refuses unless the Workspace was made for
// them (never an Access Key, never a Guest, never the demo or a Showcase). A row is read only by its person and Workspace,
// words are sealed with the Workspace Key, and what a person types is limited in size and never builds a filter. The email
// copies are made from the person's own Deliveries only. Table `practice_inbox`, service role only.
import { randomUUID } from "node:crypto";
import { Forbidden, type Actor } from "./actor";
import { audit } from "./audit-log";
import { openRows, sealRow } from "./sealed-columns";
import { captureReplies, CAPTURE_FAILED, CAPTURE_LIMITED, type CaptureReply } from "./capture-chat";
import { captureValue } from "./capture";
import { takeCaptureTurn } from "./capture-limit";
import { answerUnasked } from "./chat-route";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { addressIn } from "./mail";
import { isShowcaseWorkspace, practiceFor, PracticeRefused } from "./practice";
import { MAX_REPLIES_PER_DELIVERY } from "./inbound-email";
import { repliesAllowed } from "./prompt-reply";
import { REPLY_DAYS, routeReply, type RepliedDelivery } from "./reply-routing";
import { openRows } from "./sealed-columns";
import { submissionEffects, type SubmissionEffects } from "./submissions";
import { trialEnded } from "./trials";
import { workspaceCipher } from "./workspace-keys";
import { quickAddOf } from "./workspace-settings";

const TABLE = "practice_inbox";
/** The most one message of the person may hold. */
export const INBOX_TEXT_MAX = 2000;
/** How many items a page of the Inbox shows. */
export const INBOX_PAGE = 100;
const CHAT = "chat";
const NOT_YOURS = "This is only for your own Practice Workspace.";

/** One item of the Inbox: `direction` "in" arrived for the person, "out" is what they wrote. */
export type InboxItem = { id: string; channel: "email" | "chat"; direction: "in" | "out"; threadKey: string; deliveryId: number | null; subject: string; body: string; at: string; read: boolean; canReply: boolean };
/** What the Inbox page shows: the items of one channel, and how many unread items each channel holds. */
export type InboxView = { items: InboxItem[]; unread: { email: number; chat: number } };

type Sealed = { subject: string; body: string };
// Written and read through sealRow / openRows, so the registry of sealed columns (and its tests and the re-encryption job) covers the table.
const seal = async (ws: string, id: string, value: Sealed): Promise<string> => String((await sealRow(TABLE, ws, { id, content: JSON.stringify(value) })).content);
async function open(ws: string, id: string, sealed: string): Promise<Sealed | null> {
  const text = (await openRows(TABLE, ws, [{ id, content: sealed }]))[0]?.content;
  if (typeof text !== "string") return null;
  try { const v = JSON.parse(text) as Sealed; return typeof v.body === "string" ? { subject: String(v.subject ?? ""), body: v.body } : null; } catch { return null; }
}

/** Refuses anyone but the person a Practice Workspace was made for, and a Showcase, the demo, a key and a Guest. */
async function assertOwn(actor: Actor): Promise<void> {
  refuseInDemo(actor);
  if (actor.key || actor.viaKey || actor.role === "guest" || (await isShowcaseWorkspace(actor.workspaceId)) || (await practiceFor(actor.workspaceId)) !== actor.personId) throw new PracticeRefused(NOT_YOURS);
}

/** Whether the actor has an Inbox here: false instead of a refusal, for places that show a link only where there is one. */
export async function hasInbox(actor: Actor): Promise<boolean> {
  try { await assertOwn(actor); return true; } catch (e) { if (e instanceof Forbidden) return false; throw e; }
}

async function put(actor: Actor, row: { channel: "email" | "chat"; direction: "in" | "out"; threadKey: string; deliveryId?: number; subject: string; body: string; at?: string; read?: boolean }): Promise<void> {
  const id = randomUUID();
  const { error } = await db().from(TABLE).insert({
    id, workspace_id: actor.workspaceId, person_id: actor.personId, channel: row.channel, direction: row.direction, thread_key: row.threadKey,
    delivery_id: row.deliveryId ?? null, content: await seal(actor.workspaceId, id, { subject: row.subject.slice(0, 300), body: row.body.slice(0, INBOX_TEXT_MAX * 4) }),
    ...(row.at ? { created_at: row.at } : {}), read_at: row.read || row.direction === "out" ? new Date().toISOString() : null,
  });
  // A message that was copied already (its Delivery is unique) is not an error.
  if (error && error.code !== "23505") throw new Error("The Inbox could not be written.");
}

/** Copies the person's own newest Deliveries into the Inbox that are not in it yet. A Practice Workspace sends none of them, so
 * this is where they are read; every kind and every connector counts, as chat or as email by where it would have gone. */
async function copyDeliveries(actor: Actor): Promise<void> {
  const ws = actor.workspaceId;
  const { data: found } = await db().from("deliveries").select("id, subject, body, connector, created_at, kind").eq("workspace_id", ws).eq("recipient_id", actor.personId).order("id", { ascending: false }).limit(INBOX_PAGE);
  if (!found?.length) return;
  const { data: had } = await db().from(TABLE).select("delivery_id").eq("workspace_id", ws).eq("person_id", actor.personId).in("delivery_id", found.map((d) => d.id as number));
  const done = new Set((had ?? []).map((r) => r.delivery_id as number));
  const fresh = found.filter((d) => !done.has(d.id as number));
  if (!fresh.length) return;
  for (const d of await openRows("deliveries", ws, fresh)) {
    if (d.body === null) continue;
    const chat = d.connector !== "email";
    await put(actor, { channel: chat ? "chat" : "email", direction: "in", threadKey: chat ? CHAT : String(d.id), deliveryId: d.id as number, subject: String(d.subject ?? ""), body: String(d.body), at: d.created_at as string });
  }
}

/** The Inbox of the person: the items of one channel, oldest first (a chat reads downwards, an email list is shown newest
 * first by the page), and what is unread in each. Copies what arrived since the last look first. */
export async function listInbox(actor: Actor, channel: "email" | "chat"): Promise<InboxView> {
  await assertOwn(actor);
  await copyDeliveries(actor);
  const base = () => db().from(TABLE).select("id, channel, direction, thread_key, delivery_id, content, created_at, read_at").eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId);
  const [{ data: rows }, { data: unread }] = await Promise.all([
    base().eq("channel", channel === "chat" ? "chat" : "email").order("created_at", { ascending: false }).limit(INBOX_PAGE),
    db().from(TABLE).select("channel").eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).is("read_at", null).limit(500),
  ]);
  const items: InboxItem[] = [];
  for (const r of [...(rows ?? [])].reverse()) {
    const words = await open(actor.workspaceId, r.id as string, r.content as string);
    if (!words) continue;
    items.push({ id: r.id as string, channel: r.channel as "email" | "chat", direction: r.direction as "in" | "out", threadKey: r.thread_key as string, deliveryId: (r.delivery_id as number | null) ?? null, subject: words.subject, body: words.body, at: r.created_at as string, read: r.read_at !== null, canReply: r.channel === "email" && r.delivery_id !== null });
  }
  const count = (c: string) => (unread ?? []).filter((u) => u.channel === c).length;
  return { items, unread: { email: count("email"), chat: count("chat") } };
}

/** Marks one thread of the person's own Inbox read (an email thread by its key, or the chat). */
export async function markInboxRead(actor: Actor, threadKey: unknown): Promise<void> {
  await assertOwn(actor);
  if (typeof threadKey !== "string" || !/^[0-9a-z]{1,64}$/.test(threadKey)) return;
  await db().from(TABLE).update({ read_at: new Date().toISOString() }).eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).eq("thread_key", threadKey).is("read_at", null);
}

const words = (replies: CaptureReply[]): string => replies.map((r) => (r.link ? `${r.text}\n${r.link.url}` : r.text)).join("\n\n");
const cleanText = (text: unknown): string => {
  const t = typeof text === "string" ? text.replace(/\u0000/g, "").trim() : "";
  if (!t) throw new PracticeRefused("Write something first.");
  if (t.length > INBOX_TEXT_MAX) throw new PracticeRefused(`That is too long: at most ${INBOX_TEXT_MAX} characters.`);
  return t;
};

/** What became of an answer in the Inbox, in the words of the reply reading. */
export type InboxReplied = { outcome: string };

/** Answers one email of the Inbox from within it, as a reply to the message would be read (a value, a note, an Approval): by
 * the same code, with the person proven by being signed in. Nothing is sent: what Ziffr says back comes into the thread. */
export async function replyInInbox(actor: Actor, deliveryId: unknown, text: unknown, effects: SubmissionEffects = submissionEffects): Promise<InboxReplied> {
  await assertOwn(actor);
  const reply = cleanText(text);
  const id = Number(deliveryId);
  if (!Number.isSafeInteger(id) || id <= 0) throw new PracticeRefused("That message is not in your Inbox.");
  const { data: d } = await db().from("deliveries").select("id, workspace_id, recipient_id, kind, action_id, prompt_id, combined, connector, created_at").eq("id", id).eq("workspace_id", actor.workspaceId).eq("recipient_id", actor.personId).maybeSingle();
  if (!d) throw new PracticeRefused("That message is not in your Inbox.");
  if (Date.now() - new Date(d.created_at as string).getTime() > REPLY_DAYS * 86_400_000 || (await trialEnded(actor.workspaceId))) throw new PracticeRefused("This message can no longer be answered.");
  const { count } = await db().from("inbound_emails").select("id", { count: "exact", head: true }).eq("delivery_id", id).not("outcome", "in", "(expired,wrong_sender,unverified,too_many,limited,held)");
  if ((count ?? 0) >= (await repliesAllowed(id, MAX_REPLIES_PER_DELIVERY))) throw new PracticeRefused("That message has had enough answers.");
  // Claimed first, as a real reply is, so one press is taken once.
  const { data: claim, error } = await db().from("inbound_emails").insert({ message_id: `practice-inbox:${randomUUID()}`, delivery_id: id, workspace_id: actor.workspaceId, outcome: "taken" }).select("id").single();
  if (error || !claim) throw new Error("The answer could not be recorded.");
  const thread = String(id);
  await put(actor, { channel: "email", direction: "out", threadKey: thread, subject: "Re:", body: reply });
  const sender = (await addressIn(actor.workspaceId, actor.personId)) ?? "inbox";
  const said: string[] = [];
  const delivery: RepliedDelivery = { id, workspace_id: actor.workspaceId, recipient_id: actor.personId, kind: d.kind as string, action_id: (d.action_id as number | null) ?? null, prompt_id: (d.prompt_id as number | null) ?? null, combined: Boolean(d.combined) };
  const outcome = await routeReply(delivery, reply, {
    source: "mail", sender, provenPersonId: actor.personId,
    answer: async (subject, line) => { said.push(`${subject ? `${subject}\n` : ""}${line}`); },
  }, effects);
  for (const line of said) await put(actor, { channel: "email", direction: "in", threadKey: thread, subject: "Ziffr", body: line });
  await db().from("inbound_emails").update({ outcome }).eq("id", claim.id);
  await audit(actor, { kind: "practice.inbox_reply", details: { channel: "email" } });
  return { outcome };
}

/** Writes to Ziffr in the Inbox's chat, as in a chat app: the rules answer (help, how are we doing, what is waiting, "approve 1"), and a
 * plain number is recorded as Quick add records it. Nothing leaves; the answers come into the chat. */
export async function sendInboxChat(actor: Actor, text: unknown, effects: SubmissionEffects = submissionEffects): Promise<void> {
  await assertOwn(actor);
  const message = cleanText(text);
  await put(actor, { channel: "chat", direction: "out", threadKey: CHAT, subject: "", body: message });
  const say = async (replies: CaptureReply[]) => { if (replies.length) await put(actor, { channel: "chat", direction: "in", threadKey: CHAT, subject: "", body: words(replies) }); };
  const plainly = (line: string) => say([{ text: line, buttons: [] }]);
  if (!(await takeCaptureTurn(actor, "telegram"))) return plainly(CAPTURE_LIMITED);
  try {
    // The rules decide first, as in a chat app: a question is never recorded as a value.
    const routed = await answerUnasked(actor, "telegram", message, say);
    if (routed) return say(routed);
    if (!(await quickAddOf(actor.workspaceId))) return plainly("I can answer questions here. To record a number, use its page or answer a request.");
    const { parts } = await captureValue(actor, { message, source: "telegram", sender: "Inbox" }, effects);
    await say(await captureReplies(actor, message, parts));
  } catch (e) {
    console.error("Inbox chat:", e);
    await plainly(CAPTURE_FAILED);
  }
}
