// The messages of a Metric's journey (GLOSSARY: Webhook; spec 0148), built at the moment of sending from the facts as they
// are then, and the made-up messages of the test button. SECURITY (AGENTS.md rule 3): a Workspace Webhook gets words,
// values, a person or a Feed only for what every Member sees; for anything else the message holds ids, the period and a
// link. A Personal Webhook gets a message only for what its person may see now, and nothing otherwise.
import type { WorkflowConfig, WorkflowStep } from "./types";
import { provisionalValues } from "./provisional";
import { withoutLocked } from "./kit-lock";
import { getGroups, threadReader, visibleToPrograms } from "./access";
import { alertContext, viewAt } from "./alert-firing";
import { db } from "./db";
import { linkTo, refFor } from "./deliveries";
import { hiddenFromOutsiders } from "./derived-offered";
import { formatValue } from "./format";
import { mayPeekWaitingValue, personalMayHearWorkflow, personalWebhookMayHear } from "./personal-webhook-hearing";
import { openNames, openRows } from "./sealed-columns";
import { JOURNEY_EVENTS, WORKFLOW_EVENTS } from "./webhook-event-list";
import { buildActionMessage, buildAlertFiredMessage, buildExportMessage, buildJourneyMessage, buildPingMessage, buildValueUnusualMessage, type JourneyFacts, type MessageEnvelope, type PersonFacts, type WebhookMessage } from "./webhook-messages";
import { seenByEveryone } from "./webhook-task-facts";
import { openWorkflowRow } from "./workflow-rows";

type Env = Omit<MessageEnvelope, "replyText">;
type Send = { webhook_id?: string; tell_step_id?: string | null; workspace_id: string; type: string; thread_message_id: number | null; metric_id: number | null; workflow_id: number | null; period_start: string | null; person_id: string | null; waiting: boolean | null; provisional?: boolean | null };
type Personal = { personId: string; metricIds: readonly number[] };
type Built = { full: WebhookMessage; redacted: null } | null;

/** The events whose value, when it counts, goes along. */
const VALUE_AFTER = ["value.recorded", "value.approved", "value.corrected", "value.published", "value.locked", "value.unlocked"];

/** Whether this file builds the message of this event type (`value.recorded` for both kinds of Webhook). */
export const isJourneyMessage = (type: string): boolean =>
  type === "value.recorded" || (JOURNEY_EVENTS as readonly string[]).includes(type) || (WORKFLOW_EVENTS as readonly string[]).includes(type);

/** What `read` found, or null when a newer value came in while it read: that one may be waiting for Approval, and who may
 * see it may have changed, so no number read around it goes out. */
export async function unlessNewerValue<T>(metricId: number, period: string, read: () => Promise<T | null>): Promise<T | null> {
  const latestId = async () => (await db().from("observations").select("id").eq("metric_id", metricId).eq("period_start", period).order("id", { ascending: false }).limit(1)).data?.[0]?.id as number | undefined;
  const before = await latestId();
  const found = await read();
  return found !== null && (await latestId()) !== before ? null : found;
}

// The Thread a step came from (a proposed or accepted Correction): undefined when it came from none, null when it is gone.
async function threadOf(ws: string, messageId: number | null) {
  if (messageId === null) return undefined;
  const { data: message } = await db().from("thread_messages").select("action_id").eq("id", messageId).eq("workspace_id", ws).maybeSingle();
  if (!message) return null;
  const { data } = await db().from("actions").select("asker_id, assignee_id, previous_assignee_id, metric_id, read_group_id, workspace_id").eq("id", message.action_id).eq("workspace_id", ws).maybeSingle();
  return data;
}

