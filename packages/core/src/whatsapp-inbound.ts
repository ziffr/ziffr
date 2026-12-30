// What Meta's webhook says to Ziffr (spec 0075, ticket 3; GLOSSARY: Connection, Workspace). Meta calls one address per
// connection, `/api/whatsapp/updates/<key>`: a GET with a verify token when the address is set, and signed POSTs after.
// Security: the key in the address finds the connection by equality; the body is trusted only when its
// X-Hub-Signature-256 is the HMAC-SHA256 of the raw bytes with that connection's app secret, compared in constant time,
// and only for messages to this connection's account and number. Every message is claimed by its Meta id first, so a
// retry changes nothing. What is read from the body is shape-checked and cut to size; nothing from it is a query filter.
// Nothing is sent back in this step: the answers (the confirmation of a link, the digits of a Contact) are owed to ticket 5.
import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { linkWhatsAppByCode, noteWhatsAppInbound, stopWhatsAppFor, whatsAppLinkOf, whatsAppMarkOf } from "./whatsapp-people";
import { forgetWhatsApp, handleWhatsAppMessage, quotedDelivery } from "./whatsapp-reply";
import { sendWhatsAppAnswer, sendWhatsAppText, whatsAppSends } from "./whatsapp-send";
import { routeWords } from "./chat-router";
import { settingsInEffect } from "./settings-in-effect";
import { trialEnded } from "./trials";
import { openCredentials, whatsAppPreviewOn, type WhatsAppCredentials } from "./whatsapp-connection";
import { organisationOfWorkspace, workspacesUsingWhatsApp } from "./whatsapp-organisation";
import { chatWorkspacesOf, currentChatWorkspace, switchChatWorkspace, whatsappKeyOf } from "./chat-current-workspace";
import { chooseWorkspaceHint, chosenChatWorkspace } from "./chat-workspace-command";
import { mayAnswer } from "./practice";

/** The most a webhook body may hold. */
export const WHATSAPP_BODY_BYTES = 3 * 1024 * 1024;
const KEY = /^[A-Za-z0-9_-]{43}$/;
const MAX_MESSAGES = 200;
/** Older than this a message is ignored: well inside the 31 days its id is remembered, so a replay of an old one cannot be taken as new. */
export const WHATSAPP_MAX_AGE_MS = 30 * 24 * 3_600_000;

function same(a: string, b: string): boolean {
  const x = createHmac("sha256", "cmp").update(a).digest();
  const y = createHmac("sha256", "cmp").update(b).digest();
  return timingSafeEqual(x, y);
}

/** The connection a webhook address names, with its secrets opened; null for an unknown key or while the preview is off. */
async function connectionOf(key: string): Promise<WhatsAppCredentials | null> {
  if (!whatsAppPreviewOn() || !KEY.test(key)) return null;
  const { data } = await db().from("whatsapp_connections").select("workspace_id").eq("webhook_key", key).maybeSingle();
  // The row's own Workspace opens it, whether or not that Workspace uses WhatsApp itself (a hosted Organisation's row may sit in one that does not).
  return data ? openCredentials(data.workspace_id as string, data.workspace_id as string).catch(() => null) : null;
}

/** Meta's verification GET: the challenge to echo only when the verify token is this connection's, else null (403). */
export async function whatsAppChallenge(key: string, query: { mode: unknown; token: unknown; challenge: unknown }): Promise<string | null | "unknown"> {
  const c = await connectionOf(key);
  if (!c) return "unknown";
  if (query.mode !== "subscribe" || typeof query.token !== "string" || typeof query.challenge !== "string" || query.challenge.length > 200) return null;
  return same(query.token, c.verifyToken) ? query.challenge : null;
}

/** What one POST led to, for the route to answer in a bare status. */
export type WhatsAppReceipt = 200 | 401 | 404;

type Msg = { id: string; waId: string; phone: string | null; type: string; text: string | null; pressed: string | null; quoted: string | null; at: Date };

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** The messages of a signed body for this connection, shaped and cut to size; those for another account or number are
 * left out. */
