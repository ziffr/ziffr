// Starting a Workflow by a Webhook call (GLOSSARY: Webhook, Workflow; spec 0149, extending the incoming side of 0034).
// An Owner or Admin picks, per Workflow, which of the Workspace's Webhooks may start it; off until then. The call is
// judged by webhook-inbound.ts (signature, fresh timestamp, no replay, rate limit, trial and Practice rules) before it
// comes here. SECURITY: the switch is its own table, written only here for a signed-in Owner or Admin, never for an
// Access Key, an assistant or the demo, so no template, Pack, import or export carries it. A start does what Run now does,
// on the same once-a-day claim, and nothing else: it approves and records nothing and changes no Workflow. It answers
// only whether it ran, and every refusal is the same, so a leaked secret learns nothing about people, Metrics or ids.
import type { Actor, WebhookActor } from "./actor";
import { audit, recordAudit } from "./audit-log";
import { db } from "./db";
import { refusesOutsideStart, runClaimedAskingDay } from "./scheduled-runs";
import { DEMO_WORKSPACE_ID } from "./team";
import type { WorkflowConfig } from "./types";
import { assertManagesWebhooks, mayManageWebhooks } from "./webhooks";
import { openWorkflowRow } from "./workflow-rows";
import { localTime } from "./workspace-clock";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Most Webhooks one Workflow can be started by. */
export const WORKFLOW_START_WEBHOOKS_MAX = 10;

/** What the Workflow editor shows of the switch: the Workspace's Webhooks by name and those picked. */
export type WorkflowStartChoices = { webhooks: { id: string; name: string; enabled: boolean }[]; picked: string[] };

const isId = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0 && v <= 2_147_483_647;

async function workflowOf(workspaceId: string, id: unknown) {
  if (!isId(id)) return null;
  const { data } = await db().from("workflows").select("id, name, config").eq("id", id).eq("workspace_id", workspaceId).maybeSingle();
  return data;
}

/** The switch of one Workflow, for those who may set it; null for everyone else, who is shown nothing. */
export async function workflowStartChoices(actor: Actor, workflowId: number): Promise<WorkflowStartChoices | null> {
  if (!mayManageWebhooks(actor) || !(await workflowOf(actor.workspaceId, workflowId))) return null;
  const [hooks, picked] = await Promise.all([
    db().from("webhooks").select("id, name, disabled_at").eq("workspace_id", actor.workspaceId).is("owner_id", null).order("created_at"),
    db().from("workflow_webhook_starts").select("webhook_id").eq("workspace_id", actor.workspaceId).eq("workflow_id", workflowId),
  ]);
  if (hooks.error || picked.error) throw new Error("The Webhooks could not be read.");
  return {
    webhooks: (hooks.data ?? []).map((w) => ({ id: String(w.id), name: String(w.name), enabled: !w.disabled_at })),
    picked: (picked.data ?? []).map((r) => String(r.webhook_id)),
  };
}

/** Sets which of the Workspace's Webhooks may start a Workflow; none switches it off. Owners and Admins, signed in. */
export async function setWorkflowStartWebhooks(actor: Actor, workflowId: number, webhookIds: unknown): Promise<void> {
  assertManagesWebhooks(actor);
  const wf = await workflowOf(actor.workspaceId, workflowId);
  if (!wf) throw new Error("There is no such Workflow.");
  const ids = [...new Set((Array.isArray(webhookIds) ? webhookIds : []).filter((x): x is string => typeof x === "string" && UUID.test(x)).map((x) => x.toLowerCase()))];
  if (!Array.isArray(webhookIds) || ids.length > WORKFLOW_START_WEBHOOKS_MAX) throw new Error(`Pick at most ${WORKFLOW_START_WEBHOOKS_MAX} Webhooks.`);
  // Only the Workspace's own Webhooks: a Personal Webhook starts nothing.
  const { data: ours, error } = ids.length ? await db().from("webhooks").select("id").eq("workspace_id", actor.workspaceId).is("owner_id", null).in("id", ids) : { data: [], error: null };
  if (error || (ours?.length ?? 0) !== ids.length) throw new Error("Pick Webhooks of this Workspace.");
  const { data: had } = await db().from("workflow_webhook_starts").select("webhook_id").eq("workspace_id", actor.workspaceId).eq("workflow_id", wf.id);
  const was = (had ?? []).map((r) => String(r.webhook_id));
  const added = ids.filter((x) => !was.includes(x));
  const removed = was.filter((x) => !ids.includes(x));
  if (!added.length && !removed.length) return;
  if (removed.length) {
    const { error: e } = await db().from("workflow_webhook_starts").delete().eq("workspace_id", actor.workspaceId).eq("workflow_id", wf.id).in("webhook_id", removed);
    if (e) throw new Error("This could not be saved.");
  }
  if (added.length) {
    const { error: e } = await db().from("workflow_webhook_starts").upsert(added.map((webhook_id) => ({ workspace_id: actor.workspaceId, workflow_id: wf.id, webhook_id })), { ignoreDuplicates: true });
    if (e) throw new Error("This could not be saved.");
  }
  await audit(actor, { kind: "workflow.webhook_start_set", object: { type: "workflow", id: wf.id as number, name: String(wf.name) }, details: { added: added.length, removed: removed.length, added_ids: added, removed_ids: removed } });
}

/** Starts a Workflow for a Webhook call that webhook-inbound.ts has taken: today's Prompts, reminders and escalations,
 * once a day. `ran: false` when today's run was done already. Null for everything that does not fit (not switched on for
 * this Webhook, no such Workflow, a Personal Webhook, the demo), which the route refuses like an unknown Webhook.
 * `workflowId` is untrusted. */
export async function startWorkflowByWebhook(actor: WebhookActor, workflowId: unknown): Promise<{ ran: boolean } | null> {
  const ws = actor.workspaceId;
  if (actor.owner || ws === DEMO_WORKSPACE_ID || !isId(workflowId)) return null;
  const [{ data: on }, { data: space }, sealed] = await Promise.all([
    db().from("workflow_webhook_starts").select("workflow_id").eq("workspace_id", ws).eq("workflow_id", workflowId).eq("webhook_id", actor.webhookId).maybeSingle(),
    db().from("workspaces").select("time_zone, closed_by_admin_at, showcase_id, importing_at").eq("id", ws).maybeSingle(),
    workflowOf(ws, workflowId),
  ]);
  // The same Workspaces the clock leaves alone (runDueWorkspaces).
  if (!on || !space || !sealed || refusesOutsideStart(space)) return null;
  const wf = await openWorkflowRow(ws, sealed);
  if (!wf) return null;
  const day = localTime(new Date(), String(space.time_zone)).day;
  const { data: runId, error } = await db().rpc("claim_workflow_start", { p_workspace: ws, p_workflow: workflowId, p_day: day, p_scheduled: Boolean((wf.config as WorkflowConfig).asking) });
  if (error) throw new Error("The run could not be claimed.");
  if (runId === null) return { ran: false };
  // Recorded before the run, so a run that fails is in the log too.
  await recordAudit(ws, null, { kind: "workflow.started_by_webhook", object: { type: "workflow", id: workflowId, name: String(sealed.name) }, details: { day, webhook_id: actor.webhookId, webhook: actor.name } }, `Webhook ${actor.name}`);
  await runClaimedAskingDay(runId as number, ws, workflowId, day);
  return { ran: true };
}
