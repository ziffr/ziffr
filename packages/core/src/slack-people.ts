// Who people are on Slack (spec 0007, ticket #102; GLOSSARY: Connection, Contact, Workspace). A Delivery by Slack goes
// only to a member or Contact of its workspace, to a Slack user of the connected Slack workspace who is neither
// deleted nor a bot. A member is found by their proven address, or by a code they send the bot themselves; a Contact
// by the address the workspace keeps for them. A stored Slack handle is never used: display names in Slack are
// neither unique nor stable, and nobody proved one. A member is emailed when a Slack account becomes theirs, either
// way, and whoever a code takes one from is emailed too (connection-notices.ts).
import { assertNotMadeUp } from "./made-up-person";
import { randomBytes } from "node:crypto";
import { Forbidden, type Actor, type WorkspaceRoleName } from "./actor";
import { slackAccountName } from "./connection-notice-words";
import { tellConnected, tellDisconnected } from "./connection-notices";
import { recordAudit } from "./audit-log";
import { db } from "./db";
import { dropSlackAccountMatch, keepSlackAccountLink, workspaceToTellLoser } from "./slack-account-links";
import { addressIn } from "./mail";
import { callSlack, SlackError } from "./slack-api";
import { slackBot, type SlackBot } from "./slack-connection";
import { accountIsPersons, isPracticeWorkspace, PRACTICE_HELD, PRACTICE_NOT_YOURS, PracticeRefused } from "./practice";

/** How long a link code works. */
const CODE_MINUTES = 10;
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** A Slack user id as Slack writes it. */
export const isSlackId = (s: unknown): s is string => typeof s === "string" && /^[A-Z0-9]{3,24}$/.test(s);

/** Who a person is on the connected Slack workspace, or why nobody: found now, or as stored when still valid. */
export type SlackMatch = { userId: string; by: "email" | "code" } | { userId: null; why: string };

/** Finds the Slack user a Delivery to this person goes to. A link they made with a code counts first; a match by
 * address counts while their address is the one it was found by; otherwise Slack is asked by address. */
export async function slackUserFor(bot: SlackBot, personId: string): Promise<SlackMatch> {
  const ws = bot.workspaceId;
  const [{ data: link }, address] = await Promise.all([
    db().from("slack_links").select("slack_user_id, matched_by, email, team_id").eq("workspace_id", ws).eq("person_id", personId).maybeSingle(),
    // Only a member or Contact of this workspace has one: anyone else is nobody here.
    addressIn(ws, personId),
  ]);
  const member = await isMember(ws, personId);
  // A Practice Workspace (spec 0063) looks nobody up: only the account its person linked with a code counts.
  if (await isPracticeWorkspace(ws)) {
    return link && link.team_id === bot.teamId && link.matched_by === "code" && member ? { userId: link.slack_user_id, by: "code" } : { userId: null, why: PRACTICE_HELD };
  }
  if (link && link.team_id === bot.teamId) {
    // A code link is a member's own; a Contact has no login to make one.
    if (link.matched_by === "code" && member) return { userId: link.slack_user_id, by: "code" };
    if (link.matched_by === "email" && address && link.email === address.toLowerCase() && !(await autoLinkStopped(ws, personId))) return { userId: link.slack_user_id, by: "email" };
  }
  // They disconnected their own account: nobody finds it again by address until they link one with a code themselves.
  // (The database refuses the write too, so a match found at the same moment as the disconnect cannot survive it.)
  if (await autoLinkStopped(ws, personId)) return { userId: null, why: "They disconnected their Slack account." };
  if (!address) return { userId: null, why: member ? "No address to find them on Slack by." : "They are not in this workspace, or have no address." };
  let user: { id?: unknown; deleted?: unknown; is_bot?: unknown; team_id?: unknown; profile?: { email?: unknown } };
  try {
    user = (await callSlack("users.lookupByEmail", { email: address }, bot.token)).user as typeof user;
  } catch (e) {
    if (e instanceof SlackError && e.code === "users_not_found") {
      await db().from("slack_links").delete().eq("workspace_id", ws).eq("person_id", personId).eq("matched_by", "email");
      await dropSlackAccountMatch(ws, personId, bot.teamId);
      return { userId: null, why: "Nobody on the connected Slack has their address." };
    }
    throw e;
  }
  // A deactivated person or a bot is nobody to ask; someone of another Slack workspace (a shared channel's guest) is
  // not of the one this workspace connected.
  if (!user || !isSlackId(user.id) || user.deleted === true || user.is_bot === true || (user.team_id !== undefined && user.team_id !== bot.teamId)) {
    return { userId: null, why: "Nobody on the connected Slack has their address." };
  }
  if (typeof user.profile?.email === "string" && user.profile.email.toLowerCase() !== address.toLowerCase()) return { userId: null, why: "Nobody on the connected Slack has their address." };
  const linkedAt = new Date();
  const row = { workspace_id: ws, person_id: personId, team_id: bot.teamId, slack_user_id: user.id, matched_by: "email", email: address.toLowerCase(), linked_at: linkedAt.toISOString() };
  let { error, changed } = await keepMatch(row);
  if (error?.code === STOPPED_CODE) return { userId: null, why: "They disconnected their Slack account." };
  if (error?.code === "23505" && member) {
    // A member's own proven address outweighs a Contact's, which a member typed: a Contact found first by a member's
    // address must not keep that member's Slack account. A member or a code link holding it stays.
    const { data: holder } = await db().from("slack_links").select("person_id, matched_by").eq("workspace_id", ws).eq("slack_user_id", user.id).maybeSingle();
    if (holder && holder.matched_by === "email" && !(await isMember(ws, holder.person_id))) {
      await db().from("slack_links").delete().eq("workspace_id", ws).eq("person_id", holder.person_id);
      ({ error, changed } = await keepMatch(row));
    }
  }
  // One Slack user is one person here: if someone else is already that Slack user, nobody is guessed.
  if (error?.code === "23505") return { userId: null, why: "Someone else here is that Slack user." };
  if (error) throw new Error("The Slack match could not be kept.");
  // Queued: whoever asked who someone is on Slack (a page, a send) does not wait on the mail server.
  if (changed && member) await tellConnected({ workspaceId: ws, personId, service: "slack", accountId: `${bot.teamId}:${user.id}`, account: await accountOf(ws, user.id, user), by: "email", linkedAt, queue: true });
  // After the notice, so a failure here never leaves a connection nobody was told of.
  await keepSlackAccountLink(ws, { personId, teamId: bot.teamId, slackUserId: user.id, matchedBy: "email", email: address.toLowerCase() });
  return { userId: user.id, by: "email" };
}

