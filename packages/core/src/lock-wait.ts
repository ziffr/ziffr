// The wait for a Lock (GLOSSARY: Lock, Workflow; spec 0077): a locking Publish step marks a period it published before
// its end (period_states.lock_waits). The mark holds only while what asked for the Lock is there, so that nothing else
// locks the period later: another Workflow never checked its value. A running total that waits for its Due Date
// (period_states.so_far) is released when its Metric stops following a Workflow.
import { db } from "./db";

/** Ends the wait for a Lock of these Metrics' periods, or of one period: they stay as they are. Internal to the core:
 * its caller has checked that the Metrics are of its Workspace. */
export async function stopWaiting(metricIds: number[], period?: string): Promise<void> {
  if (!metricIds.length) return;
  // Marked rows only, so no other row is written.
  let write = db().from("period_states").update({ lock_waits: false }).in("metric_id", metricIds).eq("lock_waits", true);
  if (period) write = write.eq("period_start", period);
  const { error } = await write;
  if (error) throw new Error("The waiting periods could not be released.", { cause: error });
}

/** Ends the wait of these Metrics' running totals, or of one period's (GLOSSARY: In-period Aggregation), where no Workflow
 * follows them any more: a value of a Metric with no Workflow is published as it comes. Internal to the core: its
 * caller has checked that the Metrics are of its Workspace. */
export async function releaseRunningTotals(metricIds: number[], period?: string): Promise<void> {
  // One Metric at a time: a Locked Kit's refuses (ZF423) and stays as it is, without holding up the others.
  for (const metricId of metricIds) {
    // Running totals only, so no value that waits for Approval or was sent back is published by this.
    let write = db().from("period_states").update({ state: "published", so_far: false, updated_at: new Date().toISOString() }).eq("metric_id", metricId).eq("so_far", true).eq("state", "submitted");
    if (period) write = write.eq("period_start", period);
    const { error } = await write;
    if (error && error.code !== "ZF423") throw new Error("The running totals could not be released.", { cause: error });
  }
}

/** Whether releaseRunningTotals would publish something of this Metric. Internal to the core, like it. */
export async function hasRunningTotals(metricId: number): Promise<boolean> {
  const { count, error } = await db().from("period_states").select("metric_id", { count: "exact", head: true }).eq("metric_id", metricId).eq("so_far", true).eq("state", "submitted");
  if (error) throw new Error("The running totals could not be read.");
  return Boolean(count);
}