function messagesOf(body: unknown, c: WhatsAppCredentials): Msg[] {
  const out: Msg[] = [];
  if (obj(body).object !== "whatsapp_business_account") return out;
  for (const entry of list(obj(body).entry).slice(0, 20)) {
    if (obj(entry).id !== c.wabaId) continue;
    for (const change of list(obj(entry).changes).slice(0, 20)) {
      const value = obj(obj(change).value);
      if (obj(change).field !== "messages" || obj(value.metadata).phone_number_id !== c.phoneNumberId) continue;
      for (const m of list(value.messages).slice(0, 100)) {
        const msg = obj(m);
        const from = String(msg.from ?? "");
        if (typeof msg.id !== "string" || msg.id.length < 1 || msg.id.length > 300 || !/^\d{5,20}$/.test(from)) continue;
        // The sender is always this message's own `from`. The contacts list of a change can name several people, so it is never used to pick who sent a message.
        const waId = from;
        const seconds = Number(msg.timestamp);
        const body = obj(msg.text).body;
        const type = typeof msg.type === "string" ? msg.type.slice(0, 30) : "";
        // A button's words (a template's quick reply, or an interactive reply), kept apart from what a person typed.
        const button = type === "button" ? obj(msg.button) : type === "interactive" ? obj(obj(msg.interactive).button_reply) : {};
        const words = button.text ?? button.title ?? button.payload;
        const quote = obj(msg.context).id;
        out.push({
          id: msg.id, waId, phone: from, type, text: type === "text" && typeof body === "string" ? body.slice(0, 4096) : null,
          pressed: typeof words === "string" ? words.slice(0, 200) : null, quoted: typeof quote === "string" && quote.length >= 1 && quote.length <= 300 ? quote : null, at: Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : new Date() });
        if (out.length >= MAX_MESSAGES) return out;
      }
    }
  }
  return out;
}

/** Takes one POST. 404 for an unknown key, 401 for a missing or wrong signature, 200 for everything signed, also for
 * what is ignored. A message that could not be handled is un-claimed and throws, so Meta tries it again. */
export async function receiveWhatsApp(key: string, raw: Buffer, signature: string | null): Promise<WhatsAppReceipt> {
  const c = await connectionOf(key);
  // An ended trial takes nothing in, and its connection is gone: the same answer as an unknown key.
  if (!c) return 404;
  // The Workspaces this connection reaches: its own, or (a hosted Organisation) those that switched WhatsApp on; a Workspace
  // whose trial ended takes nothing in. None left is the same answer as an unknown key.
  const reach: string[] = [];
  for (const w of await workspacesUsingWhatsApp(c.workspaceId)) if (!(await trialEnded(w))) reach.push(w);
  if (!reach.length) return 404;
  const given = /^sha256=([0-9a-f]{64})$/.exec(signature ?? "")?.[1];
  const wanted = createHmac("sha256", c.appSecret).update(raw).digest("hex");
  if (!given || !same(given, wanted)) return 401;
  let body: unknown;
  try { body = JSON.parse(raw.toString("utf8")); } catch { return 200; }
  for (const m of messagesOf(body, c)) {
    // Too old to be a live message (a replay of a captured one, or Meta's very late retry): ignored, answered 200, never claimed.
    if (Date.now() - m.at.getTime() > WHATSAPP_MAX_AGE_MS) continue;
    // Claimed first: a retry (Meta tries for days) finds the id taken and changes nothing.
    const { error } = await db().from("whatsapp_messages").insert({ workspace_id: c.workspaceId, message_id: m.id });
    if (error) {
      if (error.code === "23505") continue;
      throw new Error("A WhatsApp message could not be recorded.");
    }
    try {
      if (reach.length === 1) await handle(reach[0], m, c.workspaceId);
      else await handleMany(c.workspaceId, reach, m);
    } catch (e) {
      await db().from("whatsapp_messages").delete().eq("workspace_id", c.workspaceId).eq("message_id", m.id);
      throw e;
    }
  }
  return 200;
}

