// Runs the "Call a Webhook" step of a Workflow (GLOSSARY: Webhook, Workflow; spec 0148): once per Workflow and period,
// when the step's moment has come, it queues `workflow.step` for each Metric of the Workflow. SECURITY: the step holds no
// address. Only Workspace Webhooks it names hear it (and only while the Workflow's owner is an Owner or Admin), plus the
// Personal Webhooks of people who picked a Metric; what each message holds is judged when it is sent.
import type { Metric, Workflow, WorkflowStep } from "./types";
import type { YearStart } from "./periods";
import { periodEnd, shiftPeriod } from "./periods";
import { db } from "./db";
import { DEMO_WORKSPACE_ID } from "./team";
import { claimPauseNote } from "./checklist";
import { deliverNotice } from "./deliveries";
import { workflowPeriod } from "./checklist-rules";
import { callMoment } from "./workflow-rules";
import { queueWebhookEvents } from "./webhook-events";
import { NEEDS_COMPUTER } from "./computer-note";

type Step = Extract<WorkflowStep, { type: "call_webhook" }>;

/** A step that waited this many working days past a period's end is not caught up any more. */
const LATE_DAYS_MAX = 120;
/** How many periods are looked back at, newest first. */
const MAX_PERIODS_BACK = 12;

/** Runs the "Call a Webhook" steps of one Workflow as of a day. Returns what happened, in words. */
export async function runCallWebhooks(ws: string, wf: Workflow, metrics: Metric[], asOf: string, yearStart: YearStart): Promise<string[]> {
  // Nothing leaves the demo (as for Tell steps).
  const steps = wf.config.steps.filter((s): s is Step => s.type === "call_webhook");
  if (!steps.length || ws === DEMO_WORKSPACE_ID) return [];
  const mine = metrics.filter((m) => (m as Metric & { workflow_id?: number | null }).workflow_id === wf.id && !m.archived_at);
  const when = workflowPeriod(mine, asOf, yearStart);
  if (!when.ok) {
    if (await claimPauseNote(ws, wf.id, when.why)) {
      await deliverNotice(ws, { recipientId: wf.owner_id, senderId: null, subject: `${wf.name}: its Webhook step waits`, text: `The Webhook step of the Workflow ${wf.name} waits: ${when.why === "none" ? "it asks for no Metric" : "its Metrics do not all have the same period"}. It goes on when its Metrics agree on a period.\n\n${NEEDS_COMPUTER}`, link: `/workflows?id=${wf.id}` });
    }
    return [`${wf.name}: Webhook step waits`];
  }
  const { data: owner } = await db().from("memberships").select("role").eq("workspace_id", ws).eq("user_id", wf.owner_id).maybeSingle();
  const ownerMay = owner?.role === "owner" || owner?.role === "admin";
  const log: string[] = [];
  for (const step of steps) {
    let period = when.period;
    for (let n = 0; n < MAX_PERIODS_BACK; n++, period = shiftPeriod(period, when.span, -1)) {
      const end = periodEnd(period, when.span);
      if (callMoment({ from: "period_end", day: LATE_DAYS_MAX }, end, 0) < asOf) break;
      const moment = callMoment(step, end, wf.config.dueWorkingDays);
      // An earlier period only when its moment came after the step was added: a new step never calls for the past.
      if (asOf < moment || (n > 0 && step.addedOn !== undefined && moment < step.addedOn)) continue;
      const { data: claimed, error } = await db().rpc("claim_workflow_step", { p_workspace: ws, p_workflow: wf.id, p_step: step.id, p_period: period, p_kind: "call_webhook" });
      if (error) throw new Error("The step could not be claimed.");
      // The latest period whose moment has come was already called: older ones are left alone.
      if (claimed === null) break;
      const sent = await queueWebhookEvents(ws, "workflow.step", { type: "workflow" }, mine.map((m) => ({ metricId: m.id, period, workflowId: wf.id, stepId: step.id, named: ownerMay ? step.webhooks : [] })));
      await db().from("workflow_step_runs").update({ sent }).eq("id", claimed as number);
      log.push(`${wf.name}: Webhook step called for ${mine.length} Metric${mine.length === 1 ? "" : "s"}`);
      break;
    }
  }
  return log;
}
