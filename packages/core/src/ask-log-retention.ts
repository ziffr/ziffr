// Retention of the log of Ask Ziffr questions and of the conversation memory (GLOSSARY: Ask Ziffr, Chat Memory; spec 0119, "Privacy: What
// Ziffr logs"; spec 0128). Each question's row is sealed and carries the day it is deleted after (30 days); this job deletes the rows past that
// day and leaves the usage counts (ask_usage_days) alone. It also clears the remembered turns past their time, those of a Workspace whose
// Memory is Off, and those older than the Workspace's current time (so a shortened time takes effect at the next run).
// Security: service level, no Actor; only the job route calls it, behind the job secret.
import { db } from "./db";

/** Deletes every question of the log whose `delete_after` has passed, in one statement by that predicate (so a long backlog cannot be
 * missed), and the remembered turns that are due; answers how many rows went. The usage counts stay. Throws plain words when the log
 * cannot be cleared; the route reports it. */
export async function purgeAskLog(now = new Date()): Promise<number> {
  const { count, error } = await db().from("ask_log").delete({ count: "exact" }).lt("delete_after", now.toISOString());
  if (error) throw new Error("The log of Ask Ziffr questions could not be cleared of old rows.");
  const swept = await db().rpc("ask_dialog_sweep");
  if (swept.error) throw new Error("The remembered conversations of Ask Ziffr could not be cleared of old rows.");
  return (count ?? 0) + Number(swept.data ?? 0);
}
