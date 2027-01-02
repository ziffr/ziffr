// The press that reminds (GLOSSARY: Prompt, Due Date, Submitter), shared by the Overdue board and a Hierarchy's list of
// missing values (specs 0126, 0131): the Workflow's reminder, no new kind of message. It goes through deliverPrompt, so
// Quiet Hours, stops by the person and the Trial's limits hold, and rests ten minutes per Metric and person.
// It checks only who may be named: the CALLER must first check that the actor may see the Metric and remind for it, and
// pass only Submitters the Schedule says still owe this period's value, never ids from a browser.
import { peopleFor } from "./access";
import type { Actor } from "./actor";
import { db } from "./db";
import { deliverPrompt } from "./deliveries";
import { givesBackClaim } from "./home-stuck";

/** The most people one press reminds. */
const AT_MOST = 25;

/** Reminds those of `submitterIds` the actor may see by name, and answers how many were sent to. */
export async function remindSubmitters(actor: Actor, input: { metricId: number; start: string; submitterIds: readonly string[]; dueDay: string; at: Date }): Promise<number> {
  const seen = new Set((await peopleFor(actor)).map((p) => p.id));
  const who = [...new Set(input.submitterIds)].filter((id) => seen.has(id)).slice(0, AT_MOST);
  let count = 0;
  for (const submitterId of who) {
    // Claimed in the database, the same rest as Home's Ask again (claim_ask_again): two presses at once send one message. A failed claim stops everything (fail closed).
    const { data: claimed, error } = await db().rpc("claim_ask_again", { p_workspace: actor.workspaceId, p_metric: input.metricId, p_submitter: submitterId });
    if (error) throw new Error("Asking did not work. Try again.");
    if (!claimed) continue;
    const giveBack = () => db().from("ask_again_claims").delete().eq("metric_id", input.metricId).eq("submitter_id", submitterId);
    // One rest per person across Metrics too: nobody gets a second message from a press within ten minutes of another.
    const { data: recent, error: recentError } = await db().from("prompts").select("id, metrics!inner(workspace_id)").eq("metrics.workspace_id", actor.workspaceId).eq("submitter_id", submitterId).gte("sent_at", new Date(input.at.getTime() - 10 * 60_000).toISOString()).limit(1);
    if (recentError) {
      await giveBack();
      throw new Error("Asking did not work. Try again.");
    }
    if (recent?.length) {
      await giveBack();
      continue;
    }
    let outcome: Awaited<ReturnType<typeof deliverPrompt>> = false;
    try {
      outcome = await deliverPrompt({ metricId: input.metricId, submitterId, senderId: actor.personId, period: input.start, note: `Reminder, due ${input.dueDay}.`, reminder: true, requested: true });
    } catch (e) {
      console.error("A reminder could not be made:", (e as Error).message);
    }
    // The rest is given back only when nothing was sent (once a Prompt exists the claim stays, or each press would message the person again).
    if (givesBackClaim(outcome)) await giveBack();
    else count += 1;
  }
  return count;
}
