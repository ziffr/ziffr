// The Update Request behind a Feed's Run now (GLOSSARY: Update Request, Provisional value; spec 0149): what a Feed then
// sends for a running period is Provisional, so an early number never stands in for the final one.
import { db } from "./db";
import { periodStart } from "./periods";
import type { Actor } from "./actor";
import type { Period } from "./types";
import { addWorkingDays } from "./workflow-rules";
import { workspaceToday } from "./workspace-clock";
import { yearStartFor } from "./fiscal-year";

/** Opens the request that covers these Metrics' running periods; null when each is already covered by an open one.
 * A `quiet` request is told to nobody: it only keeps early values Provisional (the Metrics an Update Request did not name). */
export async function openFeedRequest(actor: Actor, metrics: { id: number; period: Period }[], quiet = false): Promise<number | null> {
  const ws = actor.workspaceId;
  if (!metrics.length) return null;
  const failed = (cause: unknown) => new Error("The Feed could not be run.", { cause });
  const today = await workspaceToday(ws);
  const { data: request, error } = await db().from("update_requests").insert({ workspace_id: ws, requested_by: actor.personId, dashboard_id: null, expires_on: addWorkingDays(today, 1), ...(quiet ? { told_at: new Date().toISOString() } : {}) }).select("id").single();
  if (error || !request) throw failed(error);
  const id = Number(request.id);
  let asked = 0;
  for (const m of metrics) {
    const period = periodStart(today, m.period, await yearStartFor(ws, m.period));
    // The database takes one ask per Metric and day.
    const { error: taken } = await db().from("update_request_metrics").insert({ request_id: id, workspace_id: ws, metric_id: m.id, period_start: period, asked_on: today });
    if (!taken) { asked++; continue; }
    if (taken.code !== "23505") throw failed(taken);
    // One already there covers this run only while its request is open: otherwise the ask moves to this one.
    const { data: there, error: unread } = await db().from("update_request_metrics").select("request_id").eq("workspace_id", ws).eq("metric_id", m.id).eq("asked_on", today).single();
    if (unread) throw failed(unread);
    const { data: old, error: gone } = await db().from("update_requests").select("cancelled_at, expires_on").eq("workspace_id", ws).eq("id", there.request_id).single();
    if (gone) throw failed(gone);
    if (!old.cancelled_at && String(old.expires_on) >= today) continue;
    const { error: unmoved } = await db().from("update_request_metrics").update({ request_id: id, period_start: period, answered_at: null }).eq("workspace_id", ws).eq("metric_id", m.id).eq("asked_on", today);
    if (unmoved) throw failed(unmoved);
    asked++;
  }
  if (asked) return id;
  await db().from("update_requests").delete().eq("id", id).eq("workspace_id", ws);
  return null;
}
