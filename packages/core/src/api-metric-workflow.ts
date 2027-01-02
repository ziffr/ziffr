// A Metric's Workflow for programs and assistants (GLOSSARY: Workflow, Due Date, Access Key; ticket #612). A key with
// metrics:edit gives a Metric of its creator's one of the creator's own Workflows, or none, through the same
// setMetricWorkflow as the Workflow dropdown in the app, so only the Metric's owner may and a Derived Metric has none.
// A Workflow with an Approve or Tell step decides who sees a value before it is published or who is told about it, so
// a key joins or leaves one only with the scope and the kind of key that may choose those people (the same rule as for
// changing such a Workflow). Reading says only the Workflow's name and the next Due Date.
import { isFedMetric } from "./feed-people";
import { assertScope, Forbidden, type Actor, type KeyActor } from "./actor";
import { db } from "./db";
import { yearStartFor } from "./fiscal-year";
import { periodEnd, periodStart, shiftPeriod, type YearStart } from "./periods";
import { openWorkflowRow, openWorkflowRows } from "./workflow-rows";
import { WorkflowRefused, hasPeopleStep, loosening } from "./workflows";
import { dueDate, workingPeriod } from "./workflow-rules";
import { localTime, workspaceClock } from "./workspace-clock";
import { askingHour, nextAskingRun } from "./asking-schedule";
import type { AskingSchedule, Metric, WorkflowConfig } from "./types";

/** Thrown when a Workflow cannot be given to a Metric for its content (none by that name, two by that name, one the
 * key may not use); the API answers 422 with the message, as for any WorkflowRefused (which it also is: the Metric's
 * Workflow changed between the check and the write). */
export class WorkflowChoiceRefused extends WorkflowRefused {
  constructor(message: string) {
    super(message);
    this.name = "WorkflowChoiceRefused";
  }
}

/** A Metric's Workflow as programs see it: its id and name, and whether the key's creator owns it. */
export type ApiMetricWorkflow = { id: number; name: string; yours: boolean };

/** The next day a value is due: the Due Date of the period Ziffr asks for next, and that period's first day. */
export type ApiNextDue = { date: string; period: string };

/** When the Workflow next asks for values: the day, the whole hour and the time zone both are in. */
export type ApiNextAsked = { day: string; hour: number; time_zone: string };

/** What a Workflow reference names: its id (a number) or its exact name (not case sensitive). */
export type WorkflowRef = number | string;

/** The creator's own Workflow a program named, by id or exact name; nobody else's, as for the Workflow endpoints. */
async function ownWorkflow(creator: Actor, ref: WorkflowRef): Promise<{ id: number; name: string; config: WorkflowConfig }> {
  const rows = (await db().from("workflows").select("id, name, owner_id, config").eq("workspace_id", creator.workspaceId).eq("owner_id", creator.personId)).data ?? [];
  const mine = await openWorkflowRows(creator.workspaceId, rows);
  const named = typeof ref === "string" ? mine.filter((w) => String(w.name).trim().toLowerCase() === ref.trim().toLowerCase()) : [];
  // A name first, then the id: assistants send ids as text too (ticket #3637).
  const found = named.length ? named : mine.filter((w) => String(w.id) === String(ref).trim());
  if (found.length > 1) throw new WorkflowChoiceRefused(`You own more than one Workflow called "${String(ref)}"; name it by its id (list_workflows).`);
  if (!found.length) throw new WorkflowChoiceRefused("You own no such Workflow. Name one of yours by its id or exact name (list_workflows), or null for none.");
  const w = found[0];
  return { id: w.id as number, name: String(w.name), config: w.config as WorkflowConfig };
}

/** Whether this key may choose who approves and who is told (see api-workflows); a person's own Actor always may. */
async function mayChoosePeople(actor: Actor | KeyActor): Promise<boolean> {
  if (!actor.key) return true;
  if (!actor.key.scopes.includes("workflows:people")) return false;
  const { data: key } = await db().from("access_keys").select("kind, revoked_at").eq("id", Number(actor.key.id)).eq("workspace_id", actor.workspaceId).maybeSingle();
  return Boolean(key && key.kind === "program" && !key.revoked_at);
}

/** Checks everything about giving the Metric this Workflow (or none) before anything is written; a refusal changes
 * nothing. Returns the Workflow's id (null for none) and the one the Metric has now, which the write insists on. */
