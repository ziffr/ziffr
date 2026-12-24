// How many Metrics are collected and processed, changed at once (GLOSSARY: Workflow, Period, Submission Rule, Value Note,
// Forecast; spec 0138): three kinds of the batch in metric-bulk. Security: every write is setMetricWorkflow or
// updateMetricDetails, which decide who may and what fits; the preview runs the same checks as a dry run, so it gives the
// reason a save would and no other. Only Metrics the actor sees reach this file. No kind sends a message.
import { ASK_NOTE, ASK_NOTE_SETTING, isAskNote, type AskNote } from "./ask-note";
import { Forbidden, Refused, type Actor } from "./actor";
import { db } from "./db";
import { hasRunningTotals } from "./lock-wait";
import type { ChangeKind, ChangePlan } from "./metric-bulk-kinds";
import { updateMetricDetails, type MetricDetails } from "./metrics";
import { PERIODS } from "./periods";
import type { Metric, Period, SubmissionRule } from "./types";
import { setMetricWorkflow, WorkflowRefused } from "./workflows";

/** A value the chosen Metrics share, or "mixed" where they differ. */
export type Shared<T> = T | "mixed";

const shared = <T>(values: T[]): Shared<T> => (values.length && values.every((v) => v === values[0]) ? values[0] : "mixed");

const workflowOf = (m: Metric) => (m as Metric & { workflow_id?: number | null }).workflow_id ?? null;
const calculated = (m: Metric) => Boolean(m.formula) || Boolean(m.total);
const cannot = (reason: string): ChangePlan => ({ outcome: "cannot", reason });
const NOT_EDITOR = "Only the Metric's owner and its Editors change this.";

/** A refusal in the words the core gave it; anything unexpected is thrown on. */
function words(e: unknown, forbidden: string): string {
  if (e instanceof Refused || e instanceof WorkflowRefused) return e.message;
  if (e instanceof Forbidden) return e.message === "Forbidden" || e.message.startsWith("Only the Metric's owner and its Editors") ? forbidden : e.message;
  // Exactly Error: the core's plain refusals, not a TypeError or a provider's error.
  if (e instanceof Error && Object.getPrototypeOf(e) === Error.prototype && e.message) return e.message;
  throw e;
}

/** Runs a dry run; null when the core would take the change. */
async function why(check: Promise<void>, forbidden: string): Promise<string | null> {
  try {
    await check;
    return null;
  } catch (e) {
    return words(e, forbidden);
  }
}

/** The same check before an Undo or Redo writes, so its reason reaches the person in the core's words. */
async function must(check: Promise<void>, forbidden: string): Promise<void> {
  const reason = await why(check, forbidden);
  if (reason) throw new Refused(reason);
}

// ── Workflow ────────────────────────────────────────────────────────────────

type WorkflowInput = { workflowId: number | null };
type WorkflowRecord = { from: number | null; to: number | null };

const NOT_OWNER = "Only the Metric's owner chooses its Workflow.";

/** setMetricWorkflow, written only while the Metric still has `from`. */
async function assign(actor: Actor, metricId: number, from: number | null, to: number | null): Promise<void> {
  await must(setMetricWorkflow(actor, metricId, to, { dryRun: true }), "That Workflow cannot be chosen.");
  await setMetricWorkflow(actor, metricId, to, { from });
}

const workflow: ChangeKind<WorkflowInput, null, WorkflowRecord> = {
  parse(input) {
    const id = (input as { workflowId?: unknown } | null)?.workflowId;
    if (id !== null && !(Number.isSafeInteger(id) && (id as number) > 0)) throw new Refused("Pick a Workflow, or none.");
    return { workflowId: id as number | null };
  },
  load: async () => null,
  async plan(actor, _c, m, { workflowId }) {
    if (m.formula) return cannot("A calculated Metric has no Workflow.");
    if (m.owner_id !== actor.personId) return cannot(NOT_OWNER);
    if (workflowOf(m) === workflowId) return { outcome: "already" };
    const reason = await why(setMetricWorkflow(actor, m.id, workflowId, { dryRun: true }), "That Workflow cannot be chosen.");
    return reason ? cannot(reason) : { outcome: "change" };
  },
  async apply(actor, _c, m, { workflowId }) {
    const from = workflowOf(m);
    await assign(actor, m.id, from, workflowId);
    return { from, to: workflowId };
  },
  async found(_actor, _c, before, now, { workflowId }) {
    const from = workflowOf(before);
    return from !== workflowId && workflowOf(now) === workflowId ? { from, to: workflowId } : null;
  },
  async undo(actor, _c, m, { from, to }) {
    if (workflowOf(m) !== to) return false;
    // Taking the Workflow off again would publish these, which the person was never warned about.
    if (from === null && (await hasRunningTotals(m.id))) throw new Refused("It has running totals waiting for their Due Date, which would be published without a Workflow, so its Workflow was kept.");
    await assign(actor, m.id, to, from);
    return true;
  },
  async redo(actor, _c, m, record) {
    if (workflowOf(m) !== record.from) return null;
    await assign(actor, m.id, record.from, record.to);
    return record;
  },
  // Every Workflow of the Workspace by name, as the dropdown on a Metric's page has them; Guests never get here.
  async describe(actor, _c, metrics) {
    const { data, error } = await db().from("workflows").select("id, name").eq("workspace_id", actor.workspaceId).order("id");
    if (error) throw new Error("The Workflows could not be read.");
    return { workflows: (data ?? []).map((w) => ({ id: Number(w.id), name: String(w.name) })), now: shared(metrics.filter((m) => !m.formula).map(workflowOf)) };
  },
};