/** One new message: STOP ALL ends the sender's link, a code links them, anything else from a linked account only starts
 * its 24-hour window; from an account that is not linked it is ignored. */
async function handle(workspaceId: string, m: Msg, claimedIn = workspaceId): Promise<void> {
  const text = m.text?.trim() ?? "";
  if (/^stop all$/i.test(text) && (await stopWhatsAppFor(workspaceId, m.waId))) return;
  const linked = await noteWhatsAppInbound(workspaceId, m.waId, m.at);
  // Whoever sends a valid code is linked (an account that is linked already, and so not refused, moves to its new person).
  if (/^[A-Za-z0-9_-]{43}$/.test(text)) {
    await linkWhatsAppByCode(workspaceId, text, { waId: m.waId, phone: m.phone });
    return;
  }
  // Only a linked account is answered, and what it says is read as a reply (whatsapp-reply.ts); strangers are ignored.
  if (!linked) return stranger(workspaceId, m, text);
  const done = await handleWhatsAppMessage(workspaceId, linked.personId, { waId: m.waId, type: m.type, text: m.text, pressed: m.pressed, quoted: m.quoted, id: m.id, at: m.at });
  await db().from("whatsapp_messages").update({ delivery_id: done.deliveryId, outcome: done.outcome }).eq("workspace_id", claimedIn).eq("message_id", m.id);
}

/** An account that is not linked asks Ziffr something (spec 0119): the one plain line, no name of a Workspace, Metric or
 * company, and at most once an hour to one number. Only a question a linked person could ask is answered, never a value or
 * a code; and only inside the 24 hours the account just opened (sendWhatsAppAnswer refuses outside them). */
async function stranger(workspaceId: string, m: Msg, text: string): Promise<void> {
  if (m.type !== "text" || !text || !(await whatsAppSends(workspaceId))) return;
  const routed = routeWords("whatsapp", text, false);
  if (!(routed.step === 4 || (routed.step === 2 && ["help", "greeting", "round_up", "my_week", "waiting", "undo"].includes(routed.command)))) return;
  const mark = await whatsAppMarkOf(workspaceId, m.waId);
  if (!(await mayAnswer(workspaceId, "whatsapp", mark))) return;
  await sendWhatsAppAnswer(workspaceId, { waId: m.waId, mark, lastInboundAt: m.at }, `I do not know you yet. Link your account first: ${String((await settingsInEffect()).ZIFFR_SITE_URL ?? "").replace(/\/+$/, "")}/connectors`, [], 1, true);
}

/** The keyword that shows or changes the Current Workspace: `workspace` lists, `switch 2` or `switch Name` chooses. */
const MENU = /^(?:workspace|switch)(?:\s+(\S.{0,199}))?$/i;

/** One new message on a connection that several Workspaces of an Organisation use (spec 0112, ticket 6). STOP ALL ends the
 * sender's links everywhere; a code links in the Workspace it was made for; `workspace` and `switch` show and change the
 * Current Workspace; a reply to a message goes to the Workspace that sent it; anything else goes to the Current Workspace
 * only, among those where the sender is linked. */
