// Who people are on WhatsApp (spec 0075, ticket 3; GLOSSARY: Connector, Contact, Workspace). WhatsApp cannot be written
// to first by a code or looked up by number, so every member or Contact links themselves: Ziffr makes a one-time code,
// the person opens a chat with the Workspace's number holding it (https://wa.me/<number>?text=<code>) and sends it, and
// Meta's webhook, signed with the Workspace's app secret, names their account. A member makes the code signed in, so
// the two ends are proven at once. A Contact has no sign-in: they make it on their personal form page, and sending it
// connects nothing until they confirm from their mailbox (below). A number a Workspace typed in for a Contact never
// sends anything by itself: only the person who sends the code is linked.
// Security: only a hash of a code is kept; Meta's id of the account and the number are sealed with the Workspace Key and
// found by a blind index. Sending the code is the person's opt-in; the time of their last message starts the 24-hour
// window in which free text may be sent. A confirmation message to the chat is OWED after a link, and the four digits of
// a Contact's confirmation are owed to their chat: `confirmation_owed_at` and `digits_told_at` say so, and the sending
// (whatsapp-send.ts) clears them.
import { createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { Forbidden, type Actor } from "./actor";
import { tellConnected } from "./connection-notices";
import { whatsappAccountName } from "./connection-notice-words";
import { db } from "./db";
import { deliverEmailNotice, deliverNotice } from "./deliveries";
import { refuseInDemo } from "./demo";
import { addressIn, headerSafe, mailOn } from "./mail";
import { submissionForm } from "./page-data";
import { heldBack } from "./practice";
import { openRows, sealRow } from "./sealed-columns";
import { trialHoldsBack } from "./trials";
import { normaliseForIndex, workspaceCipher } from "./workspace-keys";
import { whatsAppCredentials, whatsAppPreviewOn } from "./whatsapp-connection";

/** How long a link code works. */
export const WHATSAPP_CODE_MINUTES = 10;
/** How long a Contact's confirmation (the email's link and the digits) works. */
export const WHATSAPP_CONFIRM_MINUTES = 30;
/** Confirmation emails one Contact gets in an hour at most. */
export const WHATSAPP_CONFIRMS_PER_HOUR = 3;
/** Confirmation emails one Contact gets in 24 hours at most. */
export const WHATSAPP_CONFIRMS_PER_DAY = 5;
/** Numbers that may be typed for one confirmation: when the last is wrong too, it ends. */
export const WHATSAPP_CONFIRM_TRIES = 3;

const CODE = /^[A-Za-z0-9_-]{43}$/;
const PURPOSE = "whatsapp_links.wa_id"; // the same purpose the Workspace Key job re-indexes with (workspace-key-job.ts: `${table}.${column}`)
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

/** What a person is in a workspace (a Contact before a member), or null: only they can be linked or reached there. */
async function belongs(workspaceId: string, personId: string): Promise<"contact" | "member" | null> {
  const [{ data: m }, { data: c }] = await Promise.all([
    db().from("memberships").select("user_id").eq("workspace_id", workspaceId).eq("user_id", personId).maybeSingle(),
    db().from("contacts").select("person_id").eq("workspace_id", workspaceId).eq("person_id", personId).maybeSingle(),
  ]);
  return c ? "contact" : m ? "member" : null;
}

/** The Contact whose personal form link this is, while it works, and their workspace; null for anyone else. A form link
 * opens without signing in and travels in emails: a member connects signed in, on the Connectors page. */
async function formContact(formCode: string): Promise<{ workspaceId: string; personId: string } | null> {
  if (!(await submissionForm(formCode))) return null;
  const { data } = await db().from("tokens").select("workspace_id, submitter_id").eq("code", formCode).maybeSingle();
  if (!data) return null;
  const { data: c } = await db().from("contacts").select("person_id").eq("workspace_id", data.workspace_id).eq("person_id", data.submitter_id).maybeSingle();
  return c ? { workspaceId: data.workspace_id as string, personId: data.submitter_id as string } : null;
}

/** The digits of the number the Workspace's WhatsApp connection answers on, or null where WhatsApp is not connected. */
async function numberDigits(workspaceId: string): Promise<string | null> {
  if (!whatsAppPreviewOn() || !(await whatsAppCredentials(workspaceId))) return null;
  const { data } = await db().from("whatsapp_connections").select("display_number").eq("workspace_id", workspaceId).maybeSingle();
  const digits = String(data?.display_number ?? "").replace(/\D/g, "");
  return /^\d{5,20}$/.test(digits) ? digits : null;
}

/** What a WhatsApp account is stored and found by: `current` is written, `all` every index it may have under the key
 * versions still held, and the plain one of a Workspace that does not seal yet. */
async function indexesOf(ws: string, waId: string): Promise<{ current: string; all: string[] }> {
  const cipher = await workspaceCipher(ws);
  const plain = `p1.${sha(`${ws.toLowerCase()}\0${PURPOSE}\0${normaliseForIndex(waId)}`)}`;
  return { current: cipher.blindIndex(PURPOSE, waId) ?? plain, all: [...cipher.blindIndexes(PURPOSE, waId), plain] };
}

/** Makes a person's one-time code and the link that opens WhatsApp with it. 32 random bytes in base64url (43
 * characters); only its hash is kept; a new code ends the last. */
async function codeFor(workspaceId: string, personId: string, kind: "member" | "form"): Promise<{ url: string; minutes: number }> {
  // The demo never reaches anyone on WhatsApp.
  refuseInDemo({ workspaceId });
  const number = await numberDigits(workspaceId);
  if (!number) throw new Error("WhatsApp is not connected in this workspace.");
  const code = randomBytes(32).toString("base64url");
  // An abandoned code or confirmation leaves nothing behind for long (the table holds both).
  const keep = Math.max(WHATSAPP_CODE_MINUTES, WHATSAPP_CONFIRM_MINUTES);
  await db().from("whatsapp_link_codes").delete().lt("created_at", new Date(Date.now() - keep * 60_000).toISOString());
  const { error } = await db().from("whatsapp_link_codes").upsert(
    { code_hash: sha(code), workspace_id: workspaceId, person_id: personId, kind, wa_id: null, phone: null, digits: null, digits_told_at: null, address_mark: null, tries: 0, created_at: new Date().toISOString() },
    { onConflict: "workspace_id,person_id" },
  );
  if (error) throw new Error("The link could not be made.");
  return { url: `https://wa.me/${number}?text=${code}`, minutes: WHATSAPP_CODE_MINUTES };
}

/** "Connect WhatsApp" for a signed-in member, in their workspace. A key or a Guest-less actor without a person gets nothing. */
export async function startWhatsAppLink(actor: Actor): Promise<{ url: string; minutes: number }> {
  if (actor.key || !actor.personId) throw new Forbidden();
  if ((await belongs(actor.workspaceId, actor.personId)) !== "member") throw new Forbidden();
  return codeFor(actor.workspaceId, actor.personId, "member");
}

/** The address a Contact's confirmation goes to, or why a personal form cannot start a connection, in words for the
 * Contact that say who can help. Whatever keeps the email from really leaving counts: no confirmation, no connection. */
export async function whatsAppConfirmationAddress(workspaceId: string, personId: string): Promise<{ address: string } | { help: string }> {
  const cannot = "WhatsApp cannot be connected from this page";
  if (!(await mailOn())) return { help: `${cannot}: Ziffr cannot send the email that confirms it. Whoever runs this Ziffr can set up email.` };
  if (await heldBack(workspaceId, "email", { recipientId: personId })) return { help: `${cannot}: nothing is sent from a Practice Workspace.` };
  if (await trialHoldsBack(workspaceId, personId)) return { help: `${cannot}: this trial workspace sends nothing to Contacts.` };
  const address = await addressIn(workspaceId, personId);
  return address ? { address } : { help: `${cannot}: Ziffr has no email address for you to confirm it with. Ask an Owner or Admin of the workspace, or the person who asks you for these numbers, for help.` };
}

async function isLinked(workspaceId: string, personId: string): Promise<boolean> {
  const { data } = await db().from("whatsapp_links").select("id").eq("workspace_id", workspaceId).eq("person_id", personId).maybeSingle();
  return Boolean(data);
}

/** "Connect WhatsApp" on a Contact's personal form page. It starts only where the Contact can be emailed the
 * confirmation, and connects nothing by itself. It never replaces a WhatsApp the Contact already connected. */
export async function startWhatsAppLinkByForm(formCode: string): Promise<{ url: string; minutes: number }> {
  const owner = await formContact(formCode);
  if (!owner) throw new Forbidden("Connect WhatsApp signed in, on the Connectors page.");
  if (await isLinked(owner.workspaceId, owner.personId)) throw new Error("Your WhatsApp is connected already. To use another one, disconnect first.");
  const to = await whatsAppConfirmationAddress(owner.workspaceId, owner.personId);
  if ("help" in to) throw new Error(to.help);
  return codeFor(owner.workspaceId, owner.personId, "form");
}

/** Whether the actor is linked to WhatsApp in their workspace, and since when. */
export async function myWhatsAppLink(actor: Actor): Promise<{ linkedAt: string } | null> {
  const { data } = await db().from("whatsapp_links").select("linked_at").eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).maybeSingle();
  return data ? { linkedAt: data.linked_at as string } : null;
}

