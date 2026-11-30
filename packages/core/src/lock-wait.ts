// The wait for a Lock (GLOSSARY: Lock, Workflow; spec 0077): a locking Publish step marks a period it published before
// its end (period_states.lock_waits). The mark holds only while what asked for the Lock is there, so that nothing else
// locks the period later: another Workflow never checked its value.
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