// ── Period and collecting: fields of updateMetricDetails ───────────────────

/** The fields these two kinds write, under the names updateMetricDetails takes. */
type Fields = Pick<MetricDetails, "period" | "submissionRule" | "askNote" | "acceptsFuture">;
type FieldRecord = { before: Fields; after: Fields };

const READ: { [K in keyof Fields]-?: (m: Metric) => Fields[K] } = {
  period: (m) => m.period,
  submissionRule: (m) => m.submission_rule,
  askNote: (m) => m.ask_note,
  acceptsFuture: (m) => m.accepts_future === true,
};

const keys = (f: Fields) => Object.keys(f) as (keyof Fields)[];
const holds = (m: Metric, f: Fields) => keys(f).every((k) => READ[k](m) === f[k]);

/** updateMetricDetails, written only while the Metric still has `from`. */
async function write(actor: Actor, metricId: number, from: Fields, patch: Fields): Promise<void> {
  await must(updateMetricDetails(actor, metricId, patch, { dryRun: true, from }), NOT_EDITOR);
  await updateMetricDetails(actor, metricId, patch, { from });
}

/** What the person set that the Metric does not have yet, and what it has now. */
function difference(m: Metric, wanted: Fields): FieldRecord {
  const changed = keys(wanted).filter((k) => READ[k](m) !== wanted[k]);
  return { before: Object.fromEntries(changed.map((k) => [k, READ[k](m)])), after: Object.fromEntries(changed.map((k) => [k, wanted[k]])) };
}

/** A kind that sets fields of a Metric's description: only those given, and Undo only while each still is as written. */
function fields(parse: (input: unknown) => Fields, refuse: (m: Metric) => string | null, describe: (metrics: Metric[]) => unknown): ChangeKind<Fields, null, FieldRecord> {
  return {
    parse,
    load: async () => null,
    async plan(actor, _c, m, wanted) {
      const no = refuse(m);
      if (no) return cannot(no);
      // Run even when nothing differs: it is also what says who may not.
      const reason = await why(updateMetricDetails(actor, m.id, wanted, { dryRun: true }), NOT_EDITOR);
      if (reason) return cannot(reason);
      return { outcome: holds(m, wanted) ? "already" : "change" };
    },
    async apply(actor, _c, m, wanted) {
      const record = difference(m, wanted);
      if (!keys(record.after).length) return null;
      await updateMetricDetails(actor, m.id, record.after, { from: record.before });
      return record;
    },
    async found(_actor, _c, before, now, wanted) {
      const record = difference(before, wanted);
      return keys(record.after).length && holds(now, record.after) ? record : null;
    },
    async undo(actor, _c, m, { before, after }) {
      if (!holds(m, after)) return false;
      await write(actor, m.id, after, before);
      return true;
    },
    async redo(actor, _c, m, record) {
      if (!holds(m, record.before)) return null;
      await write(actor, m.id, record.before, record.after);
      return record;
    },
    describe: (_actor, _c, metrics) => describe(metrics),
  };
}

const period = fields(
  (input) => {
    const p = (input as { period?: unknown } | null)?.period;
    if (!PERIODS.includes(p as Period)) throw new Refused("Pick a period.");
    return { period: p as Period };
  },
  () => null,
  (metrics) => ({ period: shared(metrics.map((m) => m.period)) }),
);

const RULES: readonly SubmissionRule[] = ["overwrite", "reject", "add", "keep_both"];

const collecting = fields(
  (input) => {
    const i = (input ?? {}) as { submissionRule?: unknown; askNote?: unknown; acceptsFuture?: unknown };
    const out: Fields = {};
    if (i.submissionRule !== undefined) {
      if (!RULES.includes(i.submissionRule as SubmissionRule)) throw new Refused("Pick how a period's value is made.");
      out.submissionRule = i.submissionRule as SubmissionRule;
    }
    if (i.askNote !== undefined) {
      if (!isAskNote(i.askNote)) throw new Refused(`${ASK_NOTE_SETTING} takes ${ASK_NOTE.join(", ")}.`);
      out.askNote = i.askNote as AskNote;
    }
    if (i.acceptsFuture !== undefined) {
      if (typeof i.acceptsFuture !== "boolean") throw new Refused("Accepting future periods is on or off.");
      out.acceptsFuture = i.acceptsFuture;
    }
    if (!keys(out).length) throw new Refused("Set at least one of the fields.");
    return out;
  },
  (m) => (calculated(m) ? "A calculated Metric takes no values, so there is nothing to collect." : null),
  (metrics) => {
    const taking = metrics.filter((m) => !calculated(m));
    return { submissionRule: shared(taking.map((m) => m.submission_rule)), askNote: shared(taking.map((m) => m.ask_note)), acceptsFuture: shared(taking.map((m) => m.accepts_future === true)) };
  },
);

/** The process kinds of the registry (metric-bulk-kinds). */
export const PROCESS_KINDS = { workflow, period, collecting } as const;
