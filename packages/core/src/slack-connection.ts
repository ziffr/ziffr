// Connecting Slack (spec 0007, ticket #101; GLOSSARY: Connection, Workspace, Workspace Role). An Owner or Admin connects
// one Slack workspace with "Add to Slack" (OAuth v2) and can disconnect it. The bot token is sealed before it is
// stored (secrets.ts) and only the core's Slack sending opens it: no loader returns it, no page sees it.
import { assertNotMadeUp } from "./made-up-person";
import { randomBytes } from "node:crypto";
import { assertCan, Forbidden, type Actor } from "./actor";
import { audit, recordAudit } from "./audit-log";
import { organisationActor } from "./organisations";
import { db } from "./db";
import { forgetSlackAccountLinks } from "./slack-account-links";
import { track } from "./analytics";
import { openSecretRotating, sealSecret, slackBotContext, slackOrganisationContext } from "./secrets";
import { isSealed, workspaceCipher } from "./workspace-keys";
import { settingsInEffect } from "./settings-in-effect";
import { callSlack, slackApiBase, slackEnabled, slackOn, SlackError } from "./slack-api";
import { canCustomize } from "./slack-identity";
import { DEMO_WORKSPACE_ID } from "./team";
import { refuseInDemo } from "./demo";
import { assertWayOpen, isPracticeWorkspace, wayOpen } from "./practice";

/** The bot scopes the Slack app asks for: post, post under the Workspace's own name and logo, open a direct message, read direct messages, find people by address. */
export const SLACK_SCOPES = ["chat:write", "chat:write.customize", "im:write", "im:history", "commands", "users:read", "users:read.email"];
/** How long "Add to Slack" may take, from the click to Slack sending the person back. */
const STATE_MINUTES = 10;

/** The connected Slack workspace as a page may show it: its name and when, never its token. */
/** `customizes` is null for a Guest: whether the Workspace changed the bot name is a fact about the Workspace; `slashCommand` is whether the install was granted the `commands` scope, so /workspace works in Slack (null for a Guest). */
export type SlackConnectionView = {
  enabled: boolean; canManage: boolean; team: { name: string; connectedAt: string; customizes: boolean | null; slashCommand: boolean | null } | null;
  /** Set where the Workspace belongs to a hosted Organisation: the Organisation holds Slack, the Workspace switches it on. Null on a self-hosted Installation, where each Workspace connects its own. */
  organisation: SlackOrganisationRow | null;
};

/** What a Workspace's people may know of their Organisation's Slack (spec 0112): its name, whether this Workspace uses Slack, who may do what, and how many of the Organisation's Workspaces use it. Names of those Workspaces only for an Organisation Admin. Never a token, a person or a Current Workspace. */
export type SlackOrganisationRow = { name: string; canConnect: boolean; usedHere: boolean; canSwitch: boolean; using: number; of: number; usingNames: string[] | null };

/** The bot of a workspace's connected Slack workspace, with its token opened. Only for the core's Slack code; null
 * when nothing is connected, it was disconnected, or the token does not open (another ZIFFR_SECRETS_KEY). */
export type SlackBot = { workspaceIds?: string[]; workspaceId: string; teamId: string; appId: string; botUserId: string; token: string; scopes: string };

const sealContext = slackBotContext;

/** Where a Workspace's bot token is sealed with its Workspace Key (spec 0028): the token dies with the Workspace. */
const tokenAt = (workspaceId: string) => ({ table: "slack_installations", column: "bot_token", row: workspaceId.toLowerCase() });

/** A bot token sealed for its Workspace: with the Workspace Key, or with ZIFFR_SECRETS_KEY where the Workspace has
 * none (it cannot be sealed otherwise, and Slack needs ZIFFR_SECRETS_KEY anyway). */
async function sealToken(workspaceId: string, token: string): Promise<string> {
  const cipher = await workspaceCipher(workspaceId);
  return cipher.sealing ? cipher.seal(tokenAt(workspaceId), token) : sealSecret(token, sealContext(workspaceId));
}
const redirectUri = () => `${String(process.env.ZIFFR_SITE_URL).replace(/\/+$/, "")}/api/slack/oauth`;

function mayManage(actor: Actor) {
  assertCan(actor, "manage-members");
  // Before Slack is called: the demo never reaches a real Slack workspace.
  refuseInDemo(actor);
}

/** The Organisation a Workspace belongs to, and whether it is the Installation's implicit one (a self-hosted Installation's, where each Workspace connects its own Slack). Null when it has none. */
export async function organisationOfSlackWorkspace(workspaceId: string): Promise<{ id: string; name: string; implicit: boolean } | null> {
  const { data, error } = await db().from("workspaces").select("organisations!inner(id, name, implicit)").eq("id", workspaceId).maybeSingle();
  // A failed lookup must not read as "no Organisation": callers that end or revoke things would act on it.
  if (error) throw new Error("The Organisation of a Workspace could not be read.");
  const o = (data as unknown as { organisations: { id: string; name: string; implicit: boolean } | null } | null)?.organisations;
  return o ? { id: o.id, name: o.name, implicit: Boolean(o.implicit) } : null;
}

