// Giving the person of a new Practice Workspace work of their own (spec 0063; GLOSSARY: Practice Workspace, Made-up
// Person): the copy of the demo leaves every number to made-up people, so nothing would ever be asked of the one real
// person. Here they become a Submitter of a few weekly and monthly Metrics, an Approver where those have approval, and
// get a Question and a Task. SECURITY: every write is to the new Workspace, which the caller has just made; who may
// receive anything is not changed (practice.ts), and what is sent meanwhile is held in the Outbox.
import type { Actor } from "./actor";
import { db } from "./db";
import { yearStartFor } from "./fiscal-year";
import { addSubmitters, metricEffects, setMetricSources } from "./metrics";
import { CURRENT_PERIOD, periodStart } from "./periods";
import { ask } from "./questions";
import type { Period, WorkflowConfig } from "./types";
import { openWorkflowRows } from "./workflow-rows";
import { saveWorkflow } from "./workflows";
import { workspaceToday } from "./workspace-clock";

const PER_PERIOD = 3;

/** Makes the person Submitter (and Approver) of up to 3 weekly and 3 monthly Metrics that are due now, lets those take
 * answers on the Web form, Slack and Telegram, and addresses a Question and a Task to them. */
export async function involvePerson(actor: Actor): Promise<void> {
  const ws = actor.workspaceId;
  const today = await workspaceToday(ws);
  const { data: metrics } = await db().from("metrics").select("id, period, sources, workflow_id, owner_id").eq("workspace_id", ws).eq("kind", "number").is("formula", null).is("archived_at", null).in("period", ["week", "month"]).order("workflow_id", { nullsFirst: false }).order("id").limit(200);
  const chosen: { id: number; period: string; every: Period; sources: string[]; workflowId: number | null }[] = [];
  const count: Record<string, number> = { week: 0, month: 0 };
  for (const m of metrics ?? []) {
    const period = m.period as Period;
    if (count[period] >= PER_PERIOD) continue;
    const start = periodStart(today, period, await yearStartFor(ws, period));
    const { data: in_ } = await db().from("observations").select("id").eq("workspace_id", ws).eq("metric_id", m.id).eq("period_start", start).limit(1);
    if (in_?.length) continue;
    count[period]++;
    chosen.push({ id: m.id as number, period: start, every: period, sources: (m.sources as string[] | null) ?? [], workflowId: m.workflow_id as number | null });
  }
  for (const m of chosen) {
    // The first request is made with the others of the day, after this.
    await addSubmitters(actor, m.id, [actor.personId], { ...metricEffects, promptSubmitter: async () => false });
    // The Web form too: a Metric that otherwise takes only email or a chat app may have no way to reach them here.
    await setMetricSources(actor, m.id, [...new Set([...m.sources, "slack", "telegram", "web_form"])]);
  }
  await approveToo(actor, new Set(chosen.flatMap((m) => m.workflowId ?? [])));
  await askThem(actor, chosen);
}

/** Adds the person to the Approvers of these Workflows' approval steps. */
async function approveToo(actor: Actor, workflowIds: Set<number>): Promise<void> {
  if (!workflowIds.size) return;
  const { data } = await db().from("workflows").select("id, name, owner_id, config").eq("workspace_id", actor.workspaceId).in("id", [...workflowIds]);
  for (const w of await openWorkflowRows(actor.workspaceId, data)) {
    const config = w.config as WorkflowConfig;
    if (!config.steps.some((s) => s.type === "approve")) continue;
    // Where the person is told "All values are in" they must be able to get there: a made-up Approver never answers, so
    // the person is the only one, and an Unusual Value of their own comes back to them as a Self-check.
    const theirs = config.steps.some((s) => s.type === "tell" && s.condition.kind === "all_values_in" && s.people.includes(actor.personId));
    const steps = config.steps.map((s) => (s.type !== "approve" ? s : theirs ? { ...s, approvers: [actor.personId], ...(s.standIns ? { standIns: {} } : {}) } : s.approvers.includes(actor.personId) ? s : { ...s, approvers: [...s.approvers, actor.personId] }));
    await saveWorkflow(actor, Number(w.id), String(w.name), { ...config, steps }, { message: "Added you as Approver" });
  }
}

/** A Question and a Task for the person, from a made-up Submitter of the Metric each is about. */
async function askThem(actor: Actor, chosen: readonly { id: number; period: string; every: Period }[]): Promise<void> {
  const today = await workspaceToday(actor.workspaceId);
  const due = new Date(Date.parse(today) + 5 * 86400000).toISOString().slice(0, 10);
  const wanted = [
    { kind: "question" as const, text: (every: Period) => `Is there anything behind ${CURRENT_PERIOD[every]}’s figure that we should know?` },
    { kind: "task" as const, text: () => "Please add a short note to this number before we meet." },
  ];
  for (const m of chosen) {
    const next = wanted[0];
    if (!next) return;
    const { data: from } = await db().from("tokens").select("submitter_id").eq("workspace_id", actor.workspaceId).eq("metric_id", m.id).neq("submitter_id", actor.personId).is("stands_in_for", null).limit(1).maybeSingle();
    if (!from) continue;
    await ask({ personId: from.submitter_id as string, workspaceId: actor.workspaceId, role: "member" }, { metricId: m.id, assigneeId: actor.personId, period: m.period, text: next.text(m.every), kind: next.kind, ...(next.kind === "task" ? { due } : {}) });
    wanted.shift();
  }
}
