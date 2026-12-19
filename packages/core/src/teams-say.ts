// What the Teams bot says back to the account that wrote (spec 0076, ticket #1511; spec 0077, ticket #1553; GLOSSARY:
// Connector): a message to a conversation at the service address the request's token names, never one the body names,
// and the count that keeps notices about refusals few. Whether a Workspace holds a message back is asked by the caller.
import { createHash } from "node:crypto";
import { db } from "./db";
import { sendTeamsActivity, teamsAppNow } from "./teams-api";
import type { TeamsRequest } from "./teams-inbound";

/** Who wrote, as the body names them: checked against what Ziffr keeps before anything is made of it. */
export type TeamsFrom = { tenantId: string; conversationId: string; userId: string };

/** How often a minute one account is told why nothing was taken. */
export const TEAMS_HINTS_PER_MINUTE = 10;

/** One activity to a conversation, at the token's service address; nothing while Teams is off. */
export async function sendTeams(request: TeamsRequest, conversationId: string, activity: Record<string, unknown>): Promise<void> {
  const app = await teamsAppNow();
  if (app) await sendTeamsActivity(app, { serviceUrl: request.serviceUrl, conversationId }, activity);
}

/** The same, and the id Teams gave the activity (null where it gave none or nothing was sent): a Chat Proposal is tied to the card that holds its buttons. */
export async function sendTeamsWithId(request: TeamsRequest, conversationId: string, activity: Record<string, unknown>): Promise<string | null> {
  const app = await teamsAppNow();
  return app ? (await sendTeamsActivity(app, { serviceUrl: request.serviceUrl, conversationId }, activity)).id : null;
}

/** A message of plain words, never read as formatting. */
export const teamsWords = (text: string) => ({ type: "message", textFormat: "plain", text });

/** Counts a notice for the account against this claimed activity, on a hash of its ids, and says whether it has had
 * its share for the minute. Where the count cannot be read, it has. */
export async function teamsToldEnough(activityKey: string, from: TeamsFrom): Promise<boolean> {
  const account = createHash("sha256").update(JSON.stringify([from.tenantId, from.userId])).digest("hex");
  const { error } = await db().from("teams_activities").update({ account_key: account }).eq("activity_key", activityKey);
  if (error) throw new Error("The Teams activity could not be counted.");
  const { count, error: unread } = await db().from("teams_activities").select("activity_key", { count: "exact", head: true })
    .eq("account_key", account).gt("received_at", new Date(Date.now() - 60_000).toISOString());
  return Boolean(unread) || count === null || count > TEAMS_HINTS_PER_MINUTE;
}