/** Who may connect or disconnect Slack from this Workspace: in a hosted Organisation only one of its Organisation Admins (a rule-setter's act: it decides for every Workspace), never a Guest or a key; on a self-hosted Installation an Owner or Admin of the Workspace, as before. Returns the hosted Organisation, or null for the implicit one. */
async function mayConnect(actor: Actor): Promise<{ id: string; name: string } | null> {
  refuseInDemo(actor);
  const org = await organisationOfSlackWorkspace(actor.workspaceId);
  if (!org || org.implicit) { mayManage(actor); return null; }
  if (actor.key || actor.role === "guest") throw new Forbidden("Only an Organisation Admin may do that.");
  await organisationActor(actor, org.id);
  return { id: org.id, name: org.name };
}

/** Whether the Workspace uses Slack ("Use Slack in this Workspace"). */
async function slackUsedHere(workspaceId: string): Promise<boolean> {
  const { data } = await db().from("workspaces").select("slack_used_at").eq("id", workspaceId).maybeSingle();
  return Boolean(data?.slack_used_at);
}

/** Starts "Add to Slack" for an Owner or Admin: a one-time state bound to them and their workspace, and the address
 * at Slack to send them to. */
export async function startSlackInstall(actor: Actor): Promise<string> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  // The Showcase / Practice refusal comes first, as before: it names the Workspace, not the person's role.
  await assertWayOpen(actor.workspaceId, "slack");
  await mayConnect(actor);
  const settings = await settingsInEffect();
  if (!slackEnabled(settings)) throw new Error("Slack is not set up for this Ziffr.");
  const state = randomBytes(24).toString("base64url");
  // An abandoned attempt leaves nothing usable behind for long.
  await db().from("slack_install_states").delete().lt("created_at", new Date(Date.now() - STATE_MINUTES * 60_000).toISOString());
  const { error } = await db().from("slack_install_states").insert({ state, workspace_id: actor.workspaceId, person_id: actor.personId });
  if (error) throw new Error("Slack could not be started.");
  const url = new URL(`${new URL(slackApiBase()).origin}/oauth/v2/authorize`);
  url.searchParams.set("client_id", String(settings.ZIFFR_SLACK_CLIENT_ID));
  url.searchParams.set("scope", SLACK_SCOPES.join(","));
  url.searchParams.set("redirect_uri", redirectUri());
  url.searchParams.set("state", state);
  return url.toString();
}

/** What became of "Add to Slack": connected, or why not, in a word for the page. */
export type SlackInstallOutcome = "connected" | "enabled" | "other_team" | "refused" | "elsewhere" | "org_install" | "failed";

/** The Workspace that already holds a Slack workspace, named only to a person who is a member of it. */
export type SlackHolder = { id: string; name: string };

/** What a person may be told about who holds a Slack workspace (spec 0112): its Workspace, if they are a member of it;
 * else the holding Organisation's name, if they are a member of any of its Workspaces; else nothing. */
export type SlackHolderAnswer = { holder?: SlackHolder; organisation?: { id: string; name: string } };

/** Who holds the Slack workspace `teamId`, as far as the acting person may know. Only memberships of the person count
 * (Owner, Admin, Member of a Workspace that is neither closed nor importing): being an Organisation Admin, a Guest or a
 * Contact shows nothing, so no Workspace name reaches anyone who is not in that Workspace and the Organisation's name
 * only reaches someone who is in one of its Workspaces. Empty for anyone else. */
async function holderFor(actor: Actor, teamId: string): Promise<SlackHolderAnswer> {
  const { data: held } = await db().from("slack_installations").select("workspace_id, organisation_id, organisations!inner(implicit)").eq("team_id", teamId).is("revoked_at", null).neq("workspace_id", actor.workspaceId);
  // The Organisation the person connects from never "holds it elsewhere": its other Workspaces switch Slack on instead.
  const mine = await organisationOfSlackWorkspace(actor.workspaceId);
  const rows = (held ?? []).filter((h) => h.organisation_id !== mine?.id || (h.organisations as unknown as { implicit: boolean } | null)?.implicit);
  // A member of the holding Workspace is told which one; anyone else in the holding Organisation is told the Organisation.
  const workspaceIds = rows.map((h) => h.workspace_id as string);
  if (workspaceIds.length) {
    const { data } = await db().from("memberships").select("workspace_id, workspaces!inner(id, name)").eq("user_id", actor.personId).in("workspace_id", workspaceIds).in("role", ["owner", "admin", "member"]).is("workspaces.importing_at", null).is("workspaces.closed_by_admin_at", null).limit(1);
    const w = (data?.[0]?.workspaces ?? null) as unknown as { id: string; name: string } | null;
    if (w) return { holder: { id: w.id, name: w.name } };
  }
  const orgIds = [...new Set(rows.map((h) => h.organisation_id as string))];
  for (const id of orgIds) {
    const organisation = await organisationNameForMember(actor.personId, id);
    if (organisation) return { organisation };
  }
  return {};
}

/** The Organisation's id and name, only when the person has a role (Owner, Admin, Member) in one of its Workspaces now;
 * null for anyone else, so an Organisation Admin outside its Workspaces, a Guest or a stranger learns nothing. */