/** Forgets the actor's WhatsApp link in their workspace. */
export async function unlinkWhatsApp(actor: Actor): Promise<void> {
  if (actor.key || !actor.personId) throw new Forbidden();
  await db().from("whatsapp_link_codes").delete().eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId);
  await db().from("whatsapp_links").delete().eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId);
}

/** Whether the Contact whose form this is is linked to WhatsApp in its workspace and, while they are not, why the form
 * cannot start a connection (`help`); null for a link that does not work or is not a Contact's. */
export async function formWhatsAppLink(formCode: string): Promise<{ linked: boolean; whatsAppOn: boolean; help: string | null } | null> {
  const owner = await formContact(formCode);
  if (!owner) return null;
  const [linked, on] = await Promise.all([isLinked(owner.workspaceId, owner.personId), numberDigits(owner.workspaceId)]);
  const to = !linked && on ? await whatsAppConfirmationAddress(owner.workspaceId, owner.personId) : null;
  return { linked, whatsAppOn: Boolean(on), help: to && "help" in to ? to.help : null };
}

/** What became of a message that held a code: linked, waiting for a Contact's confirmation by email, or why not. It says
 * nothing that identifies anyone to the sender (and nothing is sent back in this step). */
export type WhatsAppLinkOutcome = { linked: true } | { linked: false; why: "unknown_code" | "expired" | "gone" | "taken" | "confirm" | "no_email" | "limited" | "connected" };

