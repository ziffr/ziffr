// What installing the Teams app told Ziffr (spec 0076, ticket #1508; GLOSSARY: Connector): the organisation, the
// person's Teams id, their private conversation with the bot and the service address the request's token named.
// Nothing else, of no Workspace, and no loader returns it. Removing the app deletes it (and the links made over it); while no Workspace is
// connected to the organisation it is kept at most 90 days.
import { db } from "./db";
import { teamsActivitiesUrl } from "./teams-api";

/** How long an install is kept while no Workspace is connected to its organisation. */
export const TEAMS_INSTALLS_KEPT_DAYS = 90;

/** Keeps an install. The service address must be the token's, and one Ziffr would send to. */
export async function keepTeamsInstall(install: { tenantId: string; conversationId: string; userId: string; serviceUrl: string }): Promise<void> {
  if (!teamsActivitiesUrl({ serviceUrl: install.serviceUrl, conversationId: install.conversationId })) return;
  const { error } = await db().from("teams_installs").upsert({
    tenant_id: install.tenantId, conversation_id: install.conversationId, teams_user_id: install.userId,
    service_url: install.serviceUrl, kept_from: new Date().toISOString(),
  }, { onConflict: "tenant_id,conversation_id" });
  if (error) throw new Error("The Teams install could not be kept.");
}

/** Deletes what was kept of an install, and with it who was linked over that conversation and what waited to be
 * confirmed from it. It is found by the conversation, as whoever removes an app need not be the person who had it. */
export async function forgetTeamsInstall(install: { tenantId: string; conversationId: string }): Promise<void> {
  for (const table of ["teams_link_codes", "teams_links"] as const) {
    const gone = await db().from(table).delete().eq("tenant_id", install.tenantId).eq("conversation_id", install.conversationId);
    if (gone.error) throw new Error("The Teams link could not be deleted.");
  }
  const { error } = await db().from("teams_installs").delete().eq("tenant_id", install.tenantId).eq("conversation_id", install.conversationId);
  if (error) throw new Error("The Teams install could not be deleted.");
}

/** Deletes the installs older than 90 days of organisations no Workspace is connected to, for the job. It runs
 * whether Teams is on or off. */
export async function pruneTeamsInstalls(now = Date.now()): Promise<void> {
  const before = new Date(now - TEAMS_INSTALLS_KEPT_DAYS * 86_400_000).toISOString();
  const { error } = await db().rpc("prune_teams_installs", { p_before: before });
  if (error) console.error(`Teams: old installs could not be deleted (${error.code ?? "error"})`);
}
