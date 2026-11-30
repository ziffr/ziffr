// What installing the Teams app told Ziffr (spec 0076, ticket #1508; GLOSSARY: Connector): the organisation, the
// person's Teams id, their private conversation with the bot and the service address the request's token named.
// Nothing else, of no Workspace, and no loader returns it. Removing the app deletes it (and the links made over it),
// once Microsoft confirms the app is gone; while no Workspace is connected to the organisation it is kept at most 90
// days.
// Security: the body of a request is not signed, so neither event is proof of anything. An install only says whom
// Microsoft may be asked about, and a removal deletes only what Microsoft no longer names.
import { db } from "./db";
import { teamsActivitiesUrl, teamsAppNow, TeamsError, teamsMember, teamsMemberUrl } from "./teams-api";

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

/** The account ids one table keeps for a conversation. */
async function accountsKept(table: "teams_links" | "teams_link_codes" | "teams_installs", tenantId: string, conversationId: string): Promise<string[]> {
  const { data, error } = await db().from(table).select("teams_user_id").eq("tenant_id", tenantId).eq("conversation_id", conversationId);
  if (error) throw new Error("The Teams install could not be read.");
  return data.map((row) => row.teams_user_id as string);
}

/** Takes a removal event: deletes what was kept of the install, and with it who was linked over that conversation and
 * what waited to be confirmed from it, only once Microsoft no longer names the person there. The event only says which
 * conversation to ask about, at the service address the request's token named. Microsoft is asked about the accounts it
 * confirmed itself, those of the links and waiting confirmations, and never then about the id the install keeps, which
 * any later event could have written; only where there is neither is it asked about that one. While it names any of
 * them, nothing is deleted. Found by the conversation, as whoever removes an app need not be the person who had it.
 * Throws a TeamsError when Microsoft could not be asked, so that the event is taken again. */
export async function forgetTeamsInstall(removed: { tenantId: string; conversationId: string; serviceUrl: string }): Promise<void> {
  const { tenantId, conversationId, serviceUrl } = removed;
  const confirmed = [...(await accountsKept("teams_links", tenantId, conversationId)), ...(await accountsKept("teams_link_codes", tenantId, conversationId))];
  const asked = [...new Set(confirmed.length ? confirmed : await accountsKept("teams_installs", tenantId, conversationId))];
  if (!asked.length) return;
  const app = await teamsAppNow();
  if (!app) throw new TeamsError("off");
  for (const userId of asked) {
    const about = { serviceUrl, conversationId, userId };
    // An address Ziffr would not ask at gets no answer from Microsoft, so nothing follows from it.
    if (!teamsMemberUrl(about) || (await teamsMember(app, about))) return;
  }
  // Only the accounts asked about go: a link made while Microsoft was answering stays.
  if (confirmed.length) {
    for (const table of ["teams_link_codes", "teams_links"] as const) {
      const gone = await db().from(table).delete().eq("tenant_id", tenantId).eq("conversation_id", conversationId).in("teams_user_id", asked);
      if (gone.error) throw new Error("The Teams link could not be deleted.");
    }
  }
  const { error } = await db().from("teams_installs").delete().eq("tenant_id", tenantId).eq("conversation_id", conversationId);
  if (error) throw new Error("The Teams install could not be deleted.");
}

/** Deletes the installs older than 90 days of organisations no Workspace is connected to, for the job. It runs
 * whether Teams is on or off. */
export async function pruneTeamsInstalls(now = Date.now()): Promise<void> {
  const before = new Date(now - TEAMS_INSTALLS_KEPT_DAYS * 86_400_000).toISOString();
  const { error } = await db().rpc("prune_teams_installs", { p_before: before });
  if (error) console.error(`Teams: old installs could not be deleted (${error.code ?? "error"})`);
}
