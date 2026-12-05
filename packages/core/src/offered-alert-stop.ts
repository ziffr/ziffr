// Stopping an Alert on an Offered Metric (GLOSSARY: Alert, Offer, Offered Metric; spec 0088 ticket 8, #1997): whether the Offer
// it watches is still served to its person, and the one-way stop with a plain notice when it is not. Separate from alerts.ts so
// that the firing code (alert-firing.ts) and the list code can both use it without a cycle.
import type { AlertDelivery } from "./alerts";
import { db } from "./db";
import { deliverAlert } from "./deliveries";
import { effectiveLimit } from "./limits";
import { sendingLimit } from "./sending-limit";

/** The plain notice to the creator when an Alert on an Offered Metric stops for good. Names no Metric and no Workspace. */
export const OFFER_ENDED_NOTICE = "Stopped: the Metric this Alert watches is no longer offered to this Workspace";

/** Stops an Alert whose Offer ended, for good ("offer_ended": a new Offer never revives it), and tells its person once in
 * plain words that name no Metric and no Workspace, through their Delivery Preference and inside their daily limit. Only the
 * call that changed the row tells. Never throws. */
export async function stopOfferedAlert(ws: string, alert: { id: number; person_id: string }): Promise<void> {
  try {
    const { data } = await db().from("alerts").update({ paused: "offer_ended", updated_at: new Date().toISOString() }).eq("id", alert.id).eq("workspace_id", ws).not("source_workspace_id", "is", null).or("paused.is.null,paused.neq.offer_ended").select("id, delivery");
    if (!data?.length) return;
    const { data: claim } = await db().rpc("claim_alert_message", { p_ws: ws, p_person: alert.person_id, p_day: new Date().toISOString().slice(0, 10), p_per_person: await effectiveLimit("alertMessagesPerPerson", ws, alert.person_id), p_per_workspace: await sendingLimit("alertMessagesPerWorkspace") });
    if (claim !== "send") return;
    const via = data[0].delivery as AlertDelivery;
    await deliverAlert(ws, { recipientId: alert.person_id, subject: "An Alert stopped", text: `${OFFER_ENDED_NOTICE}.`, link: "/settings/alerts", via: via === "usual" ? undefined : via, metricId: null, alertId: null });
  } catch (e) {
    console.error("An offered Alert could not be stopped:", e instanceof Error ? e.message : e);
  }
}

