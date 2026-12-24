// Connecting Microsoft Teams (spec 0076, ticket #1508; GLOSSARY: Connection, Workspace, Workspace Role). An Owner or
// Admin downloads the Teams app file for their Teams administrator, makes a one-time code and sends `connect <code>`
// to the bot; the organisation the message names is then stored for the Workspace. One organisation may be connected
// to several Workspaces. The pages learn who connected and when, never the organisation's id.
import { assertNotMadeUp } from "./made-up-person";
import { createHash, randomBytes } from "node:crypto";
import { assertCan, Forbidden, type Actor } from "./actor";
import { audit } from "./audit-log";
import { db } from "./db";
import { track } from "./analytics";
import { refuseInDemo } from "./demo";
import { legalLinks } from "./legal-links";
import { assertMayLeave, heldBack, isPracticeWorkspace } from "./practice";
import { openNames } from "./sealed-columns";
import { settingsInEffect } from "./settings-in-effect";
import { DEMO_WORKSPACE_ID } from "./team";
import { TEAMS_NOT_CONNECTED } from "./teams-words";
import { teamsApp, teamsAppNow, teamsChatLink, teamsId, teamsOn, type TeamsApp } from "./teams-api";
import { trialEnded } from "./trials";
import { personBlockedIn } from "./user-block";
import { zipFile } from "./zip";

/** How long a code to connect works. */
export const TEAMS_CODE_MINUTES = 10;

/** The version of the app file. Raise it with every change to the manifest or the icons: Teams takes an upload as new
 * only then, and the Connections page tells administrators which version is current. */
export const TEAMS_APP_VERSION = "1.0.0";

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const hashOf = (code: string) => createHash("sha256").update(code).digest("hex");

/** Teams as the Connections page may show it to this person. `enabled` is false for everyone but an Owner or Admin of a
 * Workspace that may connect, and then nothing else is said. */
export type TeamsConnectionView = { enabled: boolean; appVersion: string; connection: { connectedBy: string | null; connectedAt: string } | null };

function mayManage(actor: Actor): void {
  assertCan(actor, "manage-members");
  refuseInDemo(actor);
}

/** Whether Teams is set up here and connected, for the Connections page. Nothing for a Guest or Member: only who may connect it. */
export async function teamsConnection(actor: Actor): Promise<TeamsConnectionView> {
  const hidden: TeamsConnectionView = { enabled: false, appVersion: TEAMS_APP_VERSION, connection: null };
  if ((actor.role !== "owner" && actor.role !== "admin") || actor.workspaceId === DEMO_WORKSPACE_ID) return hidden;
  if (!(await teamsOn()) || (await isPracticeWorkspace(actor.workspaceId))) return hidden;
  const { data, error } = await db().from("teams_connections").select("connected_by, connected_at").eq("workspace_id", actor.workspaceId).maybeSingle();
  if (error) throw new Error("The Teams connection could not be read.");
  if (!data) return { ...hidden, enabled: true };
  const { data: people } = data.connected_by ? await db().from("profiles").select("id, name").eq("id", data.connected_by) : { data: null };
  const [by] = await openNames(actor.workspaceId, people);
  return { ...hidden, enabled: true, connection: { connectedBy: (by?.name as string | undefined) ?? null, connectedAt: data.connected_at as string } };
}

/** Makes a one-time code for an Owner or Admin to send the bot. 16 characters of 32 kinds are 80 random bits; only the
 * hash is kept, and a new code ends the person's last one in this Workspace. */