export async function checkWorkflowChoice(actor: Actor | KeyActor, creator: Actor, metric: Pick<Metric, "id" | "owner_id" | "formula">, ref: WorkflowRef | null, opts: { noPeopleSteps?: boolean } = {}): Promise<{ id: number | null; from: number | null }> {
  assertScope(actor, "metrics:edit");
  if (metric.formula) throw new WorkflowChoiceRefused("A Derived Metric is computed; it has no Workflow.");
  if (metric.owner_id !== creator.personId) throw new Forbidden("Only the Metric's owner sets its Workflow.");
  // A yes in chat (spec 0138) never starts or ends Approvals or telling: the list there cannot show what that does.
  const people = !opts.noPeopleSteps && (await mayChoosePeople(actor));
  let target: number | null = null;
  let next: WorkflowConfig | null = null;
  if (ref !== null) {
    const w = await ownWorkflow(creator, ref);
    if (!people && hasPeopleStep(w.config)) throw new WorkflowChoiceRefused(opts.noPeopleSteps ? "Its new Workflow has an Approve, Tell, checklist or Send Snapshot step, which decides who sees its values. Do it in Ziffr." : "This key cannot put a Metric into a Workflow that has an Approve, Tell, checklist or Send Snapshot step: that decides who sees its values. Do it in Ziffr.");
    target = w.id;
    next = w.config;
  }
  // Leaving such a Workflow (for none or another) would drop its Approvals or its lock, so it is the same decision.
  const { data: row } = await db().from("metrics").select("workflow_id").eq("id", metric.id).eq("workspace_id", creator.workspaceId).maybeSingle();
  const current = (row?.workflow_id as number | null | undefined) ?? null;
  if (current !== null && current !== target && !people) {
    const w = await openWorkflowRow(creator.workspaceId, (await db().from("workflows").select("id, config").eq("id", current).eq("workspace_id", creator.workspaceId).maybeSingle()).data);
    if (w && hasPeopleStep(w.config as WorkflowConfig)) throw new WorkflowChoiceRefused(opts.noPeopleSteps ? "Its Workflow has an Approve, Tell, checklist or Send Snapshot step, so leaving it would drop its Approvals. Do it in Ziffr." : "This key cannot take a Metric out of a Workflow that has an Approve, Tell, checklist or Send Snapshot step: that would drop its Approvals. Do it in Ziffr.");
    const why = w && loosening(w.config as WorkflowConfig, next);
    if (why) throw new WorkflowChoiceRefused(why);
  }
  return { id: target, from: current };
}

/** Whether the Metric's Workflow holds back Unusual Values by its Target; one that cannot be read counts as one that does. */
async function holdsByTarget(ws: string, metricId: number): Promise<boolean> {
  const { data: row, error } = await db().from("metrics").select("workflow_id").eq("id", metricId).eq("workspace_id", ws).maybeSingle();
  if (error) return true;
  if (!row?.workflow_id) return false;
  const w = await openWorkflowRow(ws, (await db().from("workflows").select("id, config").eq("id", row.workflow_id).eq("workspace_id", ws).maybeSingle()).data);
  if (!w) return true;
  const steps = (w.config as WorkflowConfig | undefined)?.steps ?? [];
  return steps.some((x) => x.type === "approve" && x.values !== "every") && steps.some((x) => x.type === "check" && x.outsideTarget);
}

/** A Target's bounds for one period, or the Target Range itself. */
type Bounds = { min: number | null; max: number | null };

/** Whether `next` lets a value through that `was` holds back. */
const looserBounds = ({ was, next }: { was: Bounds; next: Bounds }) =>
  (was.min !== null && (next.min === null || next.min < was.min)) || (was.max !== null && (next.max === null || next.max > was.max));

/** Why this change of what a Metric's values are judged against is refused, or null: where its Workflow holds back
 * values outside the Target, only someone who may choose who approves widens or removes it, or turns its Polarity to or
 * from "lower is better" (which changes the bound a Target Series sets). `noPeopleSteps` (a yes in chat) never may. */
export async function targetLoosening(actor: Actor | KeyActor, metric: Pick<Metric, "id" | "polarity">, change: { bounds?: { was: Bounds; next: Bounds }[]; polarity?: unknown }, opts: { noPeopleSteps?: boolean } = {}): Promise<string | null> {
  const flips = typeof change.polarity === "string" && (change.polarity === "lower") !== (metric.polarity === "lower");
  if (!flips && !change.bounds?.some(looserBounds)) return null;
  if (!opts.noPeopleSteps && (await mayChoosePeople(actor))) return null;
  if (!(await holdsByTarget(actor.workspaceId, metric.id as number))) return null;
  return "This Metric's Workflow holds back values outside the target, so the target cannot be widened or removed here, nor its direction turned; do it in Ziffr.";
}

