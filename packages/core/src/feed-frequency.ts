// A Feed that runs too rarely (GLOSSARY: Feed, Due Date; spec 0149): its schedule is less frequent than a Metric's
// period, or its next run falls after the Due Date. It warns in words and never blocks. SECURITY: the caller has checked
// that the person may see these Feeds' Metrics (Owners and Admins of Feeds); where not all may be named, it passes `only`.
import type { Actor } from "./actor";
import { db } from "./db";
import { templateUsesFeedSchedule } from "./feed-template-download";
import { resolveFeedSchedule, scheduleSentence, type FeedSchedule } from "./feed-schedule-rules";
import { yearStartFor } from "./fiscal-year";
import { periodStart } from "./periods";
import { openRows } from "./sealed-columns";
import type { Period, WorkflowConfig } from "./types";
import { dueDate } from "./workflow-rules";
import { openWorkflowRows } from "./workflow-rows";
import { workspaceClock, workspaceToday } from "./workspace-clock";

const PERIOD_DAYS: Record<Period, number> = { day: 1, week: 7, month: 28, quarter: 89, year: 365 };
const EVERY: Record<Period, string> = { day: "every day", week: "every week", month: "every month", quarter: "every quarter", year: "every year" };
const day = (iso: string) => Date.parse(iso) / 86400000;
const addDays = (iso: string, n: number) => new Date(Date.parse(iso) + n * 86400000).toISOString().slice(0, 10);

/** The longest wait between two runs, in days. Monday to Friday counts as daily: a weekend is no missed run. */
export function longestWait(s: FeedSchedule): number {
  if (s.kind === "days") return s.every;
  if (s.kind !== "weekdays") return 1;
  const days = [...new Set(s.days.map((d) => d % 7))].sort((a, b) => a - b);
  if (!days.length) return 7;
  if ([1, 2, 3, 4, 5].every((d) => days.includes(d))) return 1;
  return Math.max(...days.map((d, i) => (days[(i + 1) % days.length] - d + 7) % 7 || 7));
}

/** The day of the next run; for "every N days", whose start is not known, the latest it can be. */
function nextRun(s: FeedSchedule, today: string): string {
  if (s.kind === "days") return addDays(today, s.every);
  if (s.kind !== "weekdays") return today;
  for (let i = 0; i < 7; i++) if (s.days.some((d) => d % 7 === new Date(Date.parse(addDays(today, i))).getUTCDay())) return addDays(today, i);
  return today;
}

/** The warning for one Metric of a Feed, or null. `due` is the running period's Due Date. */
export function tooRarely(schedule: FeedSchedule, metric: { name: string; period: Period }, due: string, today: string): string | null {
  const rare = longestWait(schedule) > PERIOD_DAYS[metric.period];
  const late = day(nextRun(schedule, today)) > day(due) && day(due) >= day(today);
  if (!rare && !late) return null;
  // A weekday keeps its capital inside a sentence; "Every…" does not.
  const runs = scheduleSentence(schedule).replace(/^Every/, "every");
  return rare
    ? `${metric.name} is a number for ${EVERY[metric.period]}, but this Feed runs ${runs}. Run it at least as often as ${EVERY[metric.period]}.`
    : `${metric.name} (${EVERY[metric.period]}) is due on ${due}, but this Feed, which runs ${runs}, next runs after that. Run it more often or on an earlier day.`;
}

/** Said instead of a warning for a Feed whose downloaded template does not follow the Feed's schedule. */
export const UNCHECKED_TIMING = "This Feed's template runs on its own timing, set in the automation, so how often it runs is not checked.";

/** Said where a Feed Key suggested a run address nobody has accepted yet. */
export const ADDRESS_WAITING = "An address for Run now is waiting on the Feed.";

/** How a Feed's timing fits its Metrics: a sentence per Metric it is too slow for, or `unchecked` when Ziffr cannot tell. */
export type FeedTiming = { warnings: { metricId: number; words: string }[]; unchecked: boolean; addressWaiting: boolean };

/** The warnings of one schedule for these Metrics of the Workspace. SECURITY: the sentences name the Metrics, so pass only ids this person may see. */
export async function scheduleWarnings(ws: string, schedule: FeedSchedule, metricIds: number[], today: string): Promise<FeedTiming["warnings"]> {
  if (!metricIds.length) return [];
  const { data: rows } = await db().from("metrics").select("id, name, period, workflow_id").eq("workspace_id", ws).in("id", metricIds).is("archived_at", null).is("formula", null).order("id");
  const metrics = (await openRows("metrics", ws, (rows ?? []) as { id: number; name: string; period: Period; workflow_id: number | null }[]));
  const workflowIds = [...new Set(metrics.flatMap((m) => (m.workflow_id === null ? [] : [m.workflow_id])))];
  const workflows = await openWorkflowRows(ws, workflowIds.length ? (await db().from("workflows").select("id, config").eq("workspace_id", ws).in("id", workflowIds)).data : []);
  const out: FeedTiming["warnings"] = [];
  for (const m of metrics) {
    const config = workflows?.find((w) => w.id === m.workflow_id)?.config as WorkflowConfig | undefined;
    const start = periodStart(today, m.period, await yearStartFor(ws, m.period));
    // Without a Workflow nothing is due, so only the period itself counts.
    const words = tooRarely(schedule, m, config ? dueDate(start, m.period, config) : "9999-12-31", today);
    if (words) out.push({ metricId: Number(m.id), words });
  }
  return out;
}

/** The timing of each Feed, by Feed id. `only` limits the Metrics looked at to those the person may be told about. */
export async function feedTimings(actor: Actor, feedIds: string[], only?: Set<number>): Promise<Record<string, FeedTiming>> {
  const ws = actor.workspaceId;
  const out: Record<string, FeedTiming> = Object.fromEntries(feedIds.map((id) => [id, { warnings: [], unchecked: false, addressWaiting: false }]));
  if (!feedIds.length) return out;
  const [{ data: waiting }, { data: feeds }, { data: tokens }, { data: expected }, { timeZone }, today] = await Promise.all([
    db().from("feed_runs").select("feed_id").eq("workspace_id", ws).in("feed_id", feedIds).not("suggested_url", "is", null),
    db().from("feeds").select("person_id, schedule, schedule_time_zone, keyless").eq("workspace_id", ws).in("person_id", feedIds).is("deleted_at", null),
    db().from("tokens").select("submitter_id, metric_id").eq("workspace_id", ws).in("submitter_id", feedIds).is("stands_in_for", null),
    db().from("feed_expected_metrics").select("feed_id, template_id").eq("workspace_id", ws).in("feed_id", feedIds),
    workspaceClock(actor),
    workspaceToday(ws),
  ]);
  for (const feed of feeds ?? []) {
    // A Feed Ziffr fills itself has no timing of its own to set.
    if (feed.keyless) continue;
    const id = String(feed.person_id);
    out[id].addressWaiting = (waiting ?? []).some((r) => r.feed_id === id);
    const ids = (tokens ?? []).filter((t) => t.submitter_id === feed.person_id).map((t) => Number(t.metric_id)).filter((m) => !only || only.has(m));
    if (!ids.length) continue;
    const template = (expected ?? []).find((e) => e.feed_id === feed.person_id && e.template_id)?.template_id;
    if (template && !templateUsesFeedSchedule(String(template))) { out[id].unchecked = true; continue; }
    out[id].warnings = await scheduleWarnings(ws, resolveFeedSchedule(feed, timeZone).schedule, ids, today);
  }
  return out;
}