export async function organisationNameForMember(personId: string, organisationId: string): Promise<{ id: string; name: string } | null> {
  const { data: inOrg } = await db().from("memberships").select("workspace_id, workspaces!inner(organisation_id)").eq("user_id", personId).in("role", ["owner", "admin", "member"]).eq("workspaces.organisation_id", organisationId).is("workspaces.importing_at", null).is("workspaces.closed_by_admin_at", null).limit(1);
  if (!inOrg?.length) return null;
  const { data: org } = await db().from("organisations").select("id, name").eq("id", organisationId).single();
  return org?.name ? { id: String(org.id), name: String(org.name) } : null;
}

/** Finishes "Add to Slack" when Slack sends the person back. Only with the state Ziffr made, within ten minutes, once,
 * for the same person in the same workspace, who must still be an Owner or Admin there. */
export async function finishSlackInstall(actor: Actor, input: { code: string; state: string }): Promise<SlackInstallOutcome> {
  return (await finishSlackInstallNamed(actor, input)).outcome;
}

/** As `finishSlackInstall`, and for "elsewhere" also the Workspace that holds the Slack workspace when the acting person
 * is a member of it (spec 0007), else the holding Organisation's name when they are a member of one of its Workspaces
 * (spec 0112); anyone else gets neither. */
export async function finishSlackInstallNamed(actor: Actor, input: { code: string; state: string }): Promise<{ outcome: SlackInstallOutcome } & SlackHolderAnswer> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  mayManage(actor);
  const settings = await settingsInEffect();
  if (!slackEnabled(settings)) return { outcome: "refused" };
  const state = String(input.state ?? "");
  const code = String(input.code ?? "");
  if (!/^[A-Za-z0-9_-]{32}$/.test(state) || !/^[A-Za-z0-9._-]{10,300}$/.test(code)) return { outcome: "refused" };
  // Taken and removed in one step: a state works once, even with two callbacks at the same moment.
  const { data: taken } = await db().from("slack_install_states").delete().eq("state", state).select("workspace_id, person_id, created_at");
  const s = taken?.[0];
  if (!s || s.workspace_id !== actor.workspaceId || s.person_id !== actor.personId) return { outcome: "refused" };
  if (Date.now() - new Date(s.created_at).getTime() > STATE_MINUTES * 60_000) return { outcome: "refused" };
  await assertWayOpen(actor.workspaceId, "slack");
  const org = await mayConnectAgain(actor);
  // A self-hosted Installation seals the token with the Workspace Key: if that cannot be opened, no token is asked for
  // at all, so none is left working at Slack with nowhere to keep it.
  if (!org) {
    try {
      await workspaceCipher(actor.workspaceId);
    } catch {
      return { outcome: "failed" };
    }
  }
  let r: Record<string, unknown>;
  try {
    r = await callSlack("oauth.v2.access", { client_id: settings.ZIFFR_SLACK_CLIENT_ID, client_secret: settings.ZIFFR_SLACK_CLIENT_SECRET, code, redirect_uri: redirectUri() });
  } catch {
    return { outcome: "failed" };
  }
  // An org-wide install (Enterprise Grid) spans many Slack workspaces; one Ziffr workspace talks to one.
  if (r.is_enterprise_install === true) return { outcome: "org_install" };
  const team = r.team as { id?: unknown; name?: unknown } | null;
  const token = typeof r.access_token === "string" ? r.access_token : "";
  const id = (v: unknown) => (typeof v === "string" && /^[A-Z0-9]{3,24}$/.test(v) ? v : null);
  const teamId = id(team?.id);
  const appId = id(r.app_id);
  const botUserId = id(r.bot_user_id);
  if (!teamId || !appId || !botUserId || !/^xoxb-[A-Za-z0-9-]{10,400}$/.test(token) || r.token_type !== "bot") return { outcome: "failed" };
  const teamName = String(team?.name ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 120);
  if (org) return finishForOrganisation(actor, org, { teamId, teamName, appId, botUserId, token, scope: String(r.scope ?? "").slice(0, 500) });
  // One Slack workspace answers to one Ziffr workspace. Its token is the same bot token the other one holds, so it
  // is not revoked here: that would cut the other off.
  const { data: other } = await db().from("slack_installations").select("workspace_id").eq("team_id", teamId).is("revoked_at", null).neq("workspace_id", actor.workspaceId).maybeSingle();
  if (other) return { outcome: "elsewhere", ...(await holderFor(actor, teamId)) };
  // A Slack workspace connected before, and a different one now: its bot token is revoked once the new one is kept, so
  // no token is left working at Slack with nowhere to be used.
  const before = await slackBot(actor.workspaceId).catch(() => null);
  // The team stored before, read from the row: a token that cannot be opened any more still names one. A revoked row
  // names none: its links went when it was revoked, and another Workspace may hold that team now.
  const { data: stored } = await db().from("slack_installations").select("team_id").eq("workspace_id", actor.workspaceId).is("revoked_at", null).maybeSingle();
  const row = {
    workspace_id: actor.workspaceId, team_id: teamId, team_name: teamName,
    app_id: appId, bot_user_id: botUserId, bot_token: await sealToken(actor.workspaceId, token), token_sealed_by: "workspace", scopes: String(r.scope ?? "").slice(0, 500),
    installed_by: actor.personId, installed_at: new Date().toISOString(), revoked_at: null,
  };
  const { error } = await db().from("slack_installations").upsert(row, { onConflict: "workspace_id" });
  if (error?.code === "23505") return { outcome: "elsewhere", ...(await holderFor(actor, teamId)) };
  if (error) return { outcome: "failed" };
  if (before && before.teamId !== teamId) {
    try { await callSlack("auth.revoke", {}, before.token); } catch (e) { if (!(e instanceof SlackError)) throw e; }
  }
  // People found on another Slack workspace before are not people on this one.
  await db().from("slack_links").delete().eq("workspace_id", actor.workspaceId).neq("team_id", teamId);
  if (stored && stored.team_id !== teamId) await forgetSlackAccountLinksOfWorkspace(actor.workspaceId, stored.team_id as string);
  await db().from("workspaces").update({ slack_used_at: new Date().toISOString() }).eq("id", actor.workspaceId).is("slack_used_at", null);
  await audit(actor, { kind: "slack.connected", object: { type: "workspace", id: actor.workspaceId }, details: { slack_team: row.team_name } });
  track(actor, "connector_connected", { kind: "slack" });
  return { outcome: "connected" };
}