/** The first period, from the last one that ended, whose Due Date is today or later and that a Schedule would list
 * (schedule.ts): no value is in, and it ended on or after the day the Metric and the actor's own Token existed, or
 * somebody was asked for it. An earlier one Ziffr may never ask for, so it is never called due. Reads periods only. */
async function nextDue(ws: string, personId: string, metric: Pick<Metric, "id" | "period">, cfg: WorkflowConfig, clock: { today: string; timeZone: string; made: string; yearStart: YearStart }): Promise<ApiNextDue | null> {
  const { today, timeZone, made, yearStart } = clock;
  const [{ data: tokens }, { data: prompts }] = await Promise.all([
    db().from("tokens").select("created_at").eq("workspace_id", ws).eq("metric_id", metric.id).eq("submitter_id", personId).is("stands_in_for", null),
    db().from("prompts").select("period_start").eq("workspace_id", ws).eq("metric_id", metric.id).is("answered_at", null).order("period_start", { ascending: false }).limit(500),
  ]);
  const since = [made, tokens?.[0]?.created_at as string | undefined].flatMap((at) => (at ? [localTime(new Date(at), timeZone).day] : [])).sort().at(-1)!;
  const asked = new Set((prompts ?? []).map((p) => String(p.period_start)));
  let start = workingPeriod(today, metric.period, yearStart);
  // Far enough for the longest Due Date (30 working days) of a daily Metric.
  for (let i = 0; i < 60; i++, start = periodStart(shiftPeriod(start, metric.period, 1), metric.period, yearStart)) {
    const date = dueDate(start, metric.period, cfg);
    if (date < today || (periodEnd(start, metric.period) < since && !asked.has(start))) continue;
    const { data: values } = await db().from("observations").select("id").eq("workspace_id", ws).eq("metric_id", metric.id).eq("period_start", start).limit(1);
    if (!values?.length) return { date, period: start };
  }
  return null;
}

/** A Metric's Workflow and its next Due Date for the Metric page's answer to a program: both null without a Workflow,
 * for a Derived or an Archived Metric (nothing is asked for). The next Due Date is nextDue's. */
export async function workflowFacts(actor: Actor | KeyActor, metric: Pick<Metric, "id" | "period" | "formula" | "archived_at">, now = new Date()): Promise<{ workflow: ApiMetricWorkflow | null; next_due: ApiNextDue | null; next_asked: ApiNextAsked | null }> {
  const ws = actor.workspaceId;
  const { data: row } = await db().from("metrics").select("workflow_id, created_at").eq("id", metric.id).eq("workspace_id", ws).single();
  const id = (row?.workflow_id as number | null) ?? null;
  if (id === null) return { workflow: null, next_due: null, next_asked: null };
  const w = await openWorkflowRow(ws, (await db().from("workflows").select("id, name, owner_id, config").eq("id", id).eq("workspace_id", ws).maybeSingle()).data);
  if (!w) return { workflow: null, next_due: null, next_asked: null };
  const workflow = { id, name: String(w.name), yours: w.owner_id === actor.personId };
  if (metric.formula || metric.archived_at) return { workflow, next_due: null, next_asked: null };
  const yearStart = await yearStartFor(ws, metric.period);
  const { timeZone, runHour } = await workspaceClock({ personId: actor.personId, workspaceId: ws, role: "member" });
  const local = localTime(now, timeZone);
  const today = local.day;
  const cfg = w.config as WorkflowConfig;
  // Without an Asking Schedule of its own a Workflow asks with the Workspace's daily run.
  const asking: AskingSchedule = cfg.asking ?? { hour: null, days: { kind: "every_day" } };
  const askDay = nextAskingRun(asking, runHour, local);
  const next_asked = askDay && !(await isFedMetric(metric.id)) ? { day: askDay, hour: askingHour(asking, runHour), time_zone: timeZone } : null;
  const next_due = await nextDue(ws, actor.personId, metric, cfg, { today, timeZone, made: String(row!.created_at), yearStart });
  return { workflow, next_due, next_asked };
}
