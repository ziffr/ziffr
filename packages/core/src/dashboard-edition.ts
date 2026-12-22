// A dashboard's Edition for one viewer and one period (GLOSSARY: Edition; spec 0074): what edition.ts is allowed to see.
// It reads what the Grid reads, through the same two loaders, so it can show nobody more than the Grid does.
import { getCanvasData } from "./access";
import { Refused, type Actor } from "./actor";
import { db } from "./db";
import { buildEdition, editionPeriods, type Edition, type EditionMetric } from "./edition";
import { boundedRules, FRONT_PAGE_RULES, type EditionRules } from "./edition-rules";
import { dashboardWidgets } from "./page-data";
import { unapprovedTotals } from "./total-parts";
import type { CanvasData, Widget } from "./types";
import { NOT_FINAL_STATES } from "./value-state";
import { widgetMetricIds } from "./widget-metrics";
import { allRows, getMetrics, mustRead, withInputs } from "./workspace-data";

/** An Edition with what it was worked out from, for the server to cut down before a browser gets it: `data` and
 * `widgets` are what the Grid of this dashboard sends the same viewer, and `unapproved` holds, by Metric id, the periods
 * that were not scored because a value is not approved. */
export type DashboardEdition = { edition: Edition; data: CanvasData; widgets: Widget[]; unapproved: Record<number, string[]> };

// The periods of each Metric whose value is not approved yet, by its id. A calculated value is not approved while one of
// the values it is worked out from is not, for the same period, as for an Alert. That is a fact about the value the
// viewer is shown; nothing of the input itself goes out.
async function unapprovedPeriods(ws: string, shown: readonly number[], data: CanvasData): Promise<Map<number, string[]>> {
  const all = await getMetrics(ws);
  const byId = new Map(all.map((m) => [m.id, m]));
  // Visibility: the walk through formulas stops at a Total. Which of its parts count for this viewer's number, and in
  // which periods, is the Total's to say: a part it does not count for them must change nothing (spec 0058).
  const upToTotals = all.map((m) => (m.total ? { ...m, formula: null } : m));
  const inputs = new Map(shown.map((id) => [id, withInputs(upToTotals, [id])]));
  const reached = [...new Set([...inputs.values()].flat())];
  const totals = new Set(reached.filter((id) => byId.get(id)?.total));
  const ids = reached.filter((id) => !totals.has(id));
  // The read must be whole: with a row missing, a value nobody approved would be scored.
  const rows = ids.length
    ? await allRows<{ metric_id: number; period_start: string }>((from, to) =>
        mustRead(db().from("period_states").select("metric_id, period_start").eq("workspace_id", ws).in("state", [...NOT_FINAL_STATES]).in("metric_id", ids).order("metric_id").order("period_start").range(from, to), "Approvals could not be read. Try again in a moment."),
      )
    : [];
  // A Total the viewer is sent has the periods the Grid marks. One they are not sent, read by a calculation they are, is
  // asked the same way over the periods of those calculations: each has a number only where the Total has one for them.
  const unsent = [...totals].map((id) => byId.get(id)!).filter((total) => data.series[total.slug] === undefined);
  const hidden = await unapprovedTotals(ws, unsent.map((metric) => ({
    metric,
    points: shown.filter((id) => inputs.get(id)!.includes(metric.id)).flatMap((id) => data.series[byId.get(id)!.slug] ?? []),
  })));
  return new Map(shown.map((id) => {
    const from = new Set(inputs.get(id));
    const ofTotals = [...from].filter((input) => totals.has(input)).flatMap((input) => hidden[input] ?? data.pending[input] ?? []);
    return [id, [...rows.filter((r) => from.has(r.metric_id)).map((r) => r.period_start), ...ofTotals]];
  }));
}

/** The Edition of a dashboard the actor sees (Forbidden otherwise), for `period` (the first day of one of its
 * `periods`) or the newest, by the built-in rules unless others are given. */
export async function dashboardEdition(actor: Actor, dashboardId: number, opts: { period?: string; rules?: EditionRules } = {}): Promise<DashboardEdition> {
  const ws = actor.workspaceId;
  // Visibility: dashboardWidgets refuses a dashboard the actor does not see, and fills a Tag widget with the Metrics
  // this viewer sees on their own.
  const widgets = await dashboardWidgets(actor, dashboardId);
  const drawn = [...new Set(widgets.flatMap((w) => widgetMetricIds(w.metric_ids, w.settings)))];
  const onIt = new Set(drawn);
  const data = await getCanvasData(ws, actor.personId, { cells: [...onIt], seriesOf: (visible) => visible.filter((m) => onIt.has(m.id)).map((m) => m.id) });
  // Visibility: only the Metrics this viewer sees, in the dashboard's reading order. A hidden one is left out here,
  // before anything is counted, so it moves no placement, rank, count, period or word (spec 0074, Security).
  const seen = new Map(data.metrics.map((m) => [m.id, m]));
  // A Rating is not a number the Edition's rules rank, count or compare (spec 0122): it is left out here, like a hidden one.
  const shown = drawn.filter((id) => seen.has(id) && seen.get(id)!.kind !== "rating");
  const unapproved = await unapprovedPeriods(ws, shown, data);
  const metrics: EditionMetric[] = shown.map((id) => {
    const metric = seen.get(id)!;
    return {
      metric,
      points: data.series[metric.slug] ?? [],
      targets: data.targets[id],
      unapproved: unapproved.get(id),
      // getCanvasData already holds who submits to what the viewer may know: a Guest only themselves.
      asked: data.submitters[id] ?? [],
    };
  });
  // A period comes from a browser: only one the dateline offers is accepted.
  if (opts.period !== undefined && !editionPeriods(metrics).includes(opts.period)) throw new Refused("This dashboard has no value for that period.");
  return { edition: buildEdition(metrics, boundedRules(opts.rules ?? FRONT_PAGE_RULES), opts.period), data, widgets, unapproved: Object.fromEntries(unapproved) };
}