/** The person must still be an Organisation Admin where the Organisation is hosted, and an Owner or Admin where it is not, when Slack sends them back (the state was made for them earlier). */
async function mayConnectAgain(actor: Actor): Promise<{ id: string; name: string } | null> {
  return mayConnect(actor);
}

/** "Add to Slack" finished for a Workspace of a hosted Organisation: the Organisation holds one Slack team. The first
 * Workspace to connect stores the install under the Organisation (the token sealed under it, not with a Workspace Key);
 * a later Workspace of the same Organisation connecting the same team only switches Slack on for itself. A team held by
 * another Organisation, or another team than the one this Organisation holds, is refused, and the new token is revoked
 * where it is not the one in use. */
async function finishForOrganisation(actor: Actor, org: { id: string; name: string }, got: { teamId: string; teamName: string; appId: string; botUserId: string; token: string; scope: string }): Promise<{ outcome: SlackInstallOutcome } & SlackHolderAnswer> {
  const { data: held } = await db().from("slack_installations").select("organisation_id, workspace_id").eq("team_id", got.teamId).is("revoked_at", null).limit(2);
  // The same team in another Organisation (or in the Installation's implicit one): its token is the one in use, so it is not revoked here.
  if ((held ?? []).some((h) => h.organisation_id !== org.id)) return { outcome: "elsewhere", ...(await holderFor(actor, got.teamId)) };
  const { data: mine } = await db().from("slack_installations").select("team_id, workspace_id").eq("organisation_id", org.id).is("revoked_at", null).limit(2);
  if ((mine?.length ?? 0) > 1) return { outcome: "failed" };
  let outcome: SlackInstallOutcome = "enabled";
  if (mine?.length === 1 && mine[0].team_id !== got.teamId) {
    // Another team of this Organisation is connected: this token is a new one, revoked so none is left working with nowhere to be used.
    try { await callSlack("auth.revoke", {}, got.token); } catch (e) { if (!(e instanceof SlackError)) throw e; }
    return { outcome: "other_team" };
  }
  if (mine?.length === 1 && (await slackUsedHere(actor.workspaceId)) && (await isOrganisationAdmin(actor.personId, org.id))) {
    // Connected again by an Organisation Admin from a Workspace that already uses Slack (from another it only switches Slack on): the new token and scopes replace the stored ones (sealed under the
    // Organisation); each Workspace's switch stays as its Admin set it. The old token is revoked where it still works.
    const old = await slackInstallBot(org.id).catch(() => null);
    const { error } = await db().from("slack_installations").update({
      bot_token: sealSecret(got.token, slackOrganisationContext(org.id)), token_sealed_by: "organisation", scopes: got.scope,
      app_id: got.appId, bot_user_id: got.botUserId, team_name: got.teamName,
    }).eq("organisation_id", org.id).is("revoked_at", null);
    if (error) return { outcome: "failed" };
    if (old && old.token !== got.token) { try { await callSlack("auth.revoke", {}, old.token); } catch (e) { if (!(e instanceof SlackError)) throw e; } }
    return { outcome: "connected" };
  }
  if (!mine?.length) {
    const row = {
      workspace_id: actor.workspaceId, organisation_id: org.id, team_id: got.teamId, team_name: got.teamName, app_id: got.appId, bot_user_id: got.botUserId,
      bot_token: sealSecret(got.token, slackOrganisationContext(org.id)), token_sealed_by: "organisation", scopes: got.scope,
      installed_by: actor.personId, installed_at: new Date().toISOString(), revoked_at: null,
    };
    const { error } = await db().from("slack_installations").upsert(row, { onConflict: "workspace_id" });
    if (error?.code === "23505") return { outcome: "elsewhere", ...(await holderFor(actor, got.teamId)) };
    if (error) return { outcome: "failed" };
    outcome = "connected";
    await auditOrganisation(org.id, "slack.connected", { slack_team: got.teamName });
    track(actor, "connector_connected", { kind: "slack" });
  }
  // The Workspace the Admin connected from uses it from now on; the Organisation's others switch it on themselves.
  await db().from("workspaces").update({ slack_used_at: new Date().toISOString() }).eq("id", actor.workspaceId).is("slack_used_at", null);
  if (outcome === "enabled") await audit(actor, { kind: "slack.enabled", object: { type: "workspace", id: actor.workspaceId }, details: { slack_team: got.teamName } });
  return { outcome };
}

