// Keeps the account link (slack_account_links: what /workspace and /ziffr ask who a Slack user is) in step with the
// per-Workspace links that connecting writes (slack_links), for the Organisation that holds the Slack team (spec 0112;
// GLOSSARY: Chat Connection, Organisation). Internal to the core: every caller has already decided who may link or
// unlink, from Slack's signed event, a proven address or an Owner's disconnect. A Contact has no account link.
import { db } from "./db";

/** The database refuses an address match for a person who disconnected their own account (trigger, SQLSTATE ZF001). */
const STOPPED = "ZF001";

async function organisationOf(workspaceId: string): Promise<string | null> {
  const { data, error } = await db().from("workspaces").select("organisation_id").eq("id", workspaceId).maybeSingle();
  if (error) throw new Error("The Slack account link could not be kept.");
  return (data?.organisation_id as string | null | undefined) ?? null;
}

/** Writes the account link for a link just kept in a Workspace. A code the person sent outweighs any match by address
 * and, being the newer proof, an older code of someone else; a match by address takes nothing from anyone and never
 * replaces the person's own code link. Returns the person who lost the Slack user, if anyone did. */
export async function keepSlackAccountLink(
  workspaceId: string,
  link: { personId: string; teamId: string; slackUserId: string; matchedBy: "email" | "code"; email: string | null },
): Promise<string | null> {
  const organisationId = await organisationOf(workspaceId);
  if (!organisationId) return null;
  const [{ data: member }, { data: held }, { data: mine }] = await Promise.all([
    db().from("memberships").select("user_id").eq("workspace_id", workspaceId).eq("user_id", link.personId).maybeSingle(),
    db().from("slack_installations").select("team_id").eq("organisation_id", organisationId).eq("team_id", link.teamId).is("revoked_at", null).limit(1),
    db().from("slack_account_links").select("matched_by").eq("organisation_id", organisationId).eq("team_id", link.teamId).eq("person_id", link.personId).maybeSingle(),
  ]);
  if (!member || !held?.length || (link.matchedBy === "email" && mine?.matched_by === "code")) return null;
  const row = { organisation_id: organisationId, person_id: link.personId, team_id: link.teamId, slack_user_id: link.slackUserId, matched_by: link.matchedBy, email: link.email, linked_at: new Date().toISOString() };
  const write = () => db().from("slack_account_links").upsert(row, { onConflict: "organisation_id,person_id,team_id" });
  let { error } = await write();
  let lost: string | null = null;
  if (error?.code === "23505" && link.matchedBy === "code") {
    const { data: dropped } = await db().from("slack_account_links").delete().eq("organisation_id", organisationId).eq("team_id", link.teamId).eq("slack_user_id", link.slackUserId).neq("person_id", link.personId).select("person_id");
    lost = (dropped?.[0]?.person_id as string | undefined) ?? null;
    ({ error } = await write());
  }
  // Someone else holds that Slack user, or the person stopped matches by address: the account link stays as it is.
  if (error && !(link.matchedBy === "email" && (error.code === "23505" || error.code === STOPPED))) throw new Error("The Slack account link could not be kept.");
  return lost;
}

/** Forgets a person's address-found account link once no Workspace of the Organisation has them linked on that team. */
export async function dropSlackAccountMatch(workspaceId: string, personId: string, teamId: string): Promise<void> {
  const organisationId = await organisationOf(workspaceId);
  if (!organisationId) return;
  const { data: still, error } = await db().from("slack_links").select("person_id, workspaces!inner(organisation_id)").eq("person_id", personId).eq("team_id", teamId).eq("workspaces.organisation_id", organisationId).limit(1);
  if (error || still?.length) return;
  await db().from("slack_account_links").delete().eq("organisation_id", organisationId).eq("team_id", teamId).eq("person_id", personId).eq("matched_by", "email");
}

/** Forgets every account link of a Slack team, when a self-hosted Workspace stops using that team. */
export async function forgetSlackAccountLinks(organisationId: string, teamId: string): Promise<void> {
  await db().from("slack_account_links").delete().eq("organisation_id", organisationId).eq("team_id", teamId);
}
