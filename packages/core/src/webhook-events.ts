// Events for Webhooks (GLOSSARY: Webhook; spec 0034, ticket #400; Personal Webhook, spec 0037): what a change of an Action or a
// value tells the Webhooks that chose it. This module only writes the send rows, one per enabled Webhook that chose the event, and only
// after the change itself succeeded: a Webhook can never fail an Action or a value, so every failure here is swallowed
// and logged. Nothing of the Workspace's words is written: the row holds ids, the message is built at send time
// (webhook-send.ts) so who may hear it is judged then. Callers are core functions, never a browser, Connector or link.
import { db } from "./db";
import { personalWebhooksAllowed } from "./personal-webhook-state";
import type { WebhookEvent } from "./webhooks";

/** Where a change came from, in every Action event. The Webhook's own id only for `webhook` (not a secret); never anything about the person. */
export type ChangeSource = { type: "app" | "api" | "mcp" | "email" | "slack" | "teams" | "telegram" | "whatsapp" | "web_form" | "ticket_system" | "workflow" | "system" } | { type: "webhook"; webhookId: string };

/** A change made in the app by a signed-in person: what a function uses when no other way in is named. */
export const FROM_APP: ChangeSource = { type: "app" };

/** Why an Action is done, on `action.done` (spec 0034, "One state change, one event"). The last four are system closes. */
export type DoneReason = "done" | "answered" | "closed" | "metric_archived" | "metric_deleted" | "assignee_left" | "workspace_closing";

/** The event types a send row may carry: the ones a Webhook chooses, and `ping` for its test button. */
export type SendType = WebhookEvent | "ping";

/** What a send row is about, as ids. */
export type SendSubject = {
  actionId?: number; threadMessageId?: number | null; metricId?: number | null; period?: string; reason?: DoneReason | null;
  /** The Workflow of a period event; for a Metric's event it is looked up. */
  workflowId?: number | null;
  /** Who the event is about: the person asked, or who (or which Feed) sent the value. */
  personId?: string | null;
  /** Whether a value that was sent in then waited. */
  waiting?: boolean;
  /** The value is a Provisional value (spec 0149). */
  provisional?: boolean;
  /** A "Call a Webhook" step: its id in the Workflow. */
  stepId?: string;
  /** A "Call a Webhook" step: the Workspace Webhooks it names; no other Workspace Webhook hears it. */
  named?: readonly string[];
  /** Tell this only once in the Workspace under this key, however often the change is seen again. */
  once?: string;
};

/** Writes a send row for each enabled Webhook of the Workspace that chose this event, and returns how many it wrote.
 * Never throws: the change has happened, and a Webhook must not undo or fail it. */
export async function queueWebhookEvent(workspaceId: string, type: WebhookEvent, source: ChangeSource, subject: SendSubject): Promise<number> {
  return queueWebhookEvents(workspaceId, type, source, [subject]);
}

type Hook = { id: string; owner_id: string | null; metric_ids: number[] | null; only_workflow_ids: number[] | null; only_metric_ids: number[] | null };

/** The same for many subjects at once (a period closing): a fixed number of queries however many there are, so the action
 * that caused it is not slowed. */