/** Writes a match found by address and says whether the person's Slack account changed with it. One statement decides
 * that, so matches made at the same moment report it once. */
async function keepMatch(row: { workspace_id: string; person_id: string; slack_user_id: string } & Record<string, unknown>): Promise<{ error: { code?: string } | null; changed: boolean }> {
  const added = await db().from("slack_links").insert(row);
  if (added.error?.code !== "23505") return { error: added.error, changed: !added.error };
  const theirs = () => db().from("slack_links").update(row).eq("workspace_id", row.workspace_id).eq("person_id", row.person_id);
  const moved = await theirs().neq("slack_user_id", row.slack_user_id).select("person_id");
  if (moved.error || moved.data?.length) return { error: moved.error, changed: !moved.error };
  const same = await theirs().eq("slack_user_id", row.slack_user_id).select("person_id");
  // No row of the person's own: the conflict is someone else being that Slack user.
  return { error: same.error ?? (same.data?.length ? null : added.error), changed: false };
}

/** Whether the person disconnected their own Slack account here and has not linked one since. */
async function autoLinkStopped(workspaceId: string, personId: string): Promise<boolean> {
  const { data, error } = await db().rpc("slack_stopped", { p_workspace: workspaceId, p_person: personId });
  // Fail closed: a stop that cannot be read counts as set. Same scope as the disconnect (a hosted Organisation, else the Workspace).
  return error ? true : Boolean(data);
}

/** The database refuses a match by address for a person who stopped it (trigger, SQLSTATE ZF001). */
export const STOPPED_CODE = "ZF001";

/** A Slack account as a notice names it, with the connected Slack workspace's name. */
async function accountOf(workspaceId: string, slackUserId: string, user: unknown): Promise<string> {
  // By the team a Workspace's link is on: a hosted Organisation's install sits under whichever Workspace made it.
  const { data: link } = await db().from("slack_links").select("team_id").eq("workspace_id", workspaceId).eq("slack_user_id", slackUserId).maybeSingle();
  const { data } = link ? await db().from("slack_installations").select("team_name").eq("team_id", link.team_id).is("revoked_at", null).maybeSingle() : { data: null };
  return slackAccountName(user, slackUserId, data?.team_name);
}

async function isMember(ws: string, personId: string): Promise<boolean> {
  const { data } = await db().from("memberships").select("user_id").eq("workspace_id", ws).eq("user_id", personId).maybeSingle();
  return Boolean(data);
}

/** The person a Slack user is in a workspace, as matched: for answers that come in by Slack. */
export async function personOfSlackUser(workspaceId: string, teamId: string, slackUserId: string): Promise<string | null> {
  if (!isSlackId(slackUserId)) return null;
  const { data } = await db().from("slack_links").select("person_id").eq("workspace_id", workspaceId).eq("team_id", teamId).eq("slack_user_id", slackUserId).maybeSingle();
  return data?.person_id ?? null;
}