/** An Organisation action goes into the Audit Log of each of its Workspaces, by "An Organisation Admin" (it has no log of its own). */
async function auditOrganisation(organisationId: string, kind: "slack.connected" | "slack.disconnected", details?: { slack_team: string }): Promise<void> {
  const { data: ws } = await db().from("workspaces").select("id").eq("organisation_id", organisationId);
  for (const w of ws ?? []) await recordAudit(w.id as string, null, { kind, object: { type: "workspace", id: w.id as string }, ...(details ? { details } : {}) }, "An Organisation Admin");
}

/** Revokes a bot token at Slack. Already revoked, or Slack unreachable: Ziffr stops using it either way, so a SlackError is not thrown. */
async function revokeAtSlack(token: string): Promise<void> {
  try { await callSlack("auth.revoke", {}, token); } catch (e) { if (!(e instanceof SlackError)) throw e; }
}

/** The account links of a team a self-hosted Workspace has left. */
async function forgetSlackAccountLinksOfWorkspace(workspaceId: string, teamId: string): Promise<void> {
  const org = await organisationOfSlackWorkspace(workspaceId);
  if (org) await forgetSlackAccountLinks(org.id, teamId);
}

/** Disconnects Slack. Self-hosted: an Owner or Admin disconnects their Workspace's own. Hosted: only an Organisation Admin,
 * and it ends Slack for every Workspace of the Organisation (the install is theirs together): the token is revoked at
 * Slack where it still works, nothing is sent or taken any more, every Workspace's switch goes off and who was found on
 * Slack is forgotten, also the account links. */
export async function disconnectSlack(actor: Actor): Promise<void> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  const org = await mayConnect(actor);
  // A token that cannot be opened any more (its Key is gone) is not revoked at Slack, but Ziffr stops using it all the same.
  const bot = org ? await slackInstallBot(org.id).catch(() => null) : await slackBot(actor.workspaceId).catch(() => null);
  if (bot) await revokeAtSlack(bot.token);
  if (!org) {
    // The installation is revoked last, so a disconnect that failed on the links can be made again.
    const { data: live, error: unread } = await db().from("slack_installations").select("team_id, organisation_id").eq("workspace_id", actor.workspaceId).is("revoked_at", null);
    const { error: kept } = await db().from("slack_links").delete().eq("workspace_id", actor.workspaceId);
    if (unread || kept) throw new Error("Slack could not be disconnected.");
    for (const e of live ?? []) await forgetSlackAccountLinks(e.organisation_id as string, e.team_id as string);
    const { error: unrevoked } = await db().from("slack_installations").update({ revoked_at: new Date().toISOString() }).eq("workspace_id", actor.workspaceId).is("revoked_at", null);
    if (unrevoked) throw new Error("Slack could not be disconnected.");
    // Once more: a connection made while the install still stood may have written links again.
    const { error: again } = await db().from("slack_links").delete().eq("workspace_id", actor.workspaceId);
    if (again) throw new Error("Slack could not be disconnected.");
    for (const e of live ?? []) await forgetSlackAccountLinks(e.organisation_id as string, e.team_id as string);
    await db().from("workspaces").update({ slack_used_at: null }).eq("id", actor.workspaceId);
    if (bot) await audit(actor, { kind: "slack.disconnected", object: { type: "workspace", id: actor.workspaceId } });
    return;
  }
  await endOrganisationSlack(org.id);
  if (bot) await auditOrganisation(org.id, "slack.disconnected");
}

/** Ends the Organisation's Slack in the database: the install revoked, every Workspace's switch off, the Workspaces' links and the account links forgotten. */
/** A Workspace that holds a hosted Organisation's Slack install is going away (closed or deleted): the install moves to
 * another open Workspace of the Organisation that uses Slack. Where there is none it is left in place and returned, for
 * endOrganisationSlackAfter to end once the Workspace is really gone. A move that fails throws and changes nothing. Null when the Workspace holds no such install. */
export async function handOverOrganisationSlack(workspaceId: string): Promise<{ organisationId: string; bot: SlackBot | null } | null> {
  const r = await handOverOrganisationSlackResult(workspaceId);
  return r.result === "left in place" ? r.held : null;
}

/** The same hand-over with its outcome told apart: "moved" (another Workspace holds it now), "left in place" (nobody else uses it:
 * `held` is for endOrganisationSlackAfter), "nothing held" (this Workspace holds no active install of the Organisation) or "not applicable"
 * (no hosted Organisation). Any failed lookup throws, so nothing is ended or revoked on an error. */