/** One journey event as this Webhook may hear it now, or null when nothing is to be sent. */
export async function journeyMessage(send: Send, env: Env, personal?: Personal): Promise<Built> {
  const ws = send.workspace_id;
  const period = send.period_start ?? "";
  if (!period) return null;
  if ((WORKFLOW_EVENTS as readonly string[]).includes(send.type)) return periodMessage(send, env, period, personal);
  if (send.metric_id === null) return null;
  const ctx = await alertContext(ws);
  const m = ctx.metrics.find((x) => x.id === send.metric_id);
  if (!m) return null;
  // A Thread limited to a Group (spec 0148): only who reads that Thread hears of the step, as with its Action events.
  const thread = await threadOf(ws, send.thread_message_id);
  if (thread === null) return null;
  let full: boolean;
  if (personal) {
    const actor = await seat(ws, personal.personId);
    if (!actor || !personal.metricIds.includes(m.id)) return null;
    if (!(await personalWebhookMayHear(actor, { type: send.type as "value.recorded", metricId: m.id, period }))) return null;
    if (thread && thread.read_group_id !== null) {
      const visible = await visibleToPrograms(ws, personal.personId, ctx.metrics);
      const can = threadReader(personal.personId, await getGroups(ws), (id) => ctx.metrics.find((x) => x.id === id)?.owner_id, ws, visible, actor.role);
      if (!can(thread as never)) return null;
    }
    full = true;
  } else {
    full = (thread?.read_group_id ?? null) === null && (await seenByEveryone(ws, m.id)) && !(await hiddenFromOutsiders(ws, ctx.metrics)).has(m.id);
  }
  // A "Call a Webhook" step: it must still be there, and a Workspace Webhook still named by it.
  const step = send.type === "workflow.step" ? await calledStep(ws, send, !personal) : undefined;
  if (step === null) return null;
  const link = linkTo(`/metrics/${m.id}`);
  const workflowId = send.workflow_id;
  if (!full) {
    return { full: buildJourneyMessage(send.type, { workflow: workflowId === null ? null : { id: workflowId }, metric: { id: m.id }, period, waiting: send.waiting, provisional: send.provisional, link }, env), redacted: null };
  }
  const facts: JourneyFacts = { workflow: workflowId === null ? null : { id: workflowId, name: await workflowName(ws, workflowId) }, metric: { id: m.id, name: m.name }, period, waiting: send.waiting, provisional: send.provisional, link };
  if (step) {
    const view = await viewAt(ctx, m, period);
    Object.assign(facts, { step: { name: step.name }, valueIn: !!view && view.value !== null && !view.soFar });
  }
  const approval = send.type === "value.approval_requested";
  // A value only once it counts; one waiting for Approval only to a person who may see it (never a Workspace Webhook).
  // A Provisional value (spec 0149) is not among the Observations: it is read where it is kept, and may be gone by now.
  if (send.provisional) {
    // A locked Starter Kit's numbers are told to nobody.
    const early = (await provisionalValues(ws, await withoutLocked(ws, [m.id], (id) => id))).find((p) => p.period === period);
    if (early) facts.value = formatValue(m, early.value, ctx.style);
    else if (send.type === "value.recorded") return null;
  } else if (VALUE_AFTER.includes(send.type) || (approval && personal && !m.formula)) {
    const read = await unlessNewerValue(m.id, period, async () => {
      const view = await viewAt(ctx, m, period, personal?.personId);
      const counts = !!view && !view.pending && !view.soFar && !view.held;
      const may = !!view && view.value !== null && (approval ? await mayPeekWaitingValue(ws, personal!.personId, m, period) : counts && (!!personal || !m.formula));
      return may ? { value: formatValue(m, Number(view!.value), ctx.style), target: view!.target.value === null ? null : formatValue(m, Number(view!.target.value), ctx.style) } : null;
    });
    if (read) Object.assign(facts, read);
    // `value.recorded` tells a value that counts: without one there is nothing to tell its person.
    if (send.type === "value.recorded" && !read && (personal || !m.formula)) return null;
  }
  // A Workspace Webhook gets an email address only for the person asked (or reminded); a Personal one only its owner's own.
  const emailOf = personal ? personal.personId : send.type === "value.asked" || send.type === "value.reminded" ? undefined : null;
  if (send.person_id) Object.assign(facts, await concerned(ws, send.person_id, emailOf));
  return { full: buildJourneyMessage(send.type, facts, env), redacted: null };
}

/** The step a `workflow.step` send came from, as it is now: null when it is gone, or, for a Workspace Webhook, when the step
 * no longer names it or the Workflow's owner is no longer an Owner or Admin. */
async function calledStep(ws: string, send: Send, named: boolean): Promise<{ name: string } | null> {
  if (send.workflow_id === null || !send.tell_step_id) return null;
  // Judged again at send time: a Metric archived or moved to another Workflow since is no longer this step's to report.
  const { data: metric } = await db().from("metrics").select("workflow_id, archived_at").eq("id", send.metric_id).eq("workspace_id", ws).maybeSingle();
  if (!metric || metric.archived_at || metric.workflow_id !== send.workflow_id) return null;
  const wf = await openWorkflowRow(ws, (await db().from("workflows").select("id, config, owner_id").eq("id", send.workflow_id).eq("workspace_id", ws).maybeSingle()).data);
  const step = ((wf?.config as WorkflowConfig | undefined)?.steps ?? []).find((s): s is Extract<WorkflowStep, { type: "call_webhook" }> => s.type === "call_webhook" && s.id === send.tell_step_id);
  if (!wf || !step) return null;
  if (!named) return step;
  if (!send.webhook_id || !step.webhooks.includes(send.webhook_id)) return null;
  const { data: owner } = await db().from("memberships").select("role").eq("workspace_id", ws).eq("user_id", wf.owner_id as string).maybeSingle();
  return owner?.role === "owner" || owner?.role === "admin" ? step : null;
}