/** The person a Slack user may send a value as, unasked (spec 0077): matched as a reply's sender is, and the match
 * still holds. They are a member or Contact here now; a link made with a code is a member's own; a match by address
 * holds only while the workspace still has that address for them. A Contact has the least role there is. */
export async function slackSenderOf(workspaceId: string, teamId: string, slackUserId: string): Promise<Actor | null> {
  const personId = await personOfSlackUser(workspaceId, teamId, slackUserId);
  if (!personId) return null;
  const [{ data: link }, { data: member }, address] = await Promise.all([
    db().from("slack_links").select("matched_by, email").eq("workspace_id", workspaceId).eq("person_id", personId).maybeSingle(),
    db().from("memberships").select("role").eq("workspace_id", workspaceId).eq("user_id", personId).maybeSingle(),
    // Only a member or Contact of this workspace has one.
    addressIn(workspaceId, personId),
  ]);
  const holds = link?.matched_by === "code" ? Boolean(member) : Boolean(address && link?.email === address.toLowerCase() && !(await autoLinkStopped(workspaceId, personId)));
  return holds ? { personId, workspaceId, role: (member?.role as WorkspaceRoleName | undefined) ?? "guest" } : null;
}

/** A one-time code the actor sends the bot to link their Slack account, valid ten minutes. Members only: a Contact
 * has no login to make one. Making a new one ends the last. */
export async function startSlackLink(actor: Actor): Promise<{ code: string; minutes: number }> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  if (!(await slackBot(actor.workspaceId))) throw new Error("Slack is not connected here.");
  // 80 random bits: nobody on the Slack workspace can guess a code that is waiting, in ten minutes or ever.
  const bytes = randomBytes(10);
  let bits = 0, value = 0, code = "";
  for (const b of bytes) {
    value = (value << 8) | b; bits += 8;
    while (bits >= 5) { code += BASE32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  const full = `ZIF-${code}`;
  const { error } = await db().from("slack_link_codes").upsert({ code: full, workspace_id: actor.workspaceId, person_id: actor.personId, created_at: new Date().toISOString() }, { onConflict: "workspace_id,person_id" });
  if (error) throw new Error("The code could not be made.");
  return { code: full, minutes: CODE_MINUTES };
}

/** Links the Slack user who sent a code to the person who made it, when the code is waiting and was made in the
 * workspace connected to that Slack workspace. The Slack user is known from Slack's signed event, so this proves
 * both ends. The member is emailed when that is a Slack account they were not connected to, and whoever was that Slack
 * user here before is emailed that they are not any more. Returns the workspace's name, or null for an unknown or old
 * code. */
export async function linkSlackByCode(bot: SlackBot, slackUserId: string, text: string): Promise<string | null> {
  const code = /\bZIF-[A-Z2-7]{16}\b/.exec(String(text).toUpperCase())?.[0];
  if (!code || !isSlackId(slackUserId)) return null;
  // Taken and removed in one step: a code works once.
  const { data: taken } = await db().from("slack_link_codes").delete().eq("code", code).in("workspace_id", bot.workspaceIds ?? [bot.workspaceId]).select("person_id, created_at, workspace_id");
  const c = taken?.[0];
  // The Workspace the code was made in is where the person is linked, not the Workspace that installed the app.
  const ws = c?.workspace_id as string;
  if (!c || Date.now() - new Date(c.created_at).getTime() > CODE_MINUTES * 60_000) return null;
  if (!(await isMember(ws, c.person_id))) return null;
  // A code proves only who typed it: in a Practice Workspace the Slack account must carry the person's own verified address.
  if (await isPracticeWorkspace(ws)) {
    const found = await callSlack("users.info", { user: slackUserId }, bot.token).then((r) => r.user as { profile?: { email?: unknown } } | null, () => null);
    const email = typeof found?.profile?.email === "string" ? found.profile.email : null;
    if (!(await accountIsPersons(c.person_id as string, [email]))) throw new PracticeRefused(PRACTICE_NOT_YOURS);
  }
  // That Slack user was someone else here (found by address): now they are the person who proved it.
  const { data: dropped } = await db().from("slack_links").delete().eq("workspace_id", ws).eq("slack_user_id", slackUserId).neq("person_id", c.person_id).select("person_id");
  for (const d of dropped ?? []) await tellDisconnected({ workspaceId: ws, personId: d.person_id as string, service: "slack", accountId: `${bot.teamId}:${slackUserId}` });
  const { data: before } = await db().from("slack_links").select("slack_user_id").eq("workspace_id", ws).eq("person_id", c.person_id).maybeSingle();
  const linkedAt = new Date();
  const { error } = await db().from("slack_links").upsert({ workspace_id: ws, person_id: c.person_id, team_id: bot.teamId, slack_user_id: slackUserId, matched_by: "code", email: null, linked_at: linkedAt.toISOString() }, { onConflict: "workspace_id,person_id" });
  if (error) return null;
  // They link an account themselves: finding one by address is allowed again, in the same scope the disconnect covered.
  // Only after the link stands, so a failed link does not lose the stop.
  if ((await db().rpc("slack_stop_clear", { p_workspace: ws, p_person: c.person_id })).error) return null;
  if (before?.slack_user_id !== slackUserId) {
    // Only for the name in the email: a connection stands whether or not Slack gives it.
    const user = await callSlack("users.info", { user: slackUserId }, bot.token).then((r) => r.user, () => null);
    await tellConnected({ workspaceId: ws, personId: c.person_id, service: "slack", accountId: `${bot.teamId}:${slackUserId}`, account: await accountOf(ws, slackUserId, user), by: "code", linkedAt });
  }
  // /workspace and /ziffr know the person by their account link (spec 0112). After the notice, so a failure here never
  // leaves a connection nobody was told of.
  const lost = await keepSlackAccountLink(ws, { personId: c.person_id as string, teamId: bot.teamId, slackUserId, matchedBy: "code", email: null });
  if (lost && !dropped?.some((d) => d.person_id === lost)) {
    // Told from a Workspace of their own: they need not be a member of the one the code was made in.
    const from = await workspaceToTellLoser(ws, lost, bot.teamId, slackUserId);
    if (from) await tellDisconnected({ workspaceId: from, personId: lost, service: "slack", accountId: `${bot.teamId}:${slackUserId}` });
    else console.error("Slack: a person who lost an account link could not be told: no Workspace to tell them from");
  }
  const { data: w } = await db().from("workspaces").select("name").eq("id", ws).maybeSingle();
  return w?.name ?? "Ziffr";
}

/** How the actor is known on the connected Slack workspace, for their Connections page: linked by a code, found by
 * address, or not yet. */
export async function mySlackLink(actor: Actor): Promise<"code" | "email" | null> {
  const { data } = await db().from("slack_links").select("matched_by").eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).maybeSingle();
  return (data?.matched_by as "code" | "email" | undefined) ?? null;
}