/** The account that sent a message, as the webhook names it: Meta's id for it and the number where given. */
export type WhatsAppSender = { waId: string; phone: string | null };

/** Writes a link; false when the account is already another person's in the Workspace (one account is one person
 * there: it is not moved, the person who holds it disconnects it themself). A person's earlier link is replaced. */
async function connect(workspaceId: string, personId: string, who: WhatsAppSender): Promise<{ at: Date; index: string } | null> {
  const { current, all } = await indexesOf(workspaceId, who.waId);
  const { data: held } = await db().from("whatsapp_links").select("person_id").eq("workspace_id", workspaceId).in("wa_index", all).neq("person_id", personId).limit(1);
  if (held?.length) return null;
  await db().from("whatsapp_links").delete().eq("workspace_id", workspaceId).eq("person_id", personId);
  const now = new Date().toISOString();
  // The number it is made under, so connecting another number later removes it (whatsapp-connection.ts).
  const { data: conn } = await db().from("whatsapp_connections").select("phone_number_id").eq("workspace_id", workspaceId).maybeSingle();
  const row = await sealRow("whatsapp_links", workspaceId, { id: randomUUID(), workspace_id: workspaceId, person_id: personId, phone_number_id: conn?.phone_number_id ?? null, wa_id: who.waId, wa_index: current, phone: who.phone, linked_at: now, opted_in_at: now, last_inbound_at: now, confirmation_owed_at: now });
  const { error } = await db().from("whatsapp_links").insert(row);
  return error ? null : { at: new Date(now), index: current };
}

/** Takes a message's text as a link code, once, within ten minutes, for the Workspace whose connection received it, if
 * the person who made it still belongs there. Expired, used, unknown and other-Workspace codes link nothing. A member's
 * account is linked; a Contact's is not linked here: they are asked to confirm by email. */