export async function queueWebhookEvents(workspaceId: string, type: WebhookEvent, source: ChangeSource, all: readonly SendSubject[]): Promise<number> {
  // An Action event names a Metric (spec 0034). A Checklist Task has none (metric_id null) and is never sent to a Webhook (spec 0045).
  const subjects = type.startsWith("action.") ? all.filter((s) => s.metricId !== null) : all;
  try {
    if (!subjects.length) return 0;
    const { data, error } = await db().from("webhooks").select("id, owner_id, metric_ids, only_workflow_ids, only_metric_ids").eq("workspace_id", workspaceId).is("disabled_at", null).contains("events", [type]);
    if (error) return queueFailed(error);
    let hooks = (data ?? []) as Hook[];
    // A Tell step's and a Scheduled Export's own events are queued by their own functions.
    if (hooks.some((h) => h.owner_id !== null) && (type === "alert.fired" || !(await personalWebhooksAllowed(workspaceId)))) hooks = hooks.filter((h) => h.owner_id === null);
    if (!hooks.length) return 0;
    const reach = await workflowReach(workspaceId, subjects, hooks);
    const actions = await actionPeople(workspaceId, type, subjects, hooks);
    const due: { subject: SendSubject; hookIds: string[] }[] = [];
    for (const subject of subjects) {
      const workflowId = subject.workflowId ?? (subject.metricId != null ? reach.workflowOf.get(subject.metricId) ?? null : null);
      const metricIds = subject.metricId != null ? [subject.metricId] : workflowId != null ? reach.metricsOf.get(workflowId) ?? [] : [];
      const hears = hooks.filter((h) => {
        // No echo: a change a Webhook reported is not sent back to that Webhook (Ziffr is the single source of truth).
        if (source.type === "webhook" && h.id === source.webhookId) return false;
        if (h.owner_id === null) return (!subject.named || subject.named.includes(h.id)) && passesFilter(h, metricIds, workflowId);
        if (type.startsWith("action.")) {
          const a = actions.get(subject.actionId as number);
          return !!a && (h.owner_id === a.asker_id || h.owner_id === a.assignee_id);
        }
        return (h.metric_ids ?? []).some((id) => metricIds.includes(Number(id)));
      });
      if (hears.length) due.push({ subject: { ...subject, workflowId }, hookIds: hears.map((h) => h.id) });
    }
    const told = await claimOnce(workspaceId, due.map((d) => d.subject.once).filter((k): k is string => !!k));
    const rows = due.filter((d) => !d.subject.once || told.has(d.subject.once)).flatMap(({ subject: s, hookIds }) => hookIds.map((id) => ({
      workspace_id: workspaceId, webhook_id: id, type,
      action_id: s.actionId ?? null, thread_message_id: s.threadMessageId ?? null, metric_id: s.metricId ?? null, period_start: s.period ?? null,
      workflow_id: s.workflowId ?? null, tell_step_id: s.stepId ?? null, person_id: s.personId ?? null, waiting: s.waiting ?? null, provisional: s.provisional ?? null,
      source_type: source.type, source_webhook_id: source.type === "webhook" ? source.webhookId : null, reason: s.reason ?? null,
    })));
    if (!rows.length) return 0;
    return await insertSends(rows);
  } catch (e) {
    return queueFailed(e);
  }
}

/** A Workspace Webhook narrowed to Workflows and Metrics (spec 0148): nothing chosen means all, and an event that names
 * neither passes; else one of the Metrics or the Workflow must be among the chosen. */
function passesFilter(h: Pick<Hook, "only_workflow_ids" | "only_metric_ids">, metricIds: readonly number[], workflowId: number | null): boolean {
  const workflows = (h.only_workflow_ids ?? []).map(Number);
  const metrics = (h.only_metric_ids ?? []).map(Number);
  if ((!workflows.length && !metrics.length) || (!metricIds.length && workflowId === null)) return true;
  return (workflowId !== null && workflows.includes(workflowId)) || metricIds.some((id) => metrics.includes(id));
}

/** The filter asked again at the moment of sending, with the Metric's Workflow as it is then: false drops the send. */
export async function stillPasses(ws: string, hook: Pick<Hook, "only_workflow_ids" | "only_metric_ids">, send: { metric_id: number | null; workflow_id: number | null }): Promise<boolean> {
  if (!hook.only_workflow_ids?.length && !hook.only_metric_ids?.length) return true;
  const subject = { metricId: send.metric_id, workflowId: send.metric_id === null ? send.workflow_id : undefined };
  const reach = await workflowReach(ws, [subject], [{ ...hook, id: "", owner_id: null, metric_ids: null }]);
  const workflowId = send.metric_id !== null ? reach.workflowOf.get(send.metric_id) ?? null : send.workflow_id;
  const metricIds = send.metric_id !== null ? [send.metric_id] : workflowId !== null ? reach.metricsOf.get(workflowId) ?? [] : [];
  return passesFilter(hook, metricIds, workflowId);
}

// Which Workflow each subject's Metric is in, and which Metrics a subject's Workflow holds.
async function workflowReach(ws: string, subjects: readonly SendSubject[], hooks: readonly Hook[]) {
  const workflowOf = new Map<number, number>();
  const metricsOf = new Map<number, number[]>();
  const metricIds = [...new Set(subjects.flatMap((s) => (s.metricId != null ? [s.metricId] : [])))];
  const workflowIds = [...new Set(subjects.flatMap((s) => (s.metricId == null && s.workflowId != null ? [s.workflowId] : [])))];
  if (metricIds.length) {
    const { data } = await db().from("metrics").select("id, workflow_id").eq("workspace_id", ws).in("id", metricIds);
    for (const m of data ?? []) if (m.workflow_id != null) workflowOf.set(Number(m.id), Number(m.workflow_id));
  }
  if (workflowIds.length && hooks.some((h) => h.owner_id !== null || h.only_metric_ids?.length)) {
    const { data } = await db().from("metrics").select("id, workflow_id").eq("workspace_id", ws).in("workflow_id", workflowIds);
    for (const m of data ?? []) metricsOf.set(Number(m.workflow_id), [...(metricsOf.get(Number(m.workflow_id)) ?? []), Number(m.id)]);
  }
  return { workflowOf, metricsOf };
}

