// The Timeline of a Metric's quick look (GLOSSARY: Quick look, Question, Task, Value Note, Forecast): what is still open
// about one Metric, then its periods newest first, each with its value and the Questions, Tasks and notes about it.
// Security (AGENTS.md rule 3): only for a Metric the person sees, refused in the same words when it is not there. A
// Question or Task comes through readableActions (a Thread limited to a Group, held figures), names through peopleFor (a
// Guest reads only their own), system text through systemTextFor, notes through the note core, which gives none for a value
// the person does not see. No id of a person leaves here except of those this person may ask. The words of a Thread are not
// here: they are read when its row is opened (actionThreadLines, which checks again).
import type { Actor } from "./actor";
import { metricSeriesFor, peopleFor, readableActions, systemTextFor, visibleMetricIds } from "./access";
import { approvalQuestionForWeb } from "./approval-question";
import { yearStartOf } from "./fiscal-year";
import { periodLabel, periodStart } from "./periods";
import { workspaceToday } from "./workspace-clock";
import { QUICK_LOOK_REFUSAL } from "./quick-look";
import { whoCanBeAsked } from "./questions";
import type { Action } from "./types";
import { forecastLines, periodValueNotes, type ShownNote } from "./value-notes";

/** A Question or Task as the Timeline lists it, and what this person may do with it. */
export type TimelineAction = {
  type: "action";
  id: number;
  kind: Action["kind"];
  status: Action["status"];
  question: string;
  /** The row of a breakdown it is about, if any. */
  breakdownLabel: string | null;
  /** The person it waits for or who answered; null when this person may not see who that is. */
  assigneeName: string | null;
  dueDate: string | null;
  /** The period it is about, written for a list. */
  periodLabel: string;
  at: string;
  mayMarkDone: boolean;
  mayClose: boolean;
  mayReopen: boolean;
};

/** One thing about a period: a Question or Task, a Value Note, or the note of its Forecast. */
export type TimelineEntry = TimelineAction | { type: "note"; at: string; note: ShownNote } | { type: "forecast"; words: string };

/** One period of the Timeline: its value (null when it has none) and its entries, newest first. */
export type TimelinePeriod = { period: string; label: string; value: number | null; mayWriteNote: boolean; entries: TimelineEntry[] };

/** One page of the Timeline. `open` and `people` come with the first page only; `earlier` asks for the next one. */
export type QuickLookTimeline = {
  metricId: number;
  open: TimelineAction[];
  periods: TimelinePeriod[];
  earlier: string | null;
  /** The running period of a Metric with no value yet, so a Question or Task still has one to be about; null otherwise. */
  unvalued: { period: string; label: string } | null;
  /** Whom this person may ask about the Metric: the owner first, themselves last (`me`). */
  people: { id: string; name: string; me: boolean }[];
};

/** Periods with a value on one page, and the most periods in all (some have a Question or a Forecast but no value). */
const VALUES_A_PAGE = 6;
const MOST_A_PAGE = 24;

