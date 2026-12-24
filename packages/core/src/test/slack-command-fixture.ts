// Test fixture for the /workspace Slack command (spec 0112): a Slack team held by an Organisation of several
// Workspaces, and a person linked to it who is a member of the chosen ones.
import { randomUUID } from "node:crypto";
import { db } from "../db";
import { sealSecret, slackOrganisationContext } from "../secrets";
import { linkSlackAccount } from "../slack-organisation";
import { organisationIdOf, workspace } from "./db-fixtures";

const id = (p: string) => `${p}${randomUUID().replace(/[^0-9a-f]/g, "").slice(0, 9).toUpperCase()}`;

/** Makes `names.length` Workspaces of one Organisation with a Slack team; the person is a member of those at the `of` indexes. */
export async function slackCommandFixture(names: string[], of: number[], cleanups: (() => Promise<void>)[], link = true) {
  const first = await workspace(names[0]); cleanups.push(first.cleanup);
  const org = await organisationIdOf(first.id);
  const ids = [first.id];
  for (const name of names.slice(1)) {
    const wid = randomUUID();
    await db().from("workspaces").insert({ id: wid, name, organisation_id: org }).throwOnError();
    cleanups.push(async () => { await db().from("workspaces").delete().eq("id", wid); });
    ids.push(wid);
  }
  // Each Workspace of a hosted Organisation switches Slack on for itself (spec 0112): only those are offered by /workspace.
  await db().from("workspaces").update({ slack_used_at: new Date().toISOString() }).in("id", ids).throwOnError();
  const team = id("T");
  await db().from("slack_installations").insert({ workspace_id: first.id, team_id: team, team_name: "Acme", app_id: "A0TEST1", bot_user_id: "UBOT123", bot_token: sealSecret(`xoxb-${"x".repeat(30)}`, slackOrganisationContext(org)), token_sealed_by: "organisation" }).throwOnError();
  cleanups.push(async () => { await db().from("slack_installations").delete().eq("workspace_id", first.id); });
  const ann = await first.person("member");
  await db().from("memberships").delete().eq("user_id", ann);
  for (const i of of) await db().from("memberships").insert({ workspace_id: ids[i], user_id: ann, role: "member" }).throwOnError();
  const user = id("U");
  if (link) await linkSlackAccount({ personId: ann, workspaceId: ids[of[0]], role: "member" }, { organisationId: org, teamId: team, slackUserId: user, matchedBy: "code" });
  const form = (text: string, over: Record<string, string> = {}) => new URLSearchParams({ command: "/workspace", text, team_id: team, user_id: user, channel_id: id("D"), api_app_id: "A0TEST1", ...over });
  return { ids, team, ann, user, form, newId: id, first };
}
