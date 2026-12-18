// Retention of the log of Ask Ziffr questions (GLOSSARY: Ask Ziffr; spec 0119, "Privacy: What Ziffr logs"). Each question's row is sealed and
// carries the day it is deleted after (30 days); this job deletes the rows past that day and leaves the usage counts (ask_usage_days) alone.
// Security: service level, no Actor; only the job route calls it, behind the job secret.
import { db } from "./db";

/** The most rows one call deletes, so a night after a long pause stays small; the next night takes the rest. */
const BATCH = 1000;

/** Deletes the questions of the log whose `delete_after` has passed, a batch at a time, and answers how many went. The usage counts stay.
 * Throws plain words when the log cannot be cleared; the route reports it. */
export async function purgeAskLog(now = new Date(), maxBatches = 50): Promise<number> {
  let gone = 0;
  for (let i = 0; i < maxBatches; i++) {
    const { data: due, error } = await db().from("ask_log").select("id").lt("delete_after", now.toISOString()).limit(BATCH);
    if (error) throw new Error("The log of Ask Ziffr questions could not be cleared of old rows.");
    if (!due?.length) break;
    const { error: failed } = await db().from("ask_log").delete().in("id", due.map((r) => r.id as string));
    if (failed) throw new Error("The log of Ask Ziffr questions could not be cleared of old rows.");
    gone += due.length;
    if (due.length < BATCH) break;
  }
  return gone;
}
