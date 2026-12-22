// Confirming a Contact's Teams connection (spec 0076, ticket #1509, with the rules and limits of Telegram, spec 0016;
// GLOSSARY: Contact, Connection, Delivery). A form link travels in emails, so a code made on a personal form page
// connects nothing: when a Teams account sends it to the bot, Ziffr emails the address the Workspace keeps for the
// Contact a link, and the bot tells that chat four digits that are nowhere else. Opening the link only shows what
// confirming would do; typing the digits and pressing the page's button confirms, once, within
// TEAMS_CONFIRM_MINUTES. So whoever confirms holds both the mailbox and that chat.
// Security: the link is the account's name as it may be shown and 32 random bytes. teams_link_codes keeps only a hash
// of the whole link, the account Microsoft named, a mark of the address and a mark of the digits keyed with this
// Installation's secrets key. TEAMS_CONFIRM_TRIES wrong numbers end the request. One thing waits per person: a newer
// code or request ends the last. The emails per person are limited in the database.
import { createHash, createHmac, hkdfSync, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { teamsAccountName } from "./connection-notice-words";
import { tellDisconnected } from "./connection-notices";
import { workspaceNameOf } from "./chat-people";
import { db } from "./db";
import { deliverEmailNotice, deliverNotice } from "./deliveries";
import { headerSafe, mailOn } from "./mail";
import { heldBack, practiceFor } from "./practice";
import { practiceHome } from "./practice-homes";
import { confirmationAddressOrHelp, mailOnItsWay, mailStateOf } from "./confirm-mail";
import { openNames } from "./sealed-columns";
import { secretsKey } from "./secrets";
import { settingsInEffect } from "./settings-in-effect";
import { sendTeamsActivity, teamsAppNow, teamsOn } from "./teams-api";
import { workspaceCipher } from "./workspace-keys";

/** How long the confirmation link in the email works. */
export const TEAMS_CONFIRM_MINUTES = 30;
/** Confirmation emails one Contact gets in an hour at most, however often codes arrive. */
export const TEAMS_CONFIRMS_PER_HOUR = 3;
/** Confirmation emails one Contact gets in 24 hours at most. */
export const TEAMS_CONFIRMS_PER_DAY = 5;
/** Numbers that may be typed for one request: when the last of them is wrong too, the request ends. */
export const TEAMS_CONFIRM_TRIES = 3;

const TOKEN = /^([A-Za-z0-9_-]{1,400})\.[A-Za-z0-9_-]{43}$/;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
/** Ties a waiting request to the address it was emailed to, without keeping the address. */
const sentTo = (token: string, address: string) => sha(`${token}\n${address.toLowerCase()}`).slice(0, 32);

/** A Teams account as Microsoft confirmed it: its organisation, its Teams id, its private conversation with the bot
 * and the service address to send there by. */
export type TeamsAccount = { tenantId: string; userId: string; conversationId: string; serviceUrl: string };

/** The organisation a Workspace is connected to, while this Ziffr talks to Teams at all; null otherwise. For the core
 * only: no page is told it. */
export async function teamsTenantOf(workspaceId: string): Promise<string | null> {
  if (!(await teamsOn())) return null;
  const { data, error } = await db().from("teams_connections").select("tenant_id").eq("workspace_id", workspaceId).maybeSingle();
  if (error) throw new Error("The Teams connection could not be read.");
  const tenant = (data?.tenant_id as string | undefined) ?? null;
  if (!tenant) return null;
  // A Practice Workspace (spec 0063) holds only a copy of its home's tenant: it counts only while the home still holds the
  // same tenant, its person is still Owner or Admin there and the way is on. Else nothing is sent or linked through it.
  if (await practiceFor(workspaceId)) {
    const home = await practiceHome(workspaceId, "teams");
    if (!home) return null;
    const { data: own, error: unread } = await db().from("teams_connections").select("tenant_id").eq("workspace_id", home).maybeSingle();
    if (unread) throw new Error("The Teams connection could not be read.");
    if ((own?.tenant_id as string | undefined) !== tenant) return null;
  }
  return tenant;
}

/** The marks a person's address may be stored under, newest key first: what a link keeps to know the address it was
 * made for, without keeping the address. */
export async function teamsAddressMarks(workspaceId: string, address: string): Promise<string[]> {
  const value = address.trim().toLowerCase();
  const marks = (await workspaceCipher(workspaceId)).blindIndexes("teams_links.address", value);
  return marks.length ? marks : [sha(`${workspaceId}\n${value}`)];
}

/** What a waiting request keeps of the digits its chat was told. Null without the secrets key. */
async function numberMark(token: string, digits: string): Promise<string | null> {
  const root = secretsKey(await settingsInEffect());
  if (!root) return null;
  const key = Buffer.from(hkdfSync("sha256", root, "", "ziffr teams confirm number", 32));
  return createHmac("sha256", key).update(`${token}\n${digits}`).digest("hex").slice(0, 32);
}

/** The address a Contact's confirmation goes to, or why a personal form cannot start a connection, in words for the
 * Contact that say who can help. Whatever keeps the email from really leaving counts: no confirmation, no connection. */
export async function teamsConfirmationAddress(workspaceId: string, personId: string): Promise<{ address: string } | { help: string }> {
  const cannot = "Teams cannot be connected from this page";
  if (!(await mailOn()) || !secretsKey(await settingsInEffect())) return { help: `${cannot}: Ziffr cannot send the email that confirms it. Whoever runs this Ziffr can set up email.` };
  return confirmationAddressOrHelp(workspaceId, personId, "teams", cannot);
}

/** What a Contact's code led to: an email to confirm with (`sent` says whether it has left; else it is tried again)
 * and the digits only that chat is told, or why there is none. Nothing is connected by any of them. */
export type TeamsConfirmRequest =
  | { why: "confirm"; workspace: string; check: string; minutes: number; sent: boolean }
  | { why: "no_email" | "limited" | "connected" | "gone" };

async function isContact(workspaceId: string, personId: string): Promise<boolean> {
  const { data } = await db().from("contacts").select("person_id").eq("workspace_id", workspaceId).eq("person_id", personId).maybeSingle();
  return Boolean(data);
}

async function isMember(workspaceId: string, personId: string): Promise<boolean> {
  const { data } = await db().from("memberships").select("user_id").eq("workspace_id", workspaceId).eq("user_id", personId).maybeSingle();
  return Boolean(data);
}

async function isConnected(workspaceId: string, personId: string): Promise<boolean> {
  const { data } = await db().from("teams_links").select("person_id").eq("workspace_id", workspaceId).eq("person_id", personId).maybeSingle();
  return Boolean(data);
}

/** Emails a Contact the link that confirms connecting this Teams account to them. For the core only: the caller has
 * taken a one-time code made for that Contact and had Microsoft confirm the account. This connects nothing. */
export async function askTeamsContactToConfirm(workspaceId: string, personId: string, account: TeamsAccount & { name: string }): Promise<TeamsConfirmRequest> {
  // A personal form never replaces a Teams account already connected.
  if (await isConnected(workspaceId, personId)) return { why: "connected" };
  const to = await teamsConfirmationAddress(workspaceId, personId);
  if ("help" in to) return { why: "no_email" };
  // Counted under a lock in the database, so codes cannot fill the Contact's inbox. A count that cannot be read sends
  // nothing.
  const { data: claim, error } = await db().rpc("claim_test_message", {
    p_workspace: workspaceId, p_person: personId, p_way: "teams",
    p_per_window: TEAMS_CONFIRMS_PER_HOUR, p_window_minutes: 60, p_per_day: TEAMS_CONFIRMS_PER_DAY,
  });
  if (error || claim !== "ok") return { why: "limited" };
  const shown = teamsAccountName(account.name);
  const token = `${Buffer.from(shown, "utf8").toString("base64url")}.${randomBytes(32).toString("base64url")}`;
  const check = String(randomInt(10_000)).padStart(4, "0");
  const digits = await numberMark(token, check);
  if (!digits) return { why: "gone" };
  const { error: kept } = await db().from("teams_link_codes").upsert({
    code_hash: sha(token), workspace_id: workspaceId, person_id: personId, kind: "confirm",
    tenant_id: account.tenantId, teams_user_id: account.userId, conversation_id: account.conversationId, service_url: account.serviceUrl,
    address_mark: sentTo(token, to.address), number_mark: digits, tries: 0, created_at: new Date().toISOString(),
  }, { onConflict: "workspace_id,person_id" });
  if (kept) return { why: "gone" };
  const workspace = await workspaceNameOf(workspaceId);
  let state: unknown = null;
  try {
    // To the address on file (mail.ts reads it when sending). No sender: only the Contact is shown this Delivery.
    const delivery = await deliverEmailNotice(workspaceId, {
      recipientId: personId, subject: "Confirm Teams for Ziffr",
      text: [
        `A Microsoft Teams account asks to be connected to you in the workspace “${headerSafe(workspace)}” on Ziffr, with a code from your personal form.`,
        `Teams account: ${shown}`,
        "If you confirm, Ziffr can send that account your messages from this workspace, about every number you are asked for: requests, reminders, questions and replies, which can quote values. Answers from it count as yours.",
        `If you started this yourself, open the link, type the four-digit number the Ziffr app sent to your own Teams chat, and press Confirm within ${TEAMS_CONFIRM_MINUTES} minutes. Never type a number someone else gave you. Otherwise ignore this email. Nothing is connected without your confirmation.`,
      ].join("\n\n"),
      link: `/api/confirm-teams/${token}`,
    });
    // What became of it is read back, so the chat is never told of an email that did not leave.
    if (delivery) state = await mailStateOf(workspaceId, delivery);
  } catch {
    // Nothing left: the request ends below.
  }
  if (!mailOnItsWay(state)) {
    await db().from("teams_link_codes").delete().eq("code_hash", sha(token));
    return { why: "no_email" };
  }
  return { why: "confirm", workspace, check, minutes: TEAMS_CONFIRM_MINUTES, sent: state === "sent" };
}

/** The request a token names, while it may still be confirmed: known, unexpired, unused, with a try left, for a Contact
 * who is not connected yet, in a Workspace still connected to that account's organisation, still going to the same
 * address on file, for an account no member there is linked to. Null in every other case, so the answer never says
 * which. */
async function find(token: unknown) {
  const m = typeof token === "string" ? TOKEN.exec(token) : null;
  if (!m) return null;
  const [whole, account] = m;
  const since = new Date(Date.now() - TEAMS_CONFIRM_MINUTES * 60_000).toISOString();
  const { data: row } = await db().from("teams_link_codes").select("workspace_id, person_id, tenant_id, teams_user_id, conversation_id, service_url, address_mark, number_mark, tries")
    .eq("code_hash", sha(whole)).eq("kind", "confirm").gt("created_at", since).maybeSingle();
  if (!row || (row.tries as number) >= TEAMS_CONFIRM_TRIES) return null;
  const workspaceId = row.workspace_id as string;
  const personId = row.person_id as string;
  if (!(await isContact(workspaceId, personId)) || (await teamsTenantOf(workspaceId)) !== row.tenant_id || (await isConnected(workspaceId, personId))) return null;
  const to = await teamsConfirmationAddress(workspaceId, personId);
  if ("help" in to || sentTo(whole, to.address) !== row.address_mark) return null;
  // A member's link to the account outweighs a Contact's.
  const { data: holder } = await db().from("teams_links").select("person_id").eq("workspace_id", workspaceId).eq("teams_user_id", row.teams_user_id).maybeSingle();
  if (holder && (await isMember(workspaceId, holder.person_id as string))) return null;
  return {
    whole, workspaceId, personId, address: to.address, digits: row.number_mark as string, tries: row.tries as number,
    tenantId: row.tenant_id as string, userId: row.teams_user_id as string, conversationId: row.conversation_id as string, serviceUrl: row.service_url as string,
    account: Buffer.from(account, "base64url").toString("utf8"),
  };
}

/** What the confirm page shows: the Workspace, the Teams account and how many tries are left; never the digits.
 * Changes nothing. Null when the link does not work, whatever the reason. Carries only what the holder of the link was
 * emailed. */
export async function teamsConfirmView(token: string): Promise<{ workspace: string; account: string; triesLeft: number } | null> {
  const f = await find(token);
  return f ? { workspace: await workspaceNameOf(f.workspaceId), account: f.account, triesLeft: TEAMS_CONFIRM_TRIES - f.tries } : null;
}

/** What a typed number led to: connected, or not, with the tries left (none: the request has ended). */
export type TeamsConfirmation = { connected: true; workspace: string } | { connected: false; triesLeft: number };

/** Connects the account a token names to its Contact when the number typed is the one that chat was told, once, and
 * tells the chat and the Contact's address on file. Another Contact who was that account in the Workspace is not any
 * more. Anything that is not four digits costs no try. Null when the link does not work. */
export async function confirmTeams(token: string, number: unknown): Promise<TeamsConfirmation | null> {
  const f = await find(token);
  if (!f) return null;
  const typed = typeof number === "string" ? number.replace(/\s/g, "") : "";
  if (!/^\d{4}$/.test(typed)) return { connected: false, triesLeft: TEAMS_CONFIRM_TRIES - f.tries };
  // The try is spent before the number is looked at, in one statement, so numbers sent at once spend one each.
  const spent = f.tries + 1;
  const { data: took } = await db().from("teams_link_codes").update({ tries: spent }).eq("code_hash", sha(f.whole)).eq("tries", f.tries).select("person_id");
  if (!took?.length) return null;
  const given = Buffer.from((await numberMark(f.whole, typed)) ?? "");
  const wanted = Buffer.from(f.digits);
  const right = given.length === wanted.length && timingSafeEqual(given, wanted);
  if (!right && spent < TEAMS_CONFIRM_TRIES) return { connected: false, triesLeft: TEAMS_CONFIRM_TRIES - spent };
  // The request ends: claimed (deleted), so a second press finds nothing.
  const { data: claimed } = await db().from("teams_link_codes").delete().eq("code_hash", sha(f.whole)).select("person_id");
  if (!right) return { connected: false, triesLeft: 0 };
  if (!claimed?.length || !(await connect(f))) return null;
  const workspace = await workspaceNameOf(f.workspaceId);
  await tellChat(f, workspace);
  try {
    await deliverNotice(f.workspaceId, {
      recipientId: f.personId, senderId: null, via: "email", subject: "Teams is connected to Ziffr",
      text: [
        `Microsoft Teams is now connected to you in the workspace “${headerSafe(workspace)}” on Ziffr.\nTeams account: ${f.account}`,
        "From now on, Ziffr can send that account your messages from this workspace, and answers from it count as yours.",
        "To stop it, remove the Ziffr app in Teams from that account. If you did not confirm this, tell an Owner or Admin of the workspace at once.",
      ].join("\n\n"),
      link: null,
    });
  } catch {
    // Connected all the same: the chat was told, and the Contact confirmed it themself.
  }
  return { connected: true, workspace };
}

/** Tells the chat it is connected, where the Workspace may send; a lost notice is not worth failing for. */
async function tellChat(to: { workspaceId: string; personId: string; conversationId: string; serviceUrl: string }, workspace: string): Promise<void> {
  try {
    const app = await teamsAppNow();
    if (!app || (await heldBack(to.workspaceId, "teams", { recipientId: to.personId }))) return;
    const { data: profile } = await db().from("profiles").select("id, name").eq("id", to.personId).maybeSingle();
    const person = profile ? (await openNames(to.workspaceId, [profile]))[0]?.name : null;
    await sendTeamsActivity(app, to, { type: "message", textFormat: "plain", text: `Connected as ${person ?? "you"} in ${workspace}: Ziffr can send you their messages here. If that is not you, remove the Ziffr app.` });
  } catch {
    // The connection was made all the same.
  }
}

/** Writes the connection; false when it could not be made, and then nothing else changed. It never writes over one the
 * Contact got meanwhile, and never takes the account from a member. Where the account is another Contact's in this
 * Workspace, theirs ends first, as one account is one person there. */
async function connect(to: TeamsAccount & { workspaceId: string; personId: string; address: string }): Promise<boolean> {
  const row = {
    workspace_id: to.workspaceId, person_id: to.personId, tenant_id: to.tenantId, teams_user_id: to.userId,
    conversation_id: to.conversationId, service_url: to.serviceUrl, matched_by: "code",
    // Kept so that, should the Contact become a member, the link counts only for the address that confirmed it.
    address_mark: (await teamsAddressMarks(to.workspaceId, to.address))[0], linked_at: new Date().toISOString(),
  };
  const first = await db().from("teams_links").insert(row);
  if (first.error?.code !== "23505") return !first.error;
  const { data: holder } = await db().from("teams_links").select("person_id").eq("workspace_id", to.workspaceId).eq("teams_user_id", to.userId).neq("person_id", to.personId).maybeSingle();
  const held = holder?.person_id as string | undefined;
  if (!held || (await isMember(to.workspaceId, held))) return false;
  const gone = await db().from("teams_links").delete().eq("workspace_id", to.workspaceId).eq("person_id", held).eq("teams_user_id", to.userId).select("person_id");
  if (gone.error || (await db().from("teams_links").insert(row)).error) return false;
  // Whoever held the account is told by email that it is not theirs any more.
  if (gone.data.length) await tellDisconnected({ workspaceId: to.workspaceId, personId: held, service: "teams", accountId: `${to.tenantId}:${to.userId}` });
  return true;
}