export async function linkWhatsAppByCode(workspaceId: string, code: string, who: WhatsAppSender): Promise<WhatsAppLinkOutcome> {
  if (!CODE.test(code) || !/^\d{5,20}$/.test(who.waId)) return { linked: false, why: "unknown_code" };
  // Taken and removed in one step: a code works once, and only in the Workspace it was made for.
  const { data: taken } = await db().from("whatsapp_link_codes").delete().eq("code_hash", sha(code)).eq("workspace_id", workspaceId).in("kind", ["member", "form"]).select("person_id, kind, created_at");
  const c = taken?.[0];
  if (!c) return { linked: false, why: "unknown_code" };
  if (Date.now() - new Date(c.created_at).getTime() > WHATSAPP_CODE_MINUTES * 60_000) return { linked: false, why: "expired" };
  const kind = await belongs(workspaceId, c.person_id);
  if (!kind || !(await numberDigits(workspaceId))) return { linked: false, why: "gone" };
  if (kind === "contact") return askContactToConfirm(workspaceId, c.person_id, who);
  const linked = await connect(workspaceId, c.person_id, who);
  if (!linked) return { linked: false, why: "taken" };
  // A member is told by email, as for the other services; a Contact never gets here (they confirm by email already).
  await tellConnected({ workspaceId, personId: c.person_id, service: "whatsapp", // The link's keyed index, never the number: the notice reference and the signed disconnect link carry this id.
  accountId: linked.index, account: whatsappAccountName(who.waId), by: "code", linkedAt: linked.at, queue: true });
  return { linked: true };
}

/** Records that a linked account wrote (the 24-hour window starts here) and finds who it is; null for an account that is
 * not linked. A person who left the workspace is nobody there. */
export async function noteWhatsAppInbound(workspaceId: string, waId: string, at: Date): Promise<{ personId: string } | null> {
  const { all } = await indexesOf(workspaceId, waId);
  const { data } = await db().from("whatsapp_links").update({ last_inbound_at: at.toISOString() }).eq("workspace_id", workspaceId).in("wa_index", all).select("person_id");
  const link = data?.[0];
  return link && (await belongs(workspaceId, link.person_id)) ? { personId: link.person_id as string } : null;
}

/** `STOP ALL` from a linked account: the link ends, and so does anything waiting for that person. */
export async function stopWhatsAppFor(workspaceId: string, waId: string): Promise<boolean> {
  const { all } = await indexesOf(workspaceId, waId);
  const { data } = await db().from("whatsapp_links").delete().eq("workspace_id", workspaceId).in("wa_index", all).select("person_id");
  for (const d of data ?? []) await db().from("whatsapp_link_codes").delete().eq("workspace_id", workspaceId).eq("person_id", d.person_id);
  return Boolean(data?.length);
}

// --- A Contact's confirmation -------------------------------------------------------------------------------------
// Opening the email's link only shows what confirming would do; typing the four digits and pressing the page's button
// confirms, once, within WHATSAPP_CONFIRM_MINUTES. So whoever confirms holds both the mailbox and that chat. The digits
// are kept sealed, to be told to the chat (sending is ticket 5: `digits_told_at` null means they are owed). The token in
// the email is 32 random bytes; only its hash is kept, with a mark of the address it went to.

const addressMark = (secret: string, address: string) => sha(`${secret}\n${address.toLowerCase()}`).slice(0, 32);

/** What a Contact's code led to: an email to confirm with (the digits are told to the chat once sending exists), or
 * why there is none. Nothing is connected by it. */