// Who asked and who has each Action, for the Personal Webhooks of an Action event.
async function actionPeople(ws: string, type: WebhookEvent, subjects: readonly SendSubject[], hooks: readonly Hook[]) {
  const out = new Map<number, { asker_id: unknown; assignee_id: unknown }>();
  if (!type.startsWith("action.") || !hooks.some((h) => h.owner_id !== null)) return out;
  const { data } = await db().from("actions").select("id, asker_id, assignee_id").eq("workspace_id", ws).in("id", subjects.flatMap((s) => (s.actionId !== undefined ? [s.actionId] : [])));
  for (const a of data ?? []) out.set(Number(a.id), a);
  return out;
}

// Claims the keys nobody claimed yet and answers them; asked only when some Webhook listens.
async function claimOnce(ws: string, keys: string[]): Promise<Set<string>> {
  if (!keys.length) return new Set();
  const { data, error } = await db().from("webhook_events_once").upsert([...new Set(keys)].map((key) => ({ workspace_id: ws, key })), { onConflict: "workspace_id,key", ignoreDuplicates: true }).select("key");
  if (error) console.error("Webhooks: could not mark an event as told:", error.message);
  return new Set((data ?? []).map((r) => r.key as string));
}

/** Writes the send rows; an error is logged and counts as none queued, never thrown (a change must not fail for its Webhooks). */
async function insertSends(rows: Record<string, unknown>[]): Promise<number> {
  const { error } = await db().from("webhook_sends").insert(rows);
  if (error) return queueFailed(error);
  return rows.length;
}

/** Logs why an event could not be queued and answers 0 queued. */
function queueFailed(e: unknown): number {
  console.error("Webhooks: could not queue an event:", (e as Error).message);
  return 0;
}

/** Writes an `alert.fired` send row for each of the Webhooks a Tell step names that is switched on and chose the event
 * (naming is not enough: an Owner's choice of events still guards what a Webhook gets). Only a Tell step calls this,
 * once per crossing, after it claimed the fire; a personal Alert never does (spec 0034: they go to the person only).
 * The row holds ids only: the Workflow and step, the Metric and the period; the message is built when it is sent.
 * Never throws. */
export async function queueAlertFired(workspaceId: string, webhookIds: readonly string[], tell: { workflowId: number; stepId: string; metricId: number; period: string }): Promise<number> {
  try {
    if (!webhookIds.length) return 0;
    const { data: chosen } = await db().from("webhooks").select("id, only_workflow_ids, only_metric_ids").eq("workspace_id", workspaceId).in("id", [...webhookIds]).is("owner_id", null).is("disabled_at", null).contains("events", ["alert.fired"]);
    const hooks = ((chosen ?? []) as Hook[]).filter((h) => passesFilter(h, [tell.metricId], tell.workflowId));
    if (!hooks.length) return 0;
    const rows = hooks.map((h) => ({ workspace_id: workspaceId, webhook_id: h.id as string, type: "alert.fired", metric_id: tell.metricId, period_start: tell.period, workflow_id: tell.workflowId, tell_step_id: tell.stepId, source_type: "workflow" }));
    return await insertSends(rows);
  } catch (e) {
    return queueFailed(e);
  }
}

/** Writes an `alert.fired` send row for each Personal Webhook an Alert names, once per crossing, after the Alert claimed
 * its fire. Only the Alert's own person's Webhooks (owner_id), switched on, having chosen the event, while the Workspace
 * allows them: the first cut only, since the send judges the Alert, the person's sight and the value again. The row holds
 * ids only (the Alert, the Metric, the period). Never throws. */
export async function queueAlertFiredToPersonal(workspaceId: string, alert: { id: number; personId: string; webhookIds: readonly string[]; metricId: number; period: string }): Promise<number> {
  try {
    if (!alert.webhookIds.length || !(await personalWebhooksAllowed(workspaceId))) return 0;
    const { data: hooks } = await db().from("webhooks").select("id").eq("workspace_id", workspaceId).eq("owner_id", alert.personId).in("id", [...alert.webhookIds]).is("disabled_at", null).contains("events", ["alert.fired"]);
    if (!hooks?.length) return 0;
    const rows = hooks.map((h) => ({ workspace_id: workspaceId, webhook_id: h.id as string, type: "alert.fired", alert_id: alert.id, metric_id: alert.metricId, period_start: alert.period, source_type: "system" }));
    return await insertSends(rows);
  } catch (e) {
    return queueFailed(e);
  }
}
