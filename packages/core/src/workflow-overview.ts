// The Workflows overview and the plain-language summary of one Workflow's rule (GLOSSARY: Workflow, Due Date,
// Submitter). Pure: everything is worked out from what the page was already given (`workflowsView`), which holds only
// what the viewer may see, so nothing here can tell more than that. No read per row.
import { dueDate, stepLabel, workingPeriod } from "./workflow-rules";
import { periodLabel, shiftPeriod, type YearStart } from "./periods";
import { formatDate } from "./format";
import type { Metric, Period, PeriodState, Profile, WorkflowConfig } from "./types";

/** A Metric as the overview counts it. */
export type OverviewMetric = Pick<Metric, "id" | "period"> & { formula?: unknown; archived_at?: string | null };

/** What one row of the overview says about a Workflow in its current periods. */
export type OverviewRow = {
  /** Metrics on it that the viewer sees. */
  metrics: number;
  /** "monthly", "quarterly and weekly", or "" when there is no Metric. */
  rhythm: string;
  /** Values in, of the Metrics that ask for one. */
  in: number;
  of: number;
  /** The period asked about, when they all share one; else "". */
  period: string;
  next: { text: string; late: boolean };
  state: { kind: "not_started" | "running" | "late" | "complete"; label: string };
};

const RHYTHM: Record<Period, string> = { day: "daily", week: "weekly", month: "monthly", quarter: "quarterly", year: "yearly" };
const SHORTEST_FIRST: Period[] = ["day", "week", "month", "quarter", "year"];

/** "a, b and c". */
export function listed(words: string[]) {
  return words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

/** The Metrics a Workflow asks a value for: not Derived, not Archived. */
const asked = <M extends OverviewMetric>(metrics: M[]) => metrics.filter((m) => !m.formula && !m.archived_at);

/** One Workflow's row of the overview, for `today` (the Workspace's day). `metrics` are those on it that the viewer
 * sees, `states` their period states. */
export function overviewRow(cfg: WorkflowConfig, metrics: OverviewMetric[], states: PeriodState[], today: string, yearStart: YearStart): OverviewRow {
  const rhythm = listed(SHORTEST_FIRST.filter((p) => metrics.some((m) => m.period === p)).map((p) => RHYTHM[p]));
  const rows = asked(metrics).map((m) => {
    const start = workingPeriod(today, m.period, yearStart);
    const st = states.find((s) => s.metric_id === m.id && s.period_start === start);
    // A running total is in so far, but still waits for more (GLOSSARY: Running Total).
    const soFar = st?.state === "submitted" && st.so_far;
    return { m, start, st, due: dueDate(start, m.period, cfg), in: Boolean(st && st.state !== "asked" && !soFar) };
  });
  const got = rows.filter((r) => r.in).length;
  const done = rows.length > 0 && rows.every((r) => r.st?.state === "published" || r.st?.state === "locked");
  const late = rows.filter((r) => !r.in && today > r.due).length;
  const labels = new Set(rows.map((r) => periodLabel(r.start, r.m.period, yearStart)));
  const state: OverviewRow["state"] = done ? { kind: "complete", label: "Complete" }
    : late ? { kind: "late", label: `${late} late` }
    : rows.some((r) => r.st) ? { kind: "running", label: "Running" }
    : { kind: "not_started", label: "Not started" };
  return { metrics: metrics.length, rhythm, in: got, of: rows.length, period: labels.size === 1 ? [...labels][0] : "", next: nextStep(cfg, rows, today, done, late), state };
}

/** The next thing that happens: a reminder, the Due Date or an escalation that is still to come, else what is awaited. */
function nextStep(cfg: WorkflowConfig, rows: { due: string; in: boolean; st?: PeriodState }[], today: string, done: boolean, late: number): OverviewRow["next"] {
  if (!rows.length) return { text: "–", late: false };
  if (done) return { text: "Done", late: false };
  const missing = rows.filter((r) => !r.in);
  if (!missing.length) return { text: rows.some((r) => r.st?.state === "approval") ? "Approval" : "Publish", late: false };
  const coming = missing.flatMap((r) => [
    ...cfg.steps.flatMap((s) => s.type === "remind" ? [{ day: shiftPeriod(r.due, "day", -s.daysBefore), what: "Remind" }]
      // The engine escalates on the day after the offset has passed.
      : s.type === "escalate" ? [{ day: shiftPeriod(r.due, "day", s.daysAfter + 1), what: "Escalate" }] : []),
    { day: r.due, what: "Due" },
  ]).filter((e) => e.day >= today).sort((a, b) => a.day.localeCompare(b.day) || (a.what === "Due" ? 1 : -1));
  const next = coming[0];
  if (next) return { text: next.what === "Due" ? `Due ${formatDate(next.day)}` : `${next.what} ${formatDate(next.day)}`, late: late > 0 };
  const due = missing.map((r) => r.due).sort()[0];
  return { text: `${due < today ? "Was due" : "Due"} ${formatDate(due)}`, late: late > 0 };
}

/** The names a summary may use: only people the viewer may be shown; anyone else reads "someone". */
type Names = { people: Profile[]; groups?: { id: number; name: string }[]; dashboards?: { id: number; name: string }[] };

/** A Workflow's rule in a few plain sentences, for reading only. `submitters` are the names of those asked for the
 * Metrics the viewer sees. */
export function ruleSummary(cfg: WorkflowConfig, periods: Period[], submitters: string[], names: Names): string[] {
  const one = new Set(periods).size === 1 ? periods[0] : null;
  const who = [...new Set(submitters)];
  const when = one ? `When a ${one} ends` : "When a period ends";
  const out = [!periods.length ? "No Metric is on it yet, so nobody is asked."
    : who.length ? `${when}, ${listed(who)} ${who.length === 1 ? "is" : "are"} asked.`
    : `${when}, nobody is asked yet: its Metrics have no Submitter.`];
  const days = Math.max(0, cfg.dueWorkingDays);
  out.push(days ? `Values are due after ${days} working day${days === 1 ? "" : "s"}.` : "Values are due when the period ends.");
  const plural = (n: number) => `${n} day${n === 1 ? "" : "s"}`;
  for (const s of cfg.steps) {
    switch (s.type) {
      case "remind": out.push(s.daysBefore ? `Whoever has not answered is reminded ${plural(s.daysBefore)} before that.` : "Whoever has not answered is reminded on that day."); break;
      case "escalate": out.push(`If a value is still missing ${s.daysAfter ? `${plural(s.daysAfter)} after` : "on"} the Due Date, ${s.to === "stand-in" ? "the Stand-in is asked" : "the Metric's owner is told"}.`); break;
      case "check": out.push(`A value is unusual when it changes more than ${s.changePct} %${s.outsideTarget ? " or falls outside its target" : ""}.`); break;
      case "approve": {
        const by = s.approvers.map((id) => names.people.find((p) => p.id === id)?.name.split(" ")[0] ?? "someone");
        out.push(by.length ? `${s.values === "every" ? "Every value" : "An unusual value"} is approved by ${by.join(", then ")}.` : "An Approve step has nobody chosen yet.");
        break;
      }
      case "publish": out.push(s.lock ? "The period is then published and locked." : "The period is then published."); break;
      default: out.push(`${stepLabel(s, names.people, names.groups, names.dashboards).replace(/\.$/, "")}.`);
    }
  }
  if (cfg.lockSummary) out.push("The Workflow's owner is told when a period locks.");
  return out;
}