/** Whether the actor stopped Prompts and reminders on Slack in their workspace (with the button in one of them). */
export async function slackOptedOut(actor: Actor): Promise<boolean> {
  const { data } = await db().from("slack_opt_outs").select("person_id").eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).maybeSingle();
  return Boolean(data);
}

/** The actor gets Prompts and reminders on Slack again in their workspace. Only they can: it was their choice. */
export async function slackOptBackIn(actor: Actor): Promise<void> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  await db().from("slack_opt_outs").delete().eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId);
}

/** The person disconnects their own Slack account (spec 0007, spec 0095): ends only their own link in this Workspace and
 * on the Organisation's Slack team, drops the code they had waiting, forgets what Ask Ziffr remembered from Slack and
 * any Chat Proposal still open there, and notes that Slack must not find them by address again until they link an
 * account themselves with a code. Nobody else's link and not the Slack connection are touched. Doing it twice
 * changes and records nothing more. */
export async function unlinkSlack(actor: Actor): Promise<void> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  if (actor.key || actor.viaKey) throw new Forbidden("A key does not disconnect a Slack account.");
  // One database transaction (disconnect_my_slack): the stop first, then the links of every Workspace of a hosted
  // Organisation the person belongs to, codes, open proposals and remembered turns. A failure is thrown, never reported as done.
  const { data, error } = await db().rpc("disconnect_my_slack", { p_workspace: actor.workspaceId, p_person: actor.personId });
  if (error) throw new Error("Your Slack account could not be disconnected.");
  if (Number(data) > 0) await recordAudit(actor.workspaceId, actor.personId, { kind: "slack.account_left", object: { type: "person", id: actor.personId, name: null } });
}

/** The one Workspace a Slack user is linked in among those that use this Slack team, for a value sent without being asked: null where they are linked in none, or in several (which one is meant is never guessed). */
export async function senderWorkspaceOf(bot: SlackBot, slackUserId: string): Promise<string | null> {
  const ids = bot.workspaceIds ?? [bot.workspaceId];
  const found: string[] = [];
  for (const id of ids) if (await personOfSlackUser(id, bot.teamId, slackUserId)) found.push(id);
  return found.length === 1 ? found[0] : ids.length === 1 ? ids[0] : null;
}
