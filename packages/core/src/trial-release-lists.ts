// Release Lists in a Trial Workspace (GLOSSARY: Trial Workspace, Trial Limit, Release List, Recipient, Feature Access):
// while a trial runs it has the feature with only the Trial Limit's number of Recipients; once it has ended nothing of it is
// sent, and nothing is deleted. Release mail counts against the trial's daily limits. Reads only the Workspace's trial
// dates and whether its Organisation pays: no content. Server only.
import { db } from "./db";
import type { FeatureAccess } from "./feature-access";
import { organisationHasPaidPlan } from "./paid-plan";
import { trialLimitsInEffect } from "./trial-limits-in-effect";

/** What a Trial Workspace may use of a Release List key, Own PowerPoint, the paid Analyses, Analysis Recipes or Promotion, or null when the usual rules of Feature Access decide: the key is
 * none of those, the Workspace is no trial (or a Practice Workspace), or its Organisation has a paid plan. */
export async function trialReleaseListAccess(workspaceId: string, key: string, now: Date): Promise<FeatureAccess | null> {
  if (key !== "release_lists" && key !== "release_list_recipients" && key !== "own_powerpoint" && key !== "analyses_paid" && key !== "analyses_basic" && key !== "analysis_recipes" && key !== "promotion") return null;
  const { data, error } = await db().from("workspaces").select("trial_ends_at, practice_for, organisation_id").eq("id", workspaceId).maybeSingle();
  if (error) throw new Error("Feature access could not be read.");
  if (!data?.trial_ends_at || data.practice_for != null) return null;
  if (await organisationHasPaidPlan(data.organisation_id as string)) return null;
  const endsAt = data.trial_ends_at as string;
  const running = new Date(endsAt).getTime() > now.getTime();
  // An Own PowerPoint (spec 0118), the paid Analyses and Recipes (spec 0116: a Trial shows the real product) and Promotion (spec 0136) are on for as long as the trial runs; no Trial Limit counts it.
  if (key === "own_powerpoint" || key === "analyses_paid" || key === "analyses_basic" || key === "analysis_recipes" || key === "promotion") return { key, kind: "flag", value: running, source: "trial", endsAt, lapsed: !running };
  const recipients = running ? (await trialLimitsInEffect()).releaseRecipients : 0;
  const flag = key === "release_lists";
  return { key, kind: flag ? "flag" : "number", value: flag ? recipients > 0 : recipients, source: "trial", endsAt, lapsed: !running };
}

/** Takes the room for one mail of a Release List in its trial's daily limits, right before it is sent: true outside a trial,
 * false when the trial has ended or a limit is reached. An invitation of a Recipient also counts as an invitation email. */
export async function claimTrialReleaseMail(workspaceId: string, invitation: boolean): Promise<boolean> {
  // A paying Organisation is never held by trial limits, whatever its Workspace's trial dates still say.
  const { data: w, error: unread } = await db().from("workspaces").select("organisation_id").eq("id", workspaceId).maybeSingle();
  if (unread) throw new Error("The message could not be claimed for sending.");
  if (w?.organisation_id && (await organisationHasPaidPlan(w.organisation_id as string))) return true;
  const { data, error } = await db().rpc("claim_trial_release_mail", { p_workspace: workspaceId, p_invitation: invitation, p_per_day: (await trialLimitsInEffect()).messagesPerDay });
  if (error) throw new Error("The message could not be claimed for sending.");
  return data === true;
}
