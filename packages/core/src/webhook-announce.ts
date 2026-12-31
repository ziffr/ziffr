// Where a Metric's journey tells the Webhooks (GLOSSARY: Webhook; spec 0148): the one helper the Workflow, the Prompts and
// the Corrections call. Only ids are queued: what a message may say is judged when it is sent (webhook-journey.ts).
import { db } from "./db";
import { queueWebhookEvent, type ChangeSource } from "./webhook-events";
import type { WebhookEventName } from "./webhook-event-list";

const BY_SOURCE = ["web_form", "slack", "teams", "telegram", "email", "api", "mcp"] as const;

/** Queues one event about a Metric's period. `once` tells it a single time per period, or per recorded value; `source`
 * left out is taken from the latest recording; `by: "latest"` names its sender as the person. Never throws. */
export async function announceJourney(type: WebhookEventName, metricId: number, period: string, o: { source?: ChangeSource; personId?: string | null; by?: "latest"; once?: "period" | "recording"; threadMessageId?: number | null; provisional?: boolean } = {}): Promise<void> {
  try {
    const [{ data: metric }, { data: latest }, { data: state }] = await Promise.all([
      db().from("metrics").select("workspace_id").eq("id", metricId).maybeSingle(),
      db().from("observations").select("id, source, submitter_id").eq("metric_id", metricId).eq("period_start", period).order("created_at", { ascending: false }).limit(1),
      db().from("period_states").select("state, rejected").eq("metric_id", metricId).eq("period_start", period).maybeSingle(),
    ]);
    if (!metric) return;
    const value = latest?.[0];
    const from = value?.source === "mail" ? "email" : String(value?.source ?? "");
    const source = o.source ?? { type: BY_SOURCE.find((t) => t === from) ?? "system" };
    const once = o.once ? `${type}:${metricId}:${period}${o.once === "recording" ? `:${value?.id ?? ""}` : type === "value.asked" ? `:${o.personId ?? ""}` : ""}` : undefined;
    await queueWebhookEvent(String(metric.workspace_id), type, source, {
      metricId, period, once, threadMessageId: o.threadMessageId ?? undefined, provisional: o.provisional,
      personId: (o.by === "latest" ? (value?.submitter_id as string | null) : o.personId) ?? undefined,
      waiting: type === "value.submitted" ? state?.state === "approval" || state?.rejected === true : undefined,
    });
  } catch (e) {
    console.error("Webhooks: could not announce a step:", (e as Error).message);
  }
}

/** `value.missing` for a period past its Due Date with no value, told once; a Feed that sends the Metric is named. */
export async function announceMissing(metricId: number, period: string): Promise<void> {
  try {
    const { data: tokens } = await db().from("tokens").select("submitter_id").eq("metric_id", metricId).is("stands_in_for", null);
    const ids = (tokens ?? []).map((t) => t.submitter_id as string);
    const { data: feed } = ids.length ? await db().from("feeds").select("person_id").in("person_id", ids).limit(1) : { data: null };
    await announceJourney("value.missing", metricId, period, { source: { type: "workflow" }, personId: feed?.[0]?.person_id as string | undefined, once: "period" });
  } catch (e) {
    console.error("Webhooks: could not announce a missing value:", (e as Error).message);
  }
}