export async function startTeamsConnect(actor: Actor): Promise<{ code: string; minutes: number; open: string }> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  mayManage(actor);
  const app = await teamsAppNow();
  if (!app) throw new Forbidden("Microsoft Teams is not set up here.");
  await assertMayLeave(actor.workspaceId, "teams", { setup: true });
  const bytes = randomBytes(10);
  let bits = 0, value = 0, code = "";
  for (const b of bytes) {
    value = ((value << 8) | b) & 0xffff; bits += 8;
    while (bits >= 5) { code += BASE32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  // An abandoned code leaves nothing behind for long.
  await db().from("teams_connect_codes").delete().lt("created_at", new Date(Date.now() - TEAMS_CODE_MINUTES * 60_000).toISOString());
  const { error } = await db().from("teams_connect_codes")
    .upsert({ code_hash: hashOf(code), workspace_id: actor.workspaceId, person_id: actor.personId, created_at: new Date().toISOString() }, { onConflict: "workspace_id,person_id" });
  if (error) throw new Error("The code could not be made.");
  return { code, minutes: TEAMS_CODE_MINUTES, open: teamsChatLink(app, `connect ${code}`) };
}

/** What became of a code sent to the bot. A refusal names the Workspace only so that the caller can ask whether it may
 * be answered; nothing of it goes to Teams. */
export type TeamsRedeemed =
  | { outcome: "connected"; workspaceId: string; personId: string; workspaceName: string }
  | { outcome: "refused"; workspaceId: string | null };

/** Connects the organisation to the Workspace a code was made in. For the core's receiving only: the code is the whole
 * proof, as the organisation comes from a body nobody signed. It works once and for ten minutes, and only while the
 * person who made it is still an Owner or Admin there, not blocked, and the Workspace may connect. */
export async function redeemTeamsCode(sent: string, tenantId: string): Promise<TeamsRedeemed> {
  const code = String(sent).toUpperCase();
  const refused = (workspaceId: string | null = null): TeamsRedeemed => ({ outcome: "refused", workspaceId });
  if (!/^[A-Z2-7]{16}$/.test(code) || !teamsId(tenantId)) return refused();
  // Taken and removed in one step: a code works once, even sent twice at the same moment.
  const taken = await db().from("teams_connect_codes").delete().eq("code_hash", hashOf(code)).select("workspace_id, person_id, created_at");
  if (taken.error) throw new Error("The code could not be read.");
  const c = taken.data?.[0];
  if (!c) return refused();
  const workspaceId = c.workspace_id as string;
  const personId = c.person_id as string;
  if (Date.now() - new Date(c.created_at as string).getTime() > TEAMS_CODE_MINUTES * 60_000) return refused(workspaceId);
  if (workspaceId === DEMO_WORKSPACE_ID || (await heldBack(workspaceId, "teams", { recipientId: personId })) || (await trialEnded(workspaceId)) || (await personBlockedIn(personId, workspaceId))) return refused(workspaceId);
  const member = await db().from("memberships").select("role").eq("workspace_id", workspaceId).eq("user_id", personId).maybeSingle();
  if (member.error) throw new Error("The membership could not be read.");
  const role = member.data?.role;
  if (role !== "owner" && role !== "admin") return refused(workspaceId);
  const workspace = await db().from("workspaces").select("name").eq("id", workspaceId).maybeSingle();
  if (workspace.error || !workspace.data) throw new Error("The Workspace could not be read.");
  // Accepted: a disconnect in the milliseconds between taking the code and this write does not stop it. It needs a
  // valid code sent at that very moment, and the page then shows the connection, where it can be ended again.
  const { error } = await db().from("teams_connections").upsert(
    { workspace_id: workspaceId, tenant_id: tenantId.toLowerCase(), connected_by: personId, connected_at: new Date().toISOString() },
    { onConflict: "workspace_id" },
  );
  if (error) throw new Error("Teams could not be connected.");
  await audit({ workspaceId, personId, role }, { kind: "teams.connected", object: { type: "workspace", id: workspaceId } });
  track({ personId, workspaceId }, "connector_connected", { kind: "teams" });
  return { outcome: "connected", workspaceId, personId, workspaceName: workspace.data.name as string };
}

/** Disconnects the Workspace's Teams organisation for an Owner or Admin, and ends the codes waiting there. It works
 * also while Teams is switched off for the Installation. */
export async function disconnectTeams(actor: Actor): Promise<void> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  mayManage(actor);
  if (await endTeamsConnection(actor.workspaceId)) await audit(actor, { kind: "teams.disconnected", object: { type: "workspace", id: actor.workspaceId } });
}

/** Forgets a Workspace's connection and waiting codes, for the core only (disconnecting, a trial that ends), and fails
 * what waits to go by Teams. Whether there was a connection. */
export async function endTeamsConnection(workspaceId: string): Promise<boolean> {
  // The codes first: none of them can connect again once the connection is gone.
  const codes = await db().from("teams_connect_codes").delete().eq("workspace_id", workspaceId);
  const gone = await db().from("teams_connections").delete().eq("workspace_id", workspaceId).select("workspace_id");
  if (codes.error || gone.error) throw new Error("Teams could not be disconnected.");
  const waiting = await db().from("deliveries").update({ mail_state: "failed", last_error: TEAMS_NOT_CONNECTED })
    .eq("workspace_id", workspaceId).eq("connector", "teams").eq("mail_state", "queued");
  if (waiting.error) throw new Error("The waiting Teams messages could not be stopped.");
  return gone.data.length > 0;
}

/** The two pictures of the app file: brand files `ziffr-teams-color.png` and `ziffr-teams-outline.png`. */
export type TeamsIcons = { color: Buffer; outline: Buffer };

/** The app's manifest (schema 1.19): the Installation's bot in private chats only, with no further permissions. The
 * same for every Workspace; it names the Installation by its address, and its legal pages where it publishes some. */
export function teamsManifest(app: Pick<TeamsApp, "appId">, siteUrl: string, env: Record<string, string | undefined> = process.env) {
  const site = new URL(siteUrl);
  const home = site.href.replace(/\/+$/, "");
  const legal = legalLinks(env);
  return {
    $schema: "https://developer.microsoft.com/json-schemas/teams/v1.19/MicrosoftTeams.schema.json",
    manifestVersion: "1.19",
    version: TEAMS_APP_VERSION,
    id: app.appId,
    developer: { name: site.host.slice(0, 32), websiteUrl: home, privacyUrl: legal?.privacy ?? home, termsOfUseUrl: legal?.terms ?? home },
    name: { short: "Ziffr", full: "Ziffr" },
    description: {
      short: "Connects your organisation to your numbers in Ziffr.",
      full: `Ziffr keeps the record of your numbers. This app is the bot of the Ziffr at ${site.host}: an Owner or Admin of a Workspace there connects your organisation by sending the bot a one-time code.`,
    },
    icons: { color: "color.png", outline: "outline.png" },
    accentColor: "#1F1917",
    bots: [{ botId: app.appId, scopes: ["personal"], supportsFiles: false, isNotificationOnly: false }],
  };
}

/** The Teams app file for an Owner or Admin to give their Teams administrator; null while the Installation offers no
 * Teams, and in a Practice Workspace. It holds nothing of the Workspace or the person. */
export async function teamsAppFile(actor: Actor, icons: TeamsIcons): Promise<Buffer | null> {
  mayManage(actor);
  const settings = await settingsInEffect();
  const app = teamsApp(settings);
  if (!app || (await isPracticeWorkspace(actor.workspaceId))) return null;
  const manifest = teamsManifest(app, String(settings.ZIFFR_SITE_URL));
  return zipFile([
    { name: "manifest.json", data: Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`) },
    { name: "color.png", data: icons.color },
    { name: "outline.png", data: icons.outline },
  ], new Date());
}