async function askContactToConfirm(workspaceId: string, personId: string, who: WhatsAppSender): Promise<WhatsAppLinkOutcome> {
  if (await isLinked(workspaceId, personId)) return { linked: false, why: "connected" };
  const to = await whatsAppConfirmationAddress(workspaceId, personId);
  if ("help" in to) return { linked: false, why: "no_email" };
  // The emails are limited, counted under a lock in the database, so the form cannot fill the Contact's inbox.
  const { data: claim, error } = await db().rpc("claim_test_message", { p_workspace: workspaceId, p_person: personId, p_way: "whatsapp", p_per_window: WHATSAPP_CONFIRMS_PER_HOUR, p_window_minutes: 60, p_per_day: WHATSAPP_CONFIRMS_PER_DAY });
  if (error || claim !== "ok") return { linked: false, why: "limited" };
  const secret = randomBytes(32).toString("base64url");
  const hash = sha(secret);
  const row = await sealRow("whatsapp_link_codes", workspaceId, {
    code_hash: hash, workspace_id: workspaceId, person_id: personId, kind: "confirm", wa_id: who.waId, phone: who.phone,
    digits: String(randomInt(10_000)).padStart(4, "0"), address_mark: addressMark(secret, to.address), tries: 0, created_at: new Date().toISOString(),
  });
  const { error: kept } = await db().from("whatsapp_link_codes").upsert(row, { onConflict: "workspace_id,person_id" });
  if (kept) return { linked: false, why: "gone" };
  const { data: w } = await db().from("workspaces").select("name").eq("id", workspaceId).maybeSingle();
  let state: unknown = null;
  try {
    const delivery = await deliverEmailNotice(workspaceId, {
      recipientId: personId, subject: "Confirm WhatsApp for Ziffr",
      text: [
        `A WhatsApp account asks to be connected to you in the workspace “${headerSafe(String(w?.name ?? "Ziffr"))}” on Ziffr, started from your personal form link.`,
        "If you confirm, Ziffr sends that account your messages from this workspace, about every number you are asked for: requests, reminders, questions and replies, which can quote values. Answers from it count as yours.",
        `If you started this yourself, open the link, type the four-digit number the Ziffr WhatsApp number sent to your own chat, and press Confirm within ${WHATSAPP_CONFIRM_MINUTES} minutes. Never type a number someone else gave you. Otherwise ignore this email. Nothing is connected without your confirmation.`,
      ].join("\n\n"),
      link: `/api/confirm-whatsapp/${secret}`,
    });
    if (delivery) state = (await db().from("deliveries").select("mail_state").eq("id", delivery).eq("workspace_id", workspaceId).maybeSingle()).data?.mail_state;
  } catch {
    // Nothing left: the request ends below.
  }
  if (state !== "sent" && state !== "sending" && state !== "queued") {
    await db().from("whatsapp_link_codes").delete().eq("code_hash", hash);
    return { linked: false, why: "no_email" };
  }
  return { linked: false, why: "confirm" };
}

/** The confirmation a token names, while it may still be confirmed: known, unexpired, with a try left, for a Contact who
 * is not connected yet, going to the same address on file. Null in every other case, so nothing says which. */
async function find(token: unknown) {
  if (typeof token !== "string" || !CODE.test(token)) return null;
  const since = new Date(Date.now() - WHATSAPP_CONFIRM_MINUTES * 60_000).toISOString();
  const { data } = await db().from("whatsapp_link_codes").select("code_hash, workspace_id, person_id, wa_id, phone, digits, address_mark, tries").eq("code_hash", sha(token)).eq("kind", "confirm").gt("created_at", since).lt("tries", WHATSAPP_CONFIRM_TRIES).maybeSingle();
  if (!data) return null;
  const workspaceId = data.workspace_id as string;
  const personId = data.person_id as string;
  if ((await belongs(workspaceId, personId)) !== "contact" || !(await numberDigits(workspaceId)) || (await isLinked(workspaceId, personId))) return null;
  const to = await whatsAppConfirmationAddress(workspaceId, personId);
  if ("help" in to || addressMark(token, to.address) !== data.address_mark) return null;
  const [opened] = await openRows("whatsapp_link_codes", workspaceId, [data]);
  if (!opened.wa_id || !opened.digits) return null;
  return { hash: data.code_hash as string, workspaceId, personId, tries: data.tries as number, waId: String(opened.wa_id), phone: opened.phone ? String(opened.phone) : null, digits: String(opened.digits) };
}

/** The name of a Workspace, for the words a chat is told. */
async function workspaceName(workspaceId: string): Promise<string> {
  const { data } = await db().from("workspaces").select("name").eq("id", workspaceId).maybeSingle();
  return String(data?.name ?? "Ziffr");
}

/** What the confirm page shows: the Workspace and how many tries are left; never the digits or the account. Changes
 * nothing. Null when the link does not work, whatever the reason. */
export async function whatsAppConfirmView(token: string): Promise<{ workspace: string; account: string; triesLeft: number } | null> {
  const f = await find(token);
  return f ? { workspace: await workspaceName(f.workspaceId), account: "a WhatsApp account", triesLeft: WHATSAPP_CONFIRM_TRIES - f.tries } : null;
}