/** The Timeline of the Metric with this slug: the first page, or the periods before `before` (a page's `earlier`). */
export async function quickLookTimeline(actor: Actor, slug: string, before: string | null = null): Promise<QuickLookTimeline> {
  if (before !== null && !/^\d{4}-\d{2}-\d{2}$/.test(before)) throw new Error("That is not a period.");
  const ws = actor.workspaceId;
  const { metrics, series } = await metricSeriesFor(actor, slug);
  const metric = metrics.find((m) => m.slug === slug);
  // Looked up either way, so a missing Metric costs the same work as an unshared one.
  const visible = await visibleMetricIds(ws, actor.personId, metrics);
  if (!metric || !visible.has(metric.id)) throw new Error(QUICK_LOOK_REFUSAL);

  const [actions, people, hideSystem, forecasts, yearStart] = await Promise.all([
    readableActions(ws, actor.personId, { metricId: metric.id }), peopleFor(actor), systemTextFor(actor), forecastLines(actor, metric.id), yearStartOf(ws),
  ]);
  const label = (period: string) => periodLabel(period, metric.period, yearStart, true);
  const row = (a: Action): TimelineAction => {
    // What the Action's page offers; every write checks again. A Self-check and an open Approval are decided there.
    const asked = a.asker_id === actor.personId && a.purpose !== "self_check" && a.purpose !== "checklist";
    return {
      type: "action", id: a.id, kind: a.kind, status: a.status, question: approvalQuestionForWeb(hideSystem(a.question, Boolean(a.purpose))),
      breakdownLabel: a.breakdown_label, assigneeName: people.find((p) => p.id === a.assignee_id)?.name ?? null, dueDate: a.due_date ?? null,
      periodLabel: label(a.period_start), at: a.created_at,
      mayMarkDone: a.kind === "task" && a.status === "open" && a.assignee_id === actor.personId && a.purpose !== "approval" && a.purpose !== "self_check",
      mayClose: asked && a.status !== "closed" && !(a.purpose === "approval" && a.status === "open"),
      mayReopen: asked && a.status === "closed",
    };
  };
  const newest = (x: Action, y: Action) => y.created_at.localeCompare(x.created_at) || y.id - x.id;
  // Everything still open stands on top, however old, and is not said again under its period.
  const open = actions.filter((a) => a.status === "open").sort(newest);
  const settled = actions.filter((a) => a.status !== "open").sort(newest);
  const values = new Map((series[metric.slug] ?? []).map((p) => [p.period, p.value]));
  const running = periodStart(await workspaceToday(ws), metric.period, yearStart);
  const forecastNotes = new Map(forecasts.flatMap((f) => (f.note ? [[f.period, f.note] as const] : [])));

  const all = [...new Set([...values.keys(), ...settled.map((a) => a.period_start), ...forecastNotes.keys()])]
    .filter((p) => before === null || p < before).sort().reverse();
  let withValue = 0;
  const past = all.findIndex((p, i) => i >= MOST_A_PAGE || (values.has(p) && ++withValue > VALUES_A_PAGE));
  const shown = past === -1 ? all : all.slice(0, past);

  const [periods, askable] = await Promise.all([
    Promise.all(shown.map(async (period): Promise<TimelinePeriod> => {
      const notes = values.has(period) ? await periodValueNotes(actor, metric.id, period, { currentOnly: true }) : null;
      const dated = [
        ...settled.filter((a) => a.period_start === period).map(row),
        // Only the fields a note is drawn with: what this person may change of it is the Metric page's matter.
        ...(notes?.current ?? []).map(({ id, words, author, correctedBy, at, addedLater, writtenWhenItShowed }) => ({ type: "note" as const, at, note: { id, words, author, correctedBy, at, addedLater, writtenWhenItShowed } })),
      ].sort((x, y) => Date.parse(y.at) - Date.parse(x.at));
      const forecast = forecastNotes.get(period);
      return { period, label: label(period), value: values.get(period) ?? null, mayWriteNote: notes?.mayWrite ?? false, entries: [...dated, ...(forecast ? [{ type: "forecast" as const, words: forecast }] : [])] };
    })),
    before === null ? whoCanBeAsked(actor, metric.id, people.map((p) => p.id)) : ([] as string[]),
  ]);
  const rank = (id: string) => (id === actor.personId ? 2 : id === metric.owner_id ? 0 : 1);
  return {
    metricId: metric.id,
    open: before === null ? open.map(row) : [],
    periods,
    earlier: past === -1 ? null : shown.at(-1)!,
    unvalued: before === null && values.size === 0 ? { period: running, label: label(running) } : null,
    people: people.filter((p) => askable.includes(p.id)).sort((a, b) => rank(a.id) - rank(b.id)).map((p) => ({ id: p.id, name: p.name, me: p.id === actor.personId })),
  };
}
