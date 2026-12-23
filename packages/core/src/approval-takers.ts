// Who may take an Approval that moves to someone else (spec 0094; GLOSSARY: Approval, Stand-in, Guest, Feed, Blocked
// User). One set of rules, asked when it moves and again when it is decided, so a task that reached someone who may not
// decide it (they lost sight of the Metric, became a Guest, were blocked) decides nothing.
import { db } from "./db";
import { visibleMetricIds } from "./access";
import { cellsAmong } from "./hierarchy-access";
import { personBlockedIn } from "./user-block";
import type { Metric, WorkflowStep } from "./types";

/** The round an Approval task belongs to, as these rules need it. */
export type ApprovalRound = {
  ws: string;
  metricId: number;
  /** The Workspace's Metrics, read once however many people are asked about. */
  metrics: Metric[];
  step: Extract<WorkflowStep, { type: "approve" }> | undefined;
  /** The Approvers of this value in order, as the Workflow names them now, and which of them is deciding. */
  named: string[];
  index: number;
  /** Who the value is from: the one the round is about, and the one who sent its latest value. */
  from: string[];
  enteredBy: string | null;
  /** Who already approved this value in this round. */
  earlier: string[];
};

/** An Action row without what an Approval keeps about its round: other people's ids, which no screen needs. */
export function withoutRound<T extends object>(row: T): T {
  const copy = { ...row } as Record<string, unknown>;
  for (const column of ["earlier_approvers", "moved_from", "moved_by", "moved_from_action"]) delete copy[column];
  return copy as T;
}

/** Why this person may not take the round's Approval, in words, or null when they may. */
export async function takerRefusal(round: ApprovalRound, personId: string): Promise<string | null> {
  if (round.from.includes(personId)) return "Nobody approves their own value.";
  if (round.enteredBy === personId) return "Nobody approves a value they entered.";
  if (round.earlier.includes(personId) || round.named.some((a, i) => i !== round.index && a === personId)) return "Each step of an Approval is a different person, and this one already has another step.";
  const { data: member, error } = await db().from("memberships").select("role").eq("workspace_id", round.ws).eq("user_id", personId).maybeSingle();
  if (error) throw new Error("Ziffr could not check this person. Try again in a moment.");
  if (!member) return "Only a member of this Workspace can take an Approval.";
  if (member.role === "guest") return "A Guest cannot take an Approval.";
  const { data: feed, error: unread } = await db().from("feeds").select("person_id").eq("person_id", personId).limit(1);
  if (unread) throw new Error("Ziffr could not check this person. Try again in a moment.");
  if (feed?.length) return "A Feed cannot take an Approval.";
  if (await personBlockedIn(personId, round.ws)) return "A blocked person cannot take an Approval.";
  // The step's own Approver was chosen to approve. Everyone else, a named Stand-in too, must see the Metric already:
  // neither moving an Approval nor naming a Stand-in ever shows a number to someone new.
  if (round.named[round.index] === personId && !(await cellsAmong(round.ws, [round.metricId])).size) return null;
  return (await visibleMetricIds(round.ws, personId, round.metrics)).has(round.metricId) ? null : "Only someone who sees the Metric can take this Approval.";
}