export async function handOverOrganisationSlackResult(workspaceId: string): Promise<
  { result: "moved" | "nothing held" | "not applicable" } | { result: "left in place"; held: { organisationId: string; bot: SlackBot | null } }> {
  const org = await organisationOfSlackWorkspace(workspaceId);
  if (!org || org.implicit) return { result: "not applicable" };
  const { data: held, error: heldError } = await db().from("slack_installations").select("workspace_id").eq("workspace_id", workspaceId).eq("organisation_id", org.id).is("revoked_at", null).maybeSingle();
  if (heldError) throw new Error("The Organisation's Slack install could not be read.");
  if (!held) return { result: "nothing held" };
  // Practice Workspaces never take it over: they are about to go, and have no Slack.
  const { data: next, error: nextError } = await db().from("workspaces").select("id").eq("organisation_id", org.id).neq("id", workspaceId).not("slack_used_at", "is", null).is("practice_for", null)
    .is("importing_at", null).is("closed_by_admin_at", null).is("trial_closed_at", null).is("closed_because", null).order("created_at").limit(1).maybeSingle();
  if (nextError) throw new Error("The Workspaces of the Organisation could not be read.");
  if (next) {
    // One step in the database: the target's old revoked rows go and the active install moves, or nothing happens.
    // Any failure throws, so the caller stops and nothing is ended: ending Slack is only for "no other Workspace uses it".
    const { error } = await db().rpc("move_slack_install", { p_from: workspaceId, p_to: next.id as string });
    if (error) throw new Error("The Organisation's Slack could not be moved to another Workspace.");
    return { result: "moved" };
  }
  return { result: "left in place", held: { organisationId: org.id, bot: await slackInstallBot(org.id).catch(() => null) } };
}

/** Ends what handOverOrganisationSlack left: the token revoked at Slack where it still works, the Organisation's Slack ended. */
export async function endOrganisationSlackAfter(held: { organisationId: string; bot: SlackBot | null } | null): Promise<void> {
  if (!held) return;
  if (held.bot) await revokeAtSlack(held.bot.token);
  await endOrganisationSlack(held.organisationId);
  if (held.bot) await auditOrganisation(held.organisationId, "slack.disconnected");
}

async function endOrganisationSlack(organisationId: string): Promise<void> {
  await db().from("slack_installations").update({ revoked_at: new Date().toISOString() }).eq("organisation_id", organisationId).is("revoked_at", null);
  const { data: ws } = await db().from("workspaces").select("id").eq("organisation_id", organisationId);
  const ids = (ws ?? []).map((w) => w.id as string);
  if (ids.length) {
    await db().from("workspaces").update({ slack_used_at: null }).in("id", ids);
    await db().from("slack_links").delete().in("workspace_id", ids);
  }
  await db().from("slack_account_links").delete().eq("organisation_id", organisationId);
}

/** A Workspace Owner or Admin switches Slack on for their Workspace ("Use Slack in this Workspace"). Where the Organisation is hosted it must hold a Slack team first (an Organisation Admin connected it); on a self-hosted Installation the Workspace connects its own, so there is nothing to switch. */
export async function useSlackHere(actor: Actor, on: boolean): Promise<void> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  mayManage(actor);
  const org = await organisationOfSlackWorkspace(actor.workspaceId);
  if (!org || org.implicit) throw new Forbidden("Connect Slack here instead: this Workspace's Slack is its own.");
  if (on) {
    await assertWayOpen(actor.workspaceId, "slack");
    const { data } = await db().from("slack_installations").select("team_name").eq("organisation_id", org.id).is("revoked_at", null).maybeSingle();
    if (!data) throw new Forbidden("Your Organisation has not connected Slack yet: ask an Organisation Admin.");
    await db().from("workspaces").update({ slack_used_at: new Date().toISOString() }).eq("id", actor.workspaceId).is("slack_used_at", null);
    await audit(actor, { kind: "slack.enabled", object: { type: "workspace", id: actor.workspaceId }, details: { slack_team: data.team_name } });
  } else {
    await db().from("workspaces").update({ slack_used_at: null }).eq("id", actor.workspaceId);
    // Who was found on Slack for this Workspace is forgotten; the person's account link stays, it is theirs.
    await db().from("slack_links").delete().eq("workspace_id", actor.workspaceId);
    await audit(actor, { kind: "slack.disabled", object: { type: "workspace", id: actor.workspaceId } });
  }
}

