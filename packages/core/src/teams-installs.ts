// What installing the Teams app told Ziffr (spec 0076, ticket #1508; GLOSSARY: Connection): the organisation, the
// person's Teams id, their private conversation with the bot and the service address the request's token named.
// Nothing else, of no Workspace, and no loader returns it. Removing the app deletes it (and the links made over it),
// once Microsoft confirms the app is gone; while no Workspace is connected to the organisation it is kept at most 90
// days.
// Security: the body of a request is not signed, so neither event is proof of anything. An install only says whom
// Microsoft may be asked about, and a removal deletes only what Microsoft no longer names.
import { db } from "./db";
import { teamsActivitiesUrl, teamsAppNow, TeamsError, teamsMemberGone } from "./teams-api";

/** How long an install is kept while no Workspace is connected to its organisation. */
export const TEAMS_INSTALLS_KEPT_DAYS = 90;

/** Keeps an install. The service address must be the token's, and one Ziffr would send to. Whether it is new. */
export async function keepTeamsInstall(install: { tenantId: string; conversationId: string; userId: string; serviceUrl: string }): Promise<boolean> {
  if (!teamsActivitiesUrl({ serviceUrl: install.serviceUrl, conversationId: install.conversationId })) return false;
  const row = {
    tenant_id: install.tenantId, conversation_id: install.conversationId, teams_user_id: install.userId,
    service_url: install.serviceUrl, kept_from: new Date().toISOString(),
  };
  // Inserted first, so of two events at the same moment only one finds the install new.
  const added = await db().from("teams_installs").insert(row);
  if (!added.error) return true;
  const { error } = await db().from("teams_installs").upsert(row, { onConflict: "tenant_id,conversation_id" });
  if (error) throw new Error("The Teams install could not be kept.");
  return false;
}

/** An account one table keeps for a conversation, and the service address kept with it. */
type Kept = { userId: string; serviceUrl: string };

async function accountsKept(table: "teams_links" | "teams_link_codes" | "teams_installs", tenantId: string, conversationId: string): Promise<Kept[]> {
  const { data, error } = await db().from(table).select("teams_user_id, service_url").eq("tenant_id", tenantId).eq("conversation_id", conversationId);
  if (error) throw new Error("The Teams install could not be read.");
  return data.map((row) => ({ userId: row.teams_user_id as string, serviceUrl: row.service_url as string }));
}

/** Takes a removal event: deletes what was kept of the install, and with it who was linked over that conversation and
 * what waited to be confirmed from it, only once Microsoft says the person is not there. The event only says which
 * conversation to ask about. Microsoft is asked about the accounts it confirmed itself, those of the links and waiting
 * confirmations, at the service address kept with each, never the one this request names; the id the install keeps,
 * which any later event could have written, is asked about only where there is neither. Unless it answers 403 or 404
 * for every one of them, nothing is deleted. Found by the conversation, as whoever removes an app need not be the
 * person who had it. Throws a TeamsError when Microsoft could not be asked, so that the event is taken again. */
export async function forgetTeamsInstall(removed: { tenantId: string; conversationId: string }): Promise<void> {
  const { tenantId, conversationId } = removed;
  const confirmed = [...(await accountsKept("teams_links", tenantId, conversationId)), ...(await accountsKept("teams_link_codes", tenantId, conversationId))];
  const kept = confirmed.length ? confirmed : await accountsKept("teams_installs", tenantId, conversationId);
  if (!kept.length) return;
  const app = await teamsAppNow();
  if (!app) throw new TeamsError("off");
  // Several Workspaces may keep the same account: it is asked about once.
  for (const about of new Map(kept.map((k) => [JSON.stringify([k.userId, k.serviceUrl]), k])).values()) {
    if (!(await teamsMemberGone(app, { ...about, conversationId }))) return;
  }
  const asked = [...new Set(kept.map((k) => k.userId))];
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