/** What a typed number led to: connected, or not, with the tries left (none: the confirmation has ended). */
export type WhatsAppConfirmation = { connected: true; workspace: string } | { connected: false; triesLeft: number };

/** Connects the account a token names to its Contact when the number typed is the one that chat was told, once. Anything
 * that is not four digits costs no try. Null when the link does not work. */
export async function confirmWhatsApp(token: string, number: unknown): Promise<WhatsAppConfirmation | null> {
  const f = await find(token);
  if (!f) return null;
  const typed = typeof number === "string" ? number.replace(/\s/g, "") : "";
  if (!/^\d{4}$/.test(typed)) return { connected: false, triesLeft: WHATSAPP_CONFIRM_TRIES - f.tries };
  // The try is spent before the number is looked at, in one statement, so numbers sent at once spend one each.
  const spent = f.tries + 1;
  const { data: took } = await db().from("whatsapp_link_codes").update({ tries: spent }).eq("code_hash", f.hash).eq("tries", f.tries).select("person_id");
  if (!took?.length) return null;
  const given = createHmac("sha256", "n").update(typed).digest();
  const wanted = createHmac("sha256", "n").update(f.digits).digest();
  if (!timingSafeEqual(given, wanted)) {
    if (spent >= WHATSAPP_CONFIRM_TRIES) await db().from("whatsapp_link_codes").delete().eq("code_hash", f.hash);
    return { connected: false, triesLeft: Math.max(0, WHATSAPP_CONFIRM_TRIES - spent) };
  }
  // Claimed (deleted, so a second press finds nothing).
  const { data: claimed } = await db().from("whatsapp_link_codes").delete().eq("code_hash", f.hash).select("person_id");
  if (!claimed?.length) return null;
  if (!(await connect(f.workspaceId, f.personId, { waId: f.waId, phone: f.phone }))) return { connected: false, triesLeft: 0 };
  const workspace = await workspaceName(f.workspaceId);
  try {
    await deliverNotice(f.workspaceId, {
      recipientId: f.personId, senderId: null, via: "email", subject: "WhatsApp is connected to Ziffr",
      text: [
        `WhatsApp is now connected to you in the workspace “${headerSafe(workspace)}” on Ziffr.`,
        "From now on, Ziffr can send that account your messages from this workspace, and answers from it count as yours.",
        "To stop it, send STOP ALL to the Ziffr WhatsApp number from that account. If you did not confirm this, tell an Owner or Admin of the workspace at once.",
      ].join("\n\n"),
      link: null,
    });
  } catch {
    // Connected all the same: the Contact confirmed it themself.
  }
  return { connected: true, workspace };
}

/** Removes what is older than it needs to be, for the job: processed message ids after 31 days, and codes and
 * confirmations nobody used. */
export async function pruneWhatsApp(): Promise<void> {
  await db().from("whatsapp_messages").delete().lt("received_at", new Date(Date.now() - 31 * 24 * 3_600_000).toISOString());
  await db().from("whatsapp_link_codes").delete().lt("created_at", new Date(Date.now() - Math.max(WHATSAPP_CODE_MINUTES, WHATSAPP_CONFIRM_MINUTES) * 60_000).toISOString());
}


/** The WhatsApp account a person linked in a Workspace, opened, with the mark it is counted under and when it last wrote
 * (the 24-hour window starts there); null for someone not linked, or whose account does not open. */
export async function whatsAppLinkOf(workspaceId: string, personId: string): Promise<{ waId: string; mark: string; lastInboundAt: Date } | null> {
  const { data } = await db().from("whatsapp_links").select("id, wa_id, wa_index, last_inbound_at").eq("workspace_id", workspaceId).eq("person_id", personId).maybeSingle();
  if (!data) return null;
  const [row] = await openRows("whatsapp_links", workspaceId, [data]);
  if (!row.wa_id || !/^\d{5,20}$/.test(String(row.wa_id))) return null;
  return { waId: String(row.wa_id), mark: String(data.wa_index), lastInboundAt: new Date(data.last_inbound_at) };
}

/** A message a chat is owed without it being a Delivery: the confirmation after linking, or the four digits of a Contact's confirmation. */
export type OwedWhatsApp = { what: "confirmation" | "digits"; workspaceId: string; waId: string; mark: string; digits: string | null; ref: string };

/** Most owed messages of one Workspace read in one run: a Workspace with many stuck rows cannot crowd the others out. */
export const OWED_PER_WORKSPACE = 5;