/** Whether Slack is set up, and the connected Slack workspace's name, for the Connections page. Never the token or the install row; a Guest gets no name. */
export async function slackConnection(actor: Actor): Promise<SlackConnectionView> {
  const org = await organisationOfSlackWorkspace(actor.workspaceId);
  const hosted = org && !org.implicit ? org : null;
  const guest = actor.role === "guest";
  const demo = actor.workspaceId === DEMO_WORKSPACE_ID;
  const canManage = (actor.role === "owner" || actor.role === "admin") && !demo;
  const { data } = hosted
    ? await db().from("slack_installations").select("team_name, installed_at, scopes").eq("organisation_id", hosted.id).is("revoked_at", null).maybeSingle()
    : await db().from("slack_installations").select("team_name, installed_at, scopes").eq("workspace_id", actor.workspaceId).is("revoked_at", null).maybeSingle();
  const team = data ? (guest ? { name: "", connectedAt: "", customizes: null, slashCommand: null } : { name: data.team_name as string, connectedAt: data.installed_at as string, customizes: canCustomize(data.scopes), slashCommand: String(data.scopes ?? "").split(",").map((x: string) => x.trim()).includes("commands") }) : null;
  let organisation: SlackOrganisationRow | null = null;
  // A Guest learns nothing of the Organisation: not its name, not how many Workspaces use Slack.
  if (hosted && !guest) {
    const usedHere = await slackUsedHere(actor.workspaceId);
    const { data: all } = await db().from("workspaces").select("id, name, slack_used_at").eq("organisation_id", hosted.id).is("importing_at", null).is("closed_by_admin_at", null);
    const using = (all ?? []).filter((w) => w.slack_used_at);
    const isAdmin = !demo && !guest && !actor.key && (await isOrganisationAdmin(actor.personId, hosted.id));
    // Names of the other Workspaces are the Organisation Admins' to see (they run it); everybody else only learns how many.
    organisation = { name: hosted.name, canConnect: isAdmin, usedHere, canSwitch: canManage && !actor.key, using: using.length, of: (all ?? []).length, usingNames: isAdmin ? using.map((w) => w.name as string) : null };
  }
  return { enabled: (await slackOn()) && !demo, canManage: hosted ? false : canManage, team, organisation };
}

async function isOrganisationAdmin(personId: string, organisationId: string): Promise<boolean> {
  const { data } = await db().from("organisation_admins").select("person_id").eq("organisation_id", organisationId).eq("person_id", personId).maybeSingle();
  return Boolean(data);
}

/** Whether a Workspace's Slack bot may be handed out at all: none for the demo, none while Slack is off, none for a
 * Practice Workspace (spec 0063) unless Slack is switched on there. Where a message would then go is compared by whoever sends it. */
export async function slackBotMayBeUsed(workspaceId: string): Promise<boolean> {
  return workspaceId !== DEMO_WORKSPACE_ID && (await slackOn()) && (await wayOpen(workspaceId, "slack"));
}

type InstallRow = { workspace_id: string; team_id: string; app_id: string; bot_user_id: string; bot_token: string; scopes: string | null; organisation_id: string; token_sealed_by: string };
const INSTALL_COLUMNS = "workspace_id, team_id, app_id, bot_user_id, bot_token, scopes, organisation_id, token_sealed_by";

/** Opens an installation's token (bound to the Workspace that installed it), sealing it again where it was sealed the old way. */
async function openInstall(data: InstallRow): Promise<SlackBot | null> {
  const workspaceId = data.workspace_id;
  let token: string | null;
  // A token already sealed again under the Organisation (spec 0112) is opened there, never with the Workspace Key.
  if (data.token_sealed_by === "organisation") token = openSecretRotating(data.bot_token, slackOrganisationContext(data.organisation_id))?.plain ?? null;
  // A Workspace whose key cannot be opened has no usable bot: nothing is sent, and nothing throws.
  else if (isSealed(data.bot_token)) token = await workspaceCipher(workspaceId).then((c) => c.open(tokenAt(workspaceId), data.bot_token), () => null);
  else {
    // Sealed before spec 0028 with ZIFFR_SECRETS_KEY (or its previous value): sealed again with the Workspace Key, so
    // it dies with the Workspace and the retiring key can go (spec 0009). Only if nobody changed it meanwhile.
    const opened = openSecretRotating(data.bot_token, sealContext(workspaceId));
    token = opened?.plain ?? null;
    if (opened) {
      // Sealing again is a favour: when the Workspace Key cannot be opened the token is still used as it is.
      const again = await sealToken(workspaceId, opened.plain).catch(() => data.bot_token as string);
      if (again !== data.bot_token && (isSealed(again) || opened.stale)) await db().from("slack_installations").update({ bot_token: again }).eq("workspace_id", workspaceId).eq("bot_token", data.bot_token);
    }
  }
  return token ? { workspaceId, teamId: data.team_id, appId: data.app_id, botUserId: data.bot_user_id, token, scopes: String(data.scopes ?? "") } : null;
}

/** The hosted Organisation's own bot (bound to the Workspace that installed it), whichever Workspaces use it. Core Slack code only. */
async function slackInstallBot(organisationId: string): Promise<SlackBot | null> {
  const { data } = await db().from("slack_installations").select(INSTALL_COLUMNS).eq("organisation_id", organisationId).is("revoked_at", null).maybeSingle();
  return data ? openInstall(data as InstallRow) : null;
}

/** The workspace's connected bot with its token, for the core's Slack code only. A Workspace of a hosted Organisation has
 * one only while it has switched Slack on ("Use Slack in this Workspace"); the bot is then the Organisation's, bound to this Workspace. */
