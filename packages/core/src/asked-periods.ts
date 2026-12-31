// The periods Ziffr asked for and still waits on, as a personal form link may record them (GLOSSARY: Prompt, Token,
// Stand-in, Schedule). A Workflow asks for the period that ended last, while a form link on its own records the running
// one: this reads, from Ziffr's own Prompts, which periods this one Token's holder was asked for and has not answered.
// It also says whether the period that ended last is still missing, for a program's or a captured value that names
// no period (spec 0077). Internal to the core: it checks no Actor. Its callers hold the Token (the form link's page, the
// intake and the capture operation) or an Access Key that reads the Metric, and only periods come out of it, never a value or a person.
import { db } from "./db";
import { isArchived } from "./metric-row";
import { isPeriodStart, periodEnd, type YearStart } from "./periods";
import { isPracticeWorkspace } from "./practice";
import { periodsStillDue, scheduleReach } from "./schedule";
import { DEMO_WORKSPACE_ID } from "./team";
import type { Metric, SourceId, Token, WorkflowConfig } from "./types";
import { dueDate, workingPeriod } from "./workflow-rules";
import { openWorkflowRows } from "./workflow-rows";
import { workspaceToday } from "./workspace-clock";
import { allRows, mustRead } from "./workspace-data";

/** The most Prompts looked at for one form: far more than the reminders of every period the Schedule still reaches. */
const PROMPTS_READ = 1000;

/** Of one Metric, the first days of the periods up to the running one (`current`) that were asked of this Token and are
 * still due, newest first. A request counts only for the Token it was sent for: a Stand-in's Token takes the Prompts
 * sent in that submitter's place, a person's own Token the others. None for a Metric that takes no form values. */
export async function askedPeriods(ws: string, metric: Metric, token: Pick<Token, "submitter_id" | "stands_in_for">, current: string, yearStart: YearStart): Promise<string[]> {
  if (metric.formula || isArchived(metric) || !metric.sources.includes("web_form")) return [];
  const prompts = db().from("prompts").select("period_start").eq("workspace_id", ws).eq("metric_id", metric.id).eq("submitter_id", token.submitter_id).is("answered_at", null).lte("period_start", current);
  const mine = token.stands_in_for ? prompts.eq("stands_in_for", token.stands_in_for) : prompts.is("stands_in_for", null);
  const { data, error } = await mine.order("period_start", { ascending: false }).limit(PROMPTS_READ);
  // Never read as "nothing waiting": the value would then be recorded for the running period without a word.
  if (error) throw new Error("What was asked for could not be read. Try again in a moment.");
  // A Prompt from before the Metric's period was changed may name no period of it any more.
  const starts = [...new Set((data ?? []).map((p) => String(p.period_start)))].filter((s) => isPeriodStart(s, metric.period, yearStart));
  return periodsStillDue(ws, metric, starts);
}

/** One Metric a person records for: the Token they record by, the periods a form offers and those that hold a value. */
export type Recordable = { metric: Metric; token: Pick<Token, "stands_in_for">; starts: readonly string[]; has: { has(period: string): boolean } };

/** For each of these Metrics, by its id, the first day of the oldest period among those offered that the person was asked
 * for and still owes: where Record a value starts, and what the capture operation asks a sender who may not read the
 * Metric about (with nothing in `has`, so that no value is looked at). One read of the requests for all. A request
 * counts only for the Token it was sent for, as above. Internal to the core: it checks no Actor, and `person` must be
 * the one asking. */
export async function oldestAsked(ws: string, person: string, wanted: readonly Recordable[]): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  if (!wanted.length) return out;
  const rows = await allRows<{ metric_id: number; period_start: string; stands_in_for: string | null }>((from, to) =>
    mustRead(db().from("prompts").select("metric_id, period_start, stands_in_for").eq("workspace_id", ws).eq("submitter_id", person).in("metric_id", wanted.map((w) => w.metric.id)).is("answered_at", null).order("period_start").order("id").range(from, to), "What was asked for could not be read. Try again in a moment."),
  );
  if (!rows.length) return out;
  const reaches = await scheduleReach(ws);
  for (const { metric, token, starts, has } of wanted) {
    const found = rows.find((r) => r.metric_id === metric.id && (r.stands_in_for ?? null) === (token.stands_in_for ?? null) && starts.includes(r.period_start) && !has.has(r.period_start) && reaches(metric, r.period_start));
    if (found) out.set(metric.id, found.period_start);
  }
  return out;
}

const UNREAD = "Which periods are still missing could not be read. Try again in a moment.";

/** The first day of the period that ended last, when it has no value although the Metric's Workflow asks for it; null
 * otherwise, also without a Workflow and for a Metric that takes no values from `source`, the way the value came
 * (spec 0077, "which period"): the API unless a captured value says otherwise.
 * `today` is the Workspace's day. The Workflow asks for it when somebody was asked or the period has a state other than
 * locked; else when the Metric was there before the period ended and its Due Date was not over before it began following
 * a Workflow (as in workflow-engine.ts, dueBeforeFollowing; neither holds in the demo or a Practice Workspace). A period
 * that ended before the Metric was made waits until somebody is asked, so a new Metric's first value is taken at once.
 * Internal to the core: it checks no Actor, so the caller must know that its asker may read the Metric's values. */
export async function missingAskedPeriod(ws: string, metric: Metric, today: string, yearStart: YearStart, source: SourceId = "api"): Promise<string | null> {
  const { workflow_id: workflowId, created_at: made } = metric as Metric & { workflow_id?: number | null; created_at: string };
  if (!workflowId || metric.formula || isArchived(metric) || !metric.sources.includes(source)) return null;
  const period = workingPeriod(today, metric.period, yearStart);
  const [{ data: values }, { data: states }, { data: prompts }] = await Promise.all([
    mustRead(db().from("observations").select("id").eq("workspace_id", ws).eq("metric_id", metric.id).eq("period_start", period).limit(1), UNREAD),
    mustRead(db().from("period_states").select("state").eq("metric_id", metric.id).eq("period_start", period).limit(1), UNREAD),
    mustRead(db().from("prompts").select("id").eq("workspace_id", ws).eq("metric_id", metric.id).eq("period_start", period).is("update_request_id", null).limit(1), UNREAD),
  ]);
  if (values?.length || states?.[0]?.state === "locked") return null;
  if (states?.length || prompts?.length) return period;
  if (ws === DEMO_WORKSPACE_ID || (await isPracticeWorkspace(ws))) return period;
  if (periodEnd(period, metric.period) < (await workspaceToday(ws, new Date(made)))) return null;
  const { data: rows } = await mustRead(db().from("workflows").select("id, config").eq("workspace_id", ws).eq("id", workflowId), UNREAD);
  const flows = await openWorkflowRows(ws, rows);
  const config = flows?.[0]?.config as WorkflowConfig | undefined;
  if (!config) return null;
  const due = dueDate(period, metric.period, config);
  // Only a later start with a Workflow can still count, as far as the Audit Log tells.
  const { data: followed } = await mustRead(db().from("audit_events").select("at").eq("object_type", "metric").eq("object_id", String(metric.id)).eq("kind", "metric.workflow_set").order("at", { ascending: false }).limit(1), UNREAD);
  const since = (followed?.[0] as { at?: string } | undefined)?.at;
  return since && due < (await workspaceToday(ws, new Date(since))) ? null : period;
}
