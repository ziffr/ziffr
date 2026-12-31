// The Update Request behind a Feed's Run now (GLOSSARY: Update Request, Provisional value; spec 0149): what a Feed then
// sends for a running period is Provisional, so an early number never stands in for the final one.
import { db } from "./db";
import { periodStart } from "./periods";
import type { Actor } from "./actor";
import type { Period } from "./types";
import { addWorkingDays } from "./workflow-rules";
import { workspaceToday } from "./workspace-clock";
import { yearStartFor } from "./fiscal-year";

/** Opens the request for these Metrics' running periods; null when each was already asked for today. */
export async function openFeedRequest(actor: Actor, metrics: { id: number; period: Period }[]): Promise<number | null> {
  const ws = actor.workspaceId;
  if (!metrics.length) return null;
  const today = await workspaceToday(ws);
  const { data: request, error } = await db().from("update_requests").insert({ workspace_id: ws, requested_by: actor.personId, dashboard_id: null, expires_on: addWorkingDays(today, 1) }).select("id").single();
  if (error || !request) throw new Error("The Feed could not be run.", { cause: error });
  const id = Number(request.id);
  let asked = 0;
  for (const m of metrics) {
    // The database takes one ask per Metric and day: one already there covers this run.
    const { error: taken } = await db().from("update_request_metrics").insert({ request_id: id, workspace_id: ws, metric_id: m.id, period_start: periodStart(today, m.period, await yearStartFor(ws, m.period)), asked_on: today });
    if (!taken) asked++;
  }
  if (asked) return id;
  await dropRequest(ws, id);
  return null;
}

/** Takes back a request whose run did not start. */
export async function dropRequest(ws: string, id: number | null): Promise<void> {
  if (id !== null) await db().from("update_requests").delete().eq("id", id).eq("workspace_id", ws);
}