async function periodMessage(send: Send, env: Env, period: string, personal?: Personal): Promise<Built> {
  const ws = send.workspace_id;
  const id = send.workflow_id;
  if (id === null) return null;
  let name: string | undefined;
  if (personal) {
    const actor = await seat(ws, personal.personId);
    const heard = actor ? await personalMayHearWorkflow(actor, id, personal.metricIds) : null;
    if (!heard) return null;
    name = heard.name;
  } else {
    // The name only when every Metric of the Workflow is one every Member sees.
    const { data } = await db().from("metrics").select("id").eq("workspace_id", ws).eq("workflow_id", id).is("archived_at", null);
    let everyone = !!data?.length;
    if (everyone) {
      const ctx = await alertContext(ws);
      const hidden = await hiddenFromOutsiders(ws, ctx.metrics);
      for (const m of data ?? []) if (everyone) everyone = !hidden.has(Number(m.id)) && (await seenByEveryone(ws, Number(m.id)));
    }
    name = everyone ? await workflowName(ws, id) : undefined;
  }
  return { full: buildJourneyMessage(send.type, { workflow: { id, ...(name !== undefined ? { name } : {}) }, period, link: linkTo(`/workflows/${id}`) }, env), redacted: null };
}

async function seat(ws: string, personId: string) {
  const { data } = await db().from("memberships").select("role").eq("workspace_id", ws).eq("user_id", personId).maybeSingle();
  return data ? { personId, workspaceId: ws, role: data.role as "owner" | "admin" | "member" | "guest" } : null;
}

async function workflowName(ws: string, id: number): Promise<string | undefined> {
  const wf = await openWorkflowRow(ws, (await db().from("workflows").select("id, name").eq("id", id).eq("workspace_id", ws).maybeSingle()).data);
  return wf ? String(wf.name) : undefined;
}

// The Feed or the person an event is about. A Personal Webhook gets no address but its person's own (spec 0037).
async function concerned(ws: string, id: string, ownPerson?: string | null): Promise<{ feed: { name: string } } | { person: PersonFacts } | Record<string, never>> {
  const { data: feed } = await db().from("feeds").select("name").eq("person_id", id).maybeSingle();
  if (feed) return { feed: { name: String(feed.name) } };
  const [{ data: profiles }, { data: contacts }] = await Promise.all([
    db().from("profiles").select("id, name, email").eq("id", id),
    db().from("contacts").select("person_id, email").eq("workspace_id", ws).eq("person_id", id),
  ]);
  const [p] = await openNames(ws, profiles ?? []);
  if (!p) return {};
  const [c] = await openRows("contacts", ws, (contacts ?? []) as Record<string, unknown>[]);
  const email = ownPerson !== undefined && ownPerson !== id ? null : ((c?.email as string | null | undefined) ?? ((p as { email?: string | null }).email ?? null));
  return { person: { id, name: String(p.name ?? ""), email } };
}

/** The test button's message for one event: the real shape with made-up facts, nothing of the Workspace but the Webhook's
 * name (in a `ping`). */
export function sampleMessage(type: string, webhookName: string, env: Pick<MessageEnvelope, "eventId" | "createdAt" | "workspaceId">): WebhookMessage {
  const full: Env = { ...env, source: { type: "app" }, reason: null, externalIds: [] };
  const metric = { id: 1, name: "Example metric" };
  const period = `${env.createdAt.slice(0, 7)}-01`;
  const link = linkTo("/metrics/1");
  const somebody = { id: "example", name: "Alex Example", email: "alex@example.com" };
  if (type === "ping") return buildPingMessage(webhookName, env);
  if (type.startsWith("action.")) {
    return buildActionMessage(type as "action.created", "full", {
      ref: refFor(1), kind: "task", purpose: "task", status: type === "action.done" ? "closed" : type === "action.answered" ? "answered" : "open",
      title: "Example task", due: period, metric, period, assignee: somebody, askerName: "Sam Example", link: linkTo("/actions/1"), updatedAt: env.createdAt,
    }, { ...full, reason: type === "action.done" ? "done" : null, replyText: type === "action.answered" ? "Example reply" : null });
  }
  if (type === "value.unusual") return buildValueUnusualMessage({ metric, period, link }, env);
  if (type === "alert.fired") return buildAlertFiredMessage({ metric, period, value: "90", target: "100", condition: { kind: "below", level: "95" }, link }, env);
  if (type === "export.ready" || type === "export.failed") {
    return buildExportMessage(type, { exportId: "example", run: 1, counts: type === "export.ready" ? { rows: 10, metrics: 1, left_out: 0, files: 1, size_bytes: 1000 } : null, apiUrl: linkTo("/api/v1/exports/example/runs") }, env);
  }
  if ((WORKFLOW_EVENTS as readonly string[]).includes(type)) return buildJourneyMessage(type, { workflow: { id: 1, name: "Example workflow" }, period, link: linkTo("/workflows/1") }, full);
  const counted = VALUE_AFTER.includes(type);
  return buildJourneyMessage(type, {
    workflow: { id: 1, name: "Example workflow" }, metric, period, link, ...(counted ? { value: "90", target: "100" } : {}),
    ...(type === "value.submitted" ? { waiting: false } : {}), ...(type === "value.published" || type === "value.recorded" || type === "workflow.step" ? {} : { person: somebody }),
    ...(type === "workflow.step" ? { step: { name: "Fetch the CRM numbers" }, valueIn: false } : {}),
  }, full);
}
