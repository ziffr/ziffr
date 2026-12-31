// What the line of a Section counts as late (GLOSSARY: Section, Due Date), and a Dashboard's Sections as one person may have them. It asks no new question: the Schedule says who still owes
// a value and by when (askedOnMetrics), as for the Overdue board, in one bounded read for the whole Dashboard. It is given Metrics whose sight was decided before and answers with
// their ids only: no name, no person, no date.
import { groupOf } from "./overdue-board-rules";
import { askedOnMetrics } from "./schedule";
import { isSection, sectionGroups, sectionLineOf, widgetForReader } from "./section-rules";
import type { CanvasData, Metric, Widget } from "./types";
import { widgetMetricIds } from "./widget-metrics";

type WithWorkflow = Metric & { workflow_id?: number | null };

/** Whether a Metric's value can be late at all: it has a Workflow and a person is asked for it. */
export const canBeLate = (m: Metric) => !!(m as WithWorkflow).workflow_id && !m.archived_at && !m.formula && !m.inputs_withheld && m.kind !== "rating";

/** The ids of the Metrics with a value past its Due Date, among `metrics` (which the reader sees already) and only those on a card of a Section whose line says its problems. Undefined, and
 * nothing read, where no Section does. `until` leaves out periods that start after it (a Snapshot of an earlier period). */
export async function lateForSections(ws: string, widgets: readonly Widget[], metrics: readonly Metric[], opts: { until?: string; now?: Date } = {}): Promise<number[] | undefined> {
  if (!widgets.some(isSection)) return undefined;
  const drawn = new Set(sectionGroups(widgets).flatMap((g) => (g.bar && sectionLineOf(g.bar.settings) === "problems" ? g.cards.flatMap((w) => widgetMetricIds(w.metric_ids ?? [], w.settings)) : [])));
  // As the Overdue board has it: only what a person is asked for can be late.
  const asked = metrics.filter((m) => drawn.has(m.id) && canBeLate(m));
  if (!asked.length) return undefined;
  const found = await askedOnMetrics(ws, new Map(asked.map((m) => [m.id, m])), 1, opts.now ?? new Date());
  return [...new Set(found.asked.filter((a) => groupOf(a.due, found.today) === "overdue" && (!opts.until || a.start <= opts.until)).map((a) => a.m.id))];
}

/** A Dashboard's widgets and data with its Sections ready to draw for the person `data` was read for: no picked Metric they do not see is named, and what is late is added. Unchanged where
 * the Dashboard has no Section. */
export async function withSections(ws: string, widgets: Widget[], data: CanvasData): Promise<{ widgets: Widget[]; data: CanvasData }> {
  if (!widgets.some(isSection)) return { widgets, data };
  const sees = new Set(data.metrics.map((m) => m.id));
  const late = await lateForSections(ws, widgets, data.metrics);
  return { widgets: widgets.map((w) => (isSection(w) ? widgetForReader(w, (id) => sees.has(id) || data.offered?.[id] !== undefined)! : w)), data: late ? { ...data, late } : data };
}
