// The end of an Update Request (GLOSSARY: Update Request; spec 0149): the requester is told once, when every number
// is in or when it expires.
import { db } from "./db";
import { deliverNotice, linkTo } from "./deliveries";
import { workspaceToday } from "./workspace-clock";

/** Tells the requesters of the Update Requests that are over, once each. The words hold counts only, never a number
 * or a Metric's name. */
export async function finishUpdateRequests(ws: string): Promise<number> {
  const { data: open } = await db().from("update_requests").select("id, requested_by, dashboard_id, expires_on").eq("workspace_id", ws).is("told_at", null).is("cancelled_at", null).limit(200);
  if (!open?.length) return 0;
  const today = await workspaceToday(ws);
  let told = 0;
  for (const r of open) {
    const { data: items } = await db().from("update_request_metrics").select("metric_id, answered_at").eq("request_id", r.id);
    const all = items ?? [];
    const in_ = all.filter((m) => m.answered_at).length;
    const complete = in_ === all.length;
    if (!complete && String(r.expires_on) >= today) continue;
    const { data: claimed } = await db().from("update_requests").update({ told_at: new Date().toISOString() }).eq("id", r.id).is("told_at", null).select("id");
    if (!claimed?.length) continue;
    await deliverNotice(ws, {
      recipientId: String(r.requested_by), senderId: null, subject: complete ? "Today's numbers are in" : "Your request for today's numbers has ended",
      text: complete ? `All ${all.length} you asked for are in.` : `${in_} of ${all.length} came in. The rest were not answered in time.`,
      link: linkTo(r.dashboard_id ? `/dashboards/${r.dashboard_id}` : `/metrics/${all[0]?.metric_id ?? ""}`),
    });
    told++;
  }
  return told;
}

/** The scheduler's sweep: the same for every Workspace with a request that has expired untold. */
export async function finishExpiredUpdateRequests(): Promise<void> {
  const { data } = await db().from("update_requests").select("workspace_id").is("told_at", null).is("cancelled_at", null).limit(500);
  for (const ws of new Set((data ?? []).map((r) => String(r.workspace_id)))) await finishUpdateRequests(ws);
}

/** A number for this Metric and period came in: the Update Requests waiting for it have it, and a requester whose
 * request is now complete is told. */
export async function markAnswered(ws: string, metricId: number, period: string): Promise<void> {
  const { data } = await db().from("update_request_metrics").update({ answered_at: new Date().toISOString() }).eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", period).is("answered_at", null).select("request_id");
  if (data?.length) await finishUpdateRequests(ws);
}