async function handleMany(holder: string, reach: string[], m: Msg): Promise<void> {
  const text = m.text?.trim() ?? "";
  if (/^stop all$/i.test(text)) {
    let any = false;
    for (const w of reach) if (await stopWhatsAppFor(w, m.waId)) any = true;
    if (any) return;
  }
  const linked: { ws: string; personId: string }[] = [];
  for (const w of reach) { const l = await noteWhatsAppInbound(w, m.waId, m.at); if (l) linked.push({ ws: w, personId: l.personId }); }
  if (/^[A-Za-z0-9_-]{43}$/.test(text)) {
    // A code is for one Workspace and works there only: the first that knows it takes it.
    for (const w of reach) {
      const r = await linkWhatsAppByCode(w, text, { waId: m.waId, phone: m.phone });
      if (r.linked || r.why !== "unknown_code") return;
    }
    return;
  }
  if (!linked.length) return;
  // One person speaks from one account: the first link's person; their own Workspaces only.
  const personId = linked[0].personId;
  const mine = linked.filter((l) => l.personId === personId);
  // The choice is kept per Organisation of this connection, so two Organisations never overwrite each other's.
  const org = await organisationOfWorkspace(holder);
  const place = { app: "whatsapp" as const, teamKey: org ? whatsappKeyOf(org.id) : undefined, workspaceIds: mine.map((l) => l.ws) };
  const actor = { personId, workspaceId: mine[0].ws, role: "member" as const };
  const answer = async (ws: string, words: string) => { const link = await whatsAppLinkOf(ws, personId); if (link && (await mayAnswer(ws, "whatsapp", link.mark))) await sendWhatsAppText(ws, link, words.slice(0, 1500)); };
  const menu = MENU.exec(text);
  if (menu) {
    const list = await chatWorkspacesOf(actor, place);
    const current = await currentChatWorkspace(actor, place);
    const at = current?.workspace.id ?? mine[0].ws;
    if (!menu[1]) {
      await answer(at, list.length <= 1 ? `You have one Workspace here${list[0] ? `: ${list[0].name}` : ""}.` : `Your numbers go to ${current?.workspace.name ?? list[0].name} now. Your Workspaces:\n${list.map((w, i) => `${i + 1}. ${w.name}${w.id === current?.workspace.id ? " (now)" : ""}`).join("\n")}\nReply "switch 2" or "switch ${list[1].name.slice(0, 40)}" to change.`);
    } else {
      const r = await switchChatWorkspace(actor, place, menu[1]);
      await answer(r.kind === "switched" ? r.workspace.id : at, r.kind === "switched" ? `Done. Your numbers go to ${r.workspace.name} now.` : r.kind === "ambiguous" ? `More than one Workspace has that name. Use its number: ${r.numbers.join(", ")}.` : 'I could not find that Workspace. Reply "workspace" to see your list.');
    }
    await db().from("whatsapp_messages").update({ outcome: "ignored" }).eq("workspace_id", holder).eq("message_id", m.id);
    return;
  }
  // Before a Workspace is chosen: "forget this" erases in every one the account is linked in.
  const forgot = await forgetWhatsApp(linked, { waId: m.waId, type: m.type, text: m.text, pressed: m.pressed, quoted: m.quoted });
  if (forgot) {
    await db().from("whatsapp_messages").update({ outcome: forgot.outcome }).eq("workspace_id", holder).eq("message_id", m.id);
    return;
  }
  // A reply to a message goes to the Workspace that sent it; anything else to the Current Workspace.
  let target = null as { ws: string; personId: string } | null;
  if (m.quoted) for (const l of mine) if (await quotedDelivery(l.ws, l.personId, m.quoted)) { target = l; break; }
  if (!target && mine.length === 1) target = mine[0];
  if (!target) {
    // Only a Workspace the person chose themselves (and may still use) takes an unasked value; a Contact has no list to
    // choose from. Nothing is guessed: with none chosen it is refused, nothing is recorded, and the person is told how to choose.
    const chosen = await chosenChatWorkspace(actor, place);
    target = mine.find((l) => l.ws === chosen?.id) ?? null;
  }
  if (!target) {
    await answer(mine[0].ws, chooseWorkspaceHint("Or reply to a request of Ziffr.").replace("send /workspace", "send workspace"));
    await db().from("whatsapp_messages").update({ outcome: "hint" }).eq("workspace_id", holder).eq("message_id", m.id);
    return;
  }
  const done = await handleWhatsAppMessage(target.ws, target.personId, { waId: m.waId, type: m.type, text: m.text, pressed: m.pressed, quoted: m.quoted, id: m.id, at: m.at });
  await db().from("whatsapp_messages").update({ delivery_id: done.deliveryId, outcome: done.outcome }).eq("workspace_id", holder).eq("message_id", m.id);
}
