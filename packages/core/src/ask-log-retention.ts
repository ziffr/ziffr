// Retention of the log of Ask Ziffr questions (GLOSSARY: Ask Ziffr; spec 0119, "Privacy: What Ziffr logs"). Each question's row is sealed and
// carries the day it is deleted after (30 days); this job deletes the rows past that day and leaves the usage counts (ask_usage_days) alone.
// Security: service level, no Actor; only the job route calls it, behind the job secret.
import { db } from "./db";

/** Deletes every question of the log whose `delete_after` has passed, in one statement by that predicate (so a long backlog cannot be
 * missed), and answers how many went. The usage counts stay. Throws plain words when the log cannot be cleared; the route reports it. */
export async function purgeAskLog(now = new Date()): Promise<number> {
  const { count, error } = await db().from("ask_log").delete({ count: "exact" }).lt("delete_after", now.toISOString());
  if (error) throw new Error("The log of Ask Ziffr questions could not be cleared of old rows.");
  return count ?? 0;
}
