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

/** Writes the account link for a link just kept in a Workspace (keep_slack_account_link: nothing when that link has
 * been disconnected meanwhile). A code the person sent outweighs any match by address and, being the newer proof, an
 * older code of someone else; a match by address takes nothing from anyone and never replaces the person's own code
 * link. A code is tried once more where another connection got in the way. Returns the person who lost the Slack user,
 * if anyone did. */
export async function keepSlackAccountLink(
  workspaceId: string,
  link: { personId: string; teamId: string; slackUserId: string; matchedBy: "email" | "code"; email: string | null },
): Promise<string | null> {
  const keep = () => db().rpc("keep_slack_account_link", { p_workspace: workspaceId, p_person: link.personId, p_team: link.teamId, p_slack_user: link.slackUserId, p_matched_by: link.matchedBy, p_email: link.email });
  let { data, error } = await keep();
  // A deadlock or the same Slack user taken at the same moment: the second try runs after the other one is done.
  if (link.matchedBy === "code" && (error?.code === "40P01" || error?.code === "23505")) ({ data, error } = await keep());
  // Someone else holds that Slack user, or the person stopped matches by address: the account link stays as it is.
  if (error && !(link.matchedBy === "email" && (error.code === "23505" || error.code === STOPPED))) throw new Error("The Slack account link could not be kept.");
  return (data as string | null | undefined) ?? null;
}

/** The Workspace to tell a person from that they lost a Slack user: one of the Organisation where they are a member,
 * never one they are not in (its name is in the notice). One where they are linked to that Slack user comes first,
 * then `workspaceId`. Null where they are a member of none. */
export async function workspaceToTellLoser(workspaceId: string, personId: string, teamId: string, slackUserId: string): Promise<string | null> {
  const organisationId = await organisationOf(workspaceId);
  if (!organisationId) return null;
  const [{ data: memberships, error }, { data: links }] = await Promise.all([
    db().from("memberships").select("workspace_id, workspaces!inner(organisation_id)").eq("user_id", personId).eq("workspaces.organisation_id", organisationId).order("workspace_id"),
    db().from("slack_links").select("workspace_id").eq("person_id", personId).eq("team_id", teamId).eq("slack_user_id", slackUserId),
  ]);
  if (error) return null;
  const mine = (memberships ?? []).map((m) => m.workspace_id as string);
  const linked = new Set((links ?? []).map((l) => l.workspace_id as string));
  return mine.find((w) => linked.has(w)) ?? (mine.includes(workspaceId) ? workspaceId : mine[0] ?? null);
}

/** Forgets a person's address-found account link once no Workspace of the Organisation has them linked on that team. */
export async function dropSlackAccountMatch(workspaceId: string, personId: string, teamId: string): Promise<void> {
  const organisationId = await organisationOf(workspaceId);
  if (!organisationId) return;
  const { data: still, error } = await db().from("slack_links").select("person_id, workspaces!inner(organisation_id)").eq("person_id", personId).eq("team_id", teamId).eq("workspaces.organisation_id", organisationId).limit(1);
  if (error) throw new Error("The Slack account link could not be forgotten.");
  if (still?.length) return;
  const gone = await db().from("slack_account_links").delete().eq("organisation_id", organisationId).eq("team_id", teamId).eq("person_id", personId).eq("matched_by", "email");
  if (gone.error) throw new Error("The Slack account link could not be forgotten.");
}

/** Forgets every account link of a Slack team, when a self-hosted Workspace stops using that team. */
export async function forgetSlackAccountLinks(organisationId: string, teamId: string): Promise<void> {
  const { error } = await db().from("slack_account_links").delete().eq("organisation_id", organisationId).eq("team_id", teamId);
  if (error) throw new Error("The Slack account links could not be forgotten.");
}
