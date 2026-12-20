// Slack held by the Organisation (spec 0112, ticket 2; GLOSSARY: Chat Connection, Organisation, Connection). The install
// of the Slack app (one Slack team, its bot token) belongs to the Organisation, the person's link (this Slack user is
// this Ziffr person) to the account, one per Slack team. The token is sealed under the Organisation with
// ZIFFR_SECRETS_KEY, so it does not die with the Workspace that happened to install it. An Organisation is a roster and
// a rule-setter, never a reader: nothing here returns a number, a Metric or a person's Current Workspace.
import type { Actor } from "./actor";
import { Forbidden } from "./actor";
import { db } from "./db";
import { openSecretRotating, sealSecret, slackOrganisationContext } from "./secrets";
import { isSealed, workspaceCipher } from "./workspace-keys";
import { slackBotMayBeUsed } from "./slack-connection";
import { isSlackId } from "./slack-people";
import { organisationActor } from "./organisations";
import { DEMO_WORKSPACE_ID } from "./team";

/** The Organisation's bot, token opened. Only for the core's Slack code: no loader returns it, no page sees it. */
export type SlackOrganisationBot = { organisationId: string; teamId: string; appId: string; botUserId: string; token: string; scopes: string };

/** The bot of the Slack team an Organisation holds, token opened, or null when none is connected, it was revoked, or the
 * token does not open. A token still sealed with its installing Workspace's key is sealed again under the Organisation
 * here, once, only if nobody changed it meanwhile; where that cannot be done the token is still used as it is. No
 * actor: the caller (a Slack event or send) has already decided who may ask. */
export async function slackBotOfOrganisation(organisationId: string, teamId?: string): Promise<SlackOrganisationBot | null> {
  // The Installation's implicit Organisation may hold one Slack team per Workspace, so "its" bot is not one: refused, the
  // Workspace's own bot (slackBot) is the way there. Two active installs anywhere are refused too, never one picked.
  const { data: org } = await db().from("organisations").select("implicit").eq("id", organisationId).maybeSingle();
  if (!org || org.implicit) return null;
  let q = db().from("slack_installations").select("workspace_id, team_id, app_id, bot_user_id, bot_token, token_sealed_by, scopes").eq("organisation_id", organisationId).is("revoked_at", null);
  if (teamId !== undefined) q = q.eq("team_id", teamId);
  const { data: rows } = await q.limit(2);
  if (!rows || rows.length !== 1) return null;
  const data = rows[0];
  // The same gates as the Workspace's own bot, on the Workspace that installed it.
  if (!(await slackBotMayBeUsed(data.workspace_id))) return null;
  let token: string | null = null;
  if (data.token_sealed_by === "organisation") {
    const opened = openSecretRotating(data.bot_token, slackOrganisationContext(organisationId));
    token = opened?.plain ?? null;
    // Sealed with the retiring ZIFFR_SECRETS_KEY: sealed again with the current one.
    if (opened?.stale) await db().from("slack_installations").update({ bot_token: sealSecret(opened.plain, slackOrganisationContext(organisationId)) }).eq("workspace_id", data.workspace_id).eq("bot_token", data.bot_token);
  } else if (isSealed(data.bot_token)) {
    // Sealed with the installing Workspace's key; a Workspace whose key cannot be opened has no usable bot, nothing throws.
    const w = data.workspace_id as string;
    token = await workspaceCipher(w).then((c) => c.open({ table: "slack_installations", column: "bot_token", row: w.toLowerCase() }, data.bot_token), () => null);
    if (token) await db().from("slack_installations").update({ bot_token: sealSecret(token, slackOrganisationContext(organisationId)), token_sealed_by: "organisation" }).eq("workspace_id", data.workspace_id).eq("bot_token", data.bot_token).eq("token_sealed_by", "workspace");
  }
  return token ? { organisationId, teamId: data.team_id, appId: data.app_id, botUserId: data.bot_user_id, token, scopes: String(data.scopes ?? "") } : null;
}

/** What an Organisation Admin may see of the Organisation's Slack: that it is connected, its team's name and when, and
 * how many people linked. Never a token, a person, a Workspace's content or anyone's Current Workspace. */
export type SlackOrganisationView = { team: { name: string; connectedAt: string } | null; linkedPeople: number };

/** The Organisation's Slack, for one of its Admins. Anyone else is refused (an Organisation Admin is not a Workspace member by it). */
export async function slackOfOrganisation(person: { personId: string }, organisationId: string): Promise<SlackOrganisationView> {
  await organisationActor(person, organisationId);
  const { data } = await db().from("slack_installations").select("team_name, installed_at").eq("organisation_id", organisationId).is("revoked_at", null).maybeSingle();
  if (!data) return { team: null, linkedPeople: 0 };
  const { count } = await db().from("slack_account_links").select("person_id", { count: "exact", head: true }).eq("organisation_id", organisationId);
  return { team: { name: String(data.team_name), connectedAt: String(data.installed_at) }, linkedPeople: count ?? 0 };
}

/** Whether the person has a role in a Workspace of the Organisation now (Owner, Admin, Member or Guest; not importing, closed or the demo). */
async function isInOrganisation(personId: string, organisationId: string): Promise<boolean> {
  const { data } = await db().from("memberships").select("workspace_id, workspaces!inner(organisation_id)").eq("user_id", personId).in("role", ["owner", "admin", "member", "guest"]).eq("workspaces.organisation_id", organisationId).is("workspaces.importing_at", null).is("workspaces.closed_by_admin_at", null).neq("workspace_id", DEMO_WORKSPACE_ID).limit(1);
  return Boolean(data?.length);
}