/** The owed messages that can still be sent, oldest first: confirmations owed for less than a day (the chat's window is
 * open for a day after the person wrote), digits of a confirmation still waiting for its number (thirty minutes). Only
 * Workspaces `canSend` accepts (WhatsApp connected and really sending) are read, and at most OWED_PER_WORKSPACE of each
 * kind from each, so one Workspace with many stuck rows never takes the run from the others. What cannot go out is not
 * retried forever: it is dropped after a day (confirmations) or thirty minutes (digits). */
export async function owedWhatsAppMessages(limit = 50, canSend: (workspaceId: string) => Promise<boolean> = async () => true): Promise<OwedWhatsApp[]> {
  const out: OwedWhatsApp[] = [];
  const dayAgo = new Date(Date.now() - 24 * 3_600_000).toISOString();
  // What waited longer than the window allows is dropped: free text would be refused, and nobody is waiting for it.
  await db().from("whatsapp_links").update({ confirmation_owed_at: null }).lt("confirmation_owed_at", dayAgo);
  const allowed = new Map<string, boolean>();
  const may = async (ws: string): Promise<boolean> => {
    if (!allowed.has(ws)) allowed.set(ws, await canSend(ws));
    return allowed.get(ws)!;
  };
  // Which Workspaces are owed something: ids only, so the rows of one that cannot send are never opened.
  const owing = async (table: "whatsapp_links" | "whatsapp_link_codes"): Promise<string[]> => {
    const q = table === "whatsapp_links"
      ? db().from(table).select("workspace_id").not("confirmation_owed_at", "is", null).order("confirmation_owed_at").limit(2000)
      : db().from(table).select("workspace_id").eq("kind", "confirm").is("digits_told_at", null).gt("created_at", new Date(Date.now() - WHATSAPP_CONFIRM_MINUTES * 60_000).toISOString()).order("created_at").limit(2000);
    const { data } = await q;
    const ids: string[] = [];
    for (const ws of new Set((data ?? []).map((r) => r.workspace_id as string))) if (await may(ws)) ids.push(ws);
    return ids;
  };
  for (const ws of await owing("whatsapp_links")) {
    if (out.length >= limit) break;
    const { data: links } = await db().from("whatsapp_links").select("id, workspace_id, wa_id, wa_index").eq("workspace_id", ws).not("confirmation_owed_at", "is", null).order("confirmation_owed_at").limit(OWED_PER_WORKSPACE);
    for (const l of await openRows("whatsapp_links", ws, links ?? [])) {
      if (l.wa_id) out.push({ what: "confirmation", workspaceId: ws, waId: String(l.wa_id), mark: String(l.wa_index), digits: null, ref: String(l.id) });
    }
  }
  const since = new Date(Date.now() - WHATSAPP_CONFIRM_MINUTES * 60_000).toISOString();
  for (const ws of await owing("whatsapp_link_codes")) {
    if (out.length >= limit) break;
    const { data: codes } = await db().from("whatsapp_link_codes").select("code_hash, workspace_id, wa_id, digits").eq("workspace_id", ws).eq("kind", "confirm").is("digits_told_at", null).gt("created_at", since).order("created_at").limit(OWED_PER_WORKSPACE);
    for (const c of await openRows("whatsapp_link_codes", ws, codes ?? [])) {
      if (!c.wa_id || !c.digits) continue;
      const { current } = await indexesOf(ws, String(c.wa_id));
      out.push({ what: "digits", workspaceId: ws, waId: String(c.wa_id), mark: current, digits: String(c.digits), ref: String(c.code_hash) });
    }
  }
  return out.slice(0, limit);
}

/** Records that an owed message went out, so it is not sent again. */
export async function markOwedWhatsAppSent(m: OwedWhatsApp): Promise<void> {
  if (m.what === "confirmation") await db().from("whatsapp_links").update({ confirmation_owed_at: null }).eq("id", m.ref).eq("workspace_id", m.workspaceId);
  else await db().from("whatsapp_link_codes").update({ digits_told_at: new Date().toISOString() }).eq("code_hash", m.ref).eq("workspace_id", m.workspaceId);
}

/** The name of a Workspace, for the words a chat is told. */
export const whatsAppWorkspaceName = workspaceName;