export async function slackBot(workspaceId: string): Promise<SlackBot | null> {
  if (!(await slackBotMayBeUsed(workspaceId))) return null;
  // A Practice Workspace has no Slack (spec 0129): its messages stay in its Inbox.
  if (await isPracticeWorkspace(workspaceId)) return null;
  const org = await organisationOfSlackWorkspace(workspaceId);
  if (org && !org.implicit) {
    if (!(await slackUsedHere(workspaceId))) return null;
    const bot = await slackInstallBot(org.id);
    return bot ? { ...bot, workspaceId } : null;
  }
  const { data } = await db().from("slack_installations").select(INSTALL_COLUMNS).eq("workspace_id", workspaceId).is("revoked_at", null).maybeSingle();
  return data ? openInstall(data as InstallRow) : null;
}

/** Revokes at Slack, and drops, the install a Practice Workspace holds itself (spec 0129: a Practice Workspace has no Slack any more).
 * Only its own row: a token another Workspace still uses (the same team) is not revoked, that would cut the other off. A Slack that
 * refuses or is unreachable does not stop it. */
export async function revokePracticeSlack(workspaceId: string): Promise<void> {
  const { data, error } = await db().from("slack_installations").select(INSTALL_COLUMNS).eq("workspace_id", workspaceId).is("revoked_at", null).maybeSingle();
  // A lookup that fails stops everything without revoking: a token cut by mistake would cut other Workspaces off.
  if (error) throw new Error("The Slack install of a Nordwind Workspace could not be read.");
  if (!data) return;
  // A hosted Organisation's install is the Organisation's (it carries an organisation_id): another non-practice Workspace that
  // uses it takes it over, and it is revoked only where none does. Fail closed: any error throws, nothing is revoked or deleted.
  if ((data as InstallRow & { organisation_id?: string | null }).organisation_id || (data as InstallRow).token_sealed_by === "organisation") {
    const r = await handOverOrganisationSlackResult(workspaceId);
    // An implicit Organisation (self-hosted) owns nothing shared: that install is the Workspace's own and goes on below.
    if (r.result !== "not applicable") {
      if (r.result === "left in place") await endOrganisationSlackAfter(r.held);
      const { data: still, error: stillError } = await db().from("slack_installations").select("workspace_id").eq("workspace_id", workspaceId).is("revoked_at", null).limit(1);
      if (stillError || still?.length) throw new Error("The Slack install of a Nordwind Workspace is still held after the hand-over; it is kept.");
      return;
    }
  }
  const { data: shared, error: sharedError } = await db().from("slack_installations").select("workspace_id").eq("team_id", (data as InstallRow).team_id).is("revoked_at", null).neq("workspace_id", workspaceId).limit(1);
  if (sharedError) throw new Error("The Slack install of a Nordwind Workspace could not be checked.");
  if (!shared?.length) {
    const bot = await openInstall(data as InstallRow).catch(() => null);
    if (bot) await revokeAtSlack(bot.token);
  }
  await db().from("slack_installations").delete().eq("workspace_id", workspaceId);
}

/** The connected bot of a Slack workspace, found by Slack's team id (for events, which name the team). Bound to the
 * Workspace that installed it; a hosted Organisation's other Workspaces are found with slackWorkspacesOfBot. */
export async function slackBotOfTeam(teamId: string): Promise<SlackBot | null> {
  if (!/^[A-Z0-9]{3,24}$/.test(String(teamId))) return null;
  const { data } = await db().from("slack_installations").select(INSTALL_COLUMNS).eq("team_id", teamId).is("revoked_at", null).limit(1).maybeSingle();
  if (!data || !(await slackBotMayBeUsed(data.workspace_id))) return null;
  const bot = await openInstall(data as InstallRow);
  if (!bot) return null;
  // Every Workspace that uses this team (one, or a hosted Organisation's that switched Slack on): a Delivery or a link code is looked for among them.
  const workspaceIds = await slackWorkspacesOfBot(bot);
  return workspaceIds.length ? { ...bot, workspaceIds } : null;
}

/** The Workspaces that use a bot's Slack team right now: the one Workspace of a self-hosted install, or the hosted
 * Organisation's Workspaces that switched Slack on and may use it. Ids only. */
export async function slackWorkspacesOfBot(bot: SlackBot): Promise<string[]> {
  const org = await organisationOfSlackWorkspace(bot.workspaceId);
  const out: string[] = [];
  if (!org || org.implicit) out.push(bot.workspaceId);
  else {
    const { data } = await db().from("workspaces").select("id").eq("organisation_id", org.id).not("slack_used_at", "is", null);
    for (const w of data ?? []) if (await slackBotMayBeUsed(w.id as string)) out.push(w.id as string);
  }
  return out;
}

/** Ends a Slack workspace's connection because Slack said so: the app was removed, or its token revoked or refused. */
export async function slackConnectionEnded(teamId: string): Promise<void> {
  const { data } = await db().from("slack_installations").update({ revoked_at: new Date().toISOString() }).eq("team_id", String(teamId)).is("revoked_at", null).select("workspace_id, organisation_id, organisations!inner(implicit)");
  for (const row of data ?? []) {
    if ((row.organisations as unknown as { implicit: boolean } | null)?.implicit) {
      await db().from("slack_links").delete().eq("workspace_id", row.workspace_id);
      await forgetSlackAccountLinks(row.organisation_id as string, String(teamId));
    } else await endOrganisationSlack(row.organisation_id as string);
  }
}