/** A person's own link as stored: the Slack user, how it was found, never more. */
export type SlackAccountLink = { organisationId: string; teamId: string; slackUserId: string; matchedBy: "email" | "code"; linkedAt: string };

/** The acting person's own Slack link on one Slack team of an Organisation, or null. Only their own: no one asks for another's. */
export async function mySlackAccountLink(actor: Actor, organisationId: string, teamId: string): Promise<SlackAccountLink | null> {
  if (actor.key || actor.viaKey) throw new Forbidden("A key does not link a Slack account.");
  const { data } = await db().from("slack_account_links").select("organisation_id, team_id, slack_user_id, matched_by, linked_at").eq("organisation_id", organisationId).eq("team_id", teamId).eq("person_id", actor.personId).maybeSingle();
  return data ? { organisationId: data.organisation_id, teamId: data.team_id, slackUserId: data.slack_user_id, matchedBy: data.matched_by, linkedAt: data.linked_at } : null;
}

/** What linking came to: made, the Slack user already is someone else's here (nobody is guessed), or the person disconnected their own account and only a code link may bring one back. */
export type SlackLinkOutcome = "linked" | "taken" | "stopped";

/** Links the acting person to a Slack user on the Slack team the Organisation holds, once for every Workspace of the
 * Organisation they are a member of. The person must be a member of one of its Workspaces now and the team must be the
 * one it holds; a Contact (no membership) cannot. A code link, which the person proved by sending the bot a code, takes
 * a Slack user from an address match that is someone else's; nothing else takes a Slack user from a person. */
export async function linkSlackAccount(actor: Actor, input: { organisationId: string; teamId: string; slackUserId: string; matchedBy: "email" | "code"; email?: string | null }): Promise<SlackLinkOutcome> {
  if (actor.key || actor.viaKey) throw new Forbidden("A key does not link a Slack account.");
  if (!isSlackId(input.slackUserId) || !isSlackId(input.teamId) || (input.matchedBy !== "email" && input.matchedBy !== "code")) throw new Forbidden("That Slack account cannot be linked.");
  const email = input.matchedBy === "email" && input.email ? String(input.email).toLowerCase().slice(0, 254) : null;
  if (input.matchedBy === "email" && !email) throw new Forbidden("That Slack account cannot be linked.");
  const { data: held } = await db().from("slack_installations").select("team_id").eq("organisation_id", input.organisationId).eq("team_id", input.teamId).is("revoked_at", null).maybeSingle();
  // One answer for a team that is not held, a person who is not in the Organisation, and a person in none of its Workspaces.
  if (!held || !(await isInOrganisation(actor.personId, input.organisationId))) throw new Forbidden("That Slack account cannot be linked.");
  // A person who disconnected their own Slack account is not matched by address again (the database refuses it too, with the same scope).
  const { data: first, error: wsError } = await db().from("workspaces").select("id").eq("organisation_id", input.organisationId).order("id").limit(1).maybeSingle();
  if (wsError) throw new Error("The Slack account could not be linked.");
  if (input.matchedBy === "email" && first) {
    const { data: stopped, error } = await db().rpc("slack_stopped", { p_workspace: first.id, p_person: actor.personId });
    if (error || stopped) return "stopped";
  }
  const row = { organisation_id: input.organisationId, person_id: actor.personId, team_id: input.teamId, slack_user_id: input.slackUserId, matched_by: input.matchedBy, email, linked_at: new Date().toISOString() };
  let { error } = await db().from("slack_account_links").upsert(row, { onConflict: "organisation_id,person_id,team_id" });
  if (error?.code === "23505") {
    const { data: holder } = await db().from("slack_account_links").select("person_id, matched_by").eq("organisation_id", input.organisationId).eq("team_id", input.teamId).eq("slack_user_id", input.slackUserId).maybeSingle();
    if (input.matchedBy !== "code" || !holder || holder.person_id === actor.personId || holder.matched_by !== "email") return "taken";
    await db().from("slack_account_links").delete().eq("organisation_id", input.organisationId).eq("team_id", input.teamId).eq("person_id", holder.person_id).eq("matched_by", "email");
    ({ error } = await db().from("slack_account_links").upsert(row, { onConflict: "organisation_id,person_id,team_id" }));
    if (error?.code === "23505") return "taken";
  }
  if (error?.code === "ZF001") return "stopped";
  if (error) throw new Error("The Slack account could not be linked.");
  // A code they send is their own doing: the stop ends, after the link stands.
  if (input.matchedBy === "code" && first && (await db().rpc("slack_stop_clear", { p_workspace: first.id, p_person: actor.personId })).error) throw new Error("The Slack account could not be linked.");
  return "linked";
}

/** Ends the acting person's own Slack link on one team of an Organisation; their Current Workspace for that team goes too. */
export async function unlinkSlackAccount(actor: Actor, organisationId: string, teamId: string): Promise<void> {
  if (actor.key || actor.viaKey) throw new Forbidden("A key does not link a Slack account.");
  const { data } = await db().from("slack_account_links").delete().eq("organisation_id", organisationId).eq("team_id", teamId).eq("person_id", actor.personId).select("team_id");
  for (const l of data ?? []) await db().from("chat_current_workspaces").delete().eq("person_id", actor.personId).eq("app", "slack").eq("team_key", l.team_id);
}
