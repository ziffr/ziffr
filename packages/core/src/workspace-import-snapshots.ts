// Snapshots brought in from a Workspace Export (spec 0111, ADR 0007; GLOSSARY: Snapshot, Import).
// A Snapshot is never rebuilt from today's values: what it shows is the fixed figures the file kept, drawn on the
// dashboard the Import made. Targets and Projections drawn beside them are the ones brought in.
// Visibility: it has no audience of its own, so who may open the dashboard may open it, and sees only the Metrics they may
// see now. One that was a draft stays a draft, for the dashboard's owner and Editors. Figures of a Metric this Import did
// not make are left out. A figure that rests on a Total is kept only with what the file says it rested on, so it is given to
// nobody who was not given it before. All Snapshots of one Import have a budget of stored size. The file is untrusted: figures are numbers and dates the file's check passed, words are cut to size.
import { db } from "./db";
import type { Actor } from "./actor";
import { getCanvasData, visibleDashboards } from "./access";
import { fontSet } from "./font-sets";
import { yearStartOf } from "./fiscal-year";
import { reserveIds } from "./sealed-columns";
import { mapBreakdownLabels, mapSettingsWords, sealFrozenData, sealing } from "./sealed-words";
import { workspaceCipher } from "./workspace-keys";
import { sendingLimit } from "./sending-limit";
import { shownData } from "./view-links";
import { restsOnTotal } from "./totals";
import { snapshotPeriod, SNAPSHOT_PERIOD_KINDS, type SnapshotPeriod } from "./snapshot-periods";
import { MAX_YEARS_BACK, sealedWords, snapshotWidgets } from "./snapshots";
import { widgetMetricIds } from "./widget-metrics";
import { workspaceToday } from "./workspace-clock";
import type { CanvasData, Widget, WidgetSettings } from "./types";
import type { KeptData, Rests } from "./total-views";
import type { AfterTally } from "./workspace-import-after";
import type { WorkspaceExportRecord } from "@ziffr/pack/workspace-export";

type Snapshot = Extract<WorkspaceExportRecord, { kind: "snapshot" }>;
/** The longest frozen part and introduction a Snapshot keeps (as `takeSnapshot` holds them). */
const MAX_FROZEN = 7_500_000;
const MAX_INTRO = 4000;
/** How much all Snapshots of one Import may take in the database, Targets and Projections kept with each counted: a small file repeats them
 * in every Snapshot. */
export const MAX_IMPORTED_SNAPSHOT_BYTES = 100_000_000;

/** Brings the file's Snapshots in, newest first: a period's newest is its Closing one, one older beside it its interim one. */
export async function writeSnapshots(actor: Actor, records: Snapshot[], dashboardOf: (label: string) => number | undefined, metricOf: (label: string) => { id: number } | undefined, tally: AfterTally, budget = MAX_IMPORTED_SNAPSHOT_BYTES): Promise<void> {
  if (!records.length) return;
  const ws = actor.workspaceId;
  const [dashboards, yearStart, today, most, cipher] = await Promise.all([visibleDashboards(ws, actor.personId), yearStartOf(ws), workspaceToday(ws), sendingLimit("snapshotsPerDashboard"), workspaceCipher(ws)]);
  const kept = new Map<number, number>();
  let stored = 0;
  const oldest = Number(today.slice(0, 4)) - MAX_YEARS_BACK;
  const closed = new Set<string>();
  const byDashboard = new Map<number, { widgets: Widget[] }>();
  for (const r of [...records].sort((a, b) => b.takenAt.localeCompare(a.takenAt))) {
    const dashboardId = dashboardOf(r.dashboard);
    const dash = dashboards.find((d) => d.id === dashboardId);
    if (dashboardId === undefined || !dash) {
      tally.unknownReferences++;
      continue;
    }
    // The file does not name the kind of period: it is the one that starts and ends on these days.
    const p = SNAPSHOT_PERIOD_KINDS.map((k) => snapshotPeriod(k, r.start, yearStart)).find((x): x is SnapshotPeriod => x?.end === r.end);
    const figures = r.figures.flatMap((f) => {
      const metric = metricOf(f.metric);
      return metric && p && f.period <= p.end ? [{ id: metric.id, period: f.period, value: f.value, rests: f.rests }] : [];
    });
    // As `takeSnapshot`: no period still running and none further back than it takes. Over the budget, nothing more is worked out.
    if (!p || p.end >= today || Number(p.start.slice(0, 4)) < oldest || !figures.length || (kept.get(dashboardId) ?? 0) >= most || stored >= budget) {
      tally.snapshotsLeftOut++;
      continue;
    }
    const ids = [...new Set(figures.map((f) => f.id))];
    let widgets = byDashboard.get(dashboardId);
    if (!widgets) byDashboard.set(dashboardId, (widgets = await snapshotWidgets(actor, dashboardId)));
    const full = await getCanvasData(ws, actor.personId, { seriesOf: ids });
    const cut: CanvasData = shownData(full, new Set(ids), dash.theme_id ?? null, () => true);
    // A figure resting on a Total keeps what it rested on then, from the file, never from the parts of today. One whose list is missing, or
    // names a Metric this Import did not make, is left out; so is one with a list for a Metric that rests on no Total here.
    const rests: Rests = {};
    const fromTotals = new Set(cut.metrics.filter(restsOnTotal).map((m) => m.id));
    // Each entry of the list is worked out once and shared by the figures that name it.
    const entries = (r.rests ?? []).map((entry) => {
      const total = metricOf(entry.total)?.id;
      const parts = entry.parts.map((label) => metricOf(label)?.id);
      if (total === undefined || !parts.length || parts.some((id) => id === undefined)) return null;
      const on = { total, parts: parts as number[] };
      return { on, size: JSON.stringify(on).length + 1 };
    });
    const restOf = (at: number[] | undefined) => {
      const on = at?.map((n) => entries[n]);
      return on?.length && on.every(Boolean) ? (on as NonNullable<(typeof entries)[number]>[]) : null;
    };
    // Every figure stores its own copy of the list: a small file can name a long entry very often, so the stored size is summed
    // before anything is built, and a Snapshot over the budget is left out.
    const room = Math.min(MAX_FROZEN, budget - stored);
    let expanded = 0;
    for (const f of figures) {
      if (fromTotals.has(f.id)) for (const e of restOf(f.rests) ?? []) expanded += e.size;
      if (expanded > room) break;
    }
    if (expanded > room) {
      tally.snapshotsLeftOut++;
      continue;
    }
    const given = figures.filter((f) => {
      if (!fromTotals.has(f.id) && !f.rests) return true;
      const on = fromTotals.has(f.id) ? restOf(f.rests) : null;
      if (on) (rests[f.id] ??= {})[f.period] = on.map((e) => e.on);
      else tally.figuresLeftOut++;
      return Boolean(on);
    });
    if (!given.length) {
      tally.snapshotsLeftOut++;
      continue;
    }
    cut.series = Object.fromEntries(cut.metrics.map((m) => [m.slug, given.filter((f) => f.id === m.id).map((f) => ({ period: f.period, value: f.value })).sort((a, b) => a.period.localeCompare(b.period))]));
    cut.breakdowns = {};
    cut.pending = {};
    cut.locked = {};
    delete cut.condensed;
    delete cut.soFar;
    delete cut.goals;
    delete cut.notes;
    const data: KeptData = { ...cut, ...(fromTotals.size ? { rests } : {}) };
    const inKept = new Set(data.metrics.map((m) => m.id));
    // Only widgets that draw figures the file kept: a note or a tile of another Metric would put today's content in the past.
    const drawn = widgets.widgets.filter((w) => {
      const of = widgetMetricIds(w.metric_ids, w.settings);
      return of.length > 0 && of.every((id) => inKept.has(id));
    });
    const shownIds = new Set(drawn.flatMap((w) => widgetMetricIds(w.metric_ids, w.settings)));
    const y = drawn.reduce((max, w) => Math.max(max, w.y + w.h), 0);
    let next = drawn.reduce((max, w) => Math.max(max, w.id), 0);
    const added: Widget[] = [...inKept].filter((id) => !shownIds.has(id)).map((id, i) => ({ id: ++next, template: "number", metric_ids: [id], settings: {}, title: null, x: (i % 4) * 3, y: y + Math.floor(i / 4) * 3, w: 3, h: 3 }) as unknown as Widget);
    const all = [...drawn.map((w) => ({ id: w.id, template: w.template, metric_ids: w.metric_ids, settings: mapSettingsWords(w.settings, () => undefined) as WidgetSettings, title: null, x: w.x, y: w.y, w: w.w, h: w.h }) as Widget), ...added];
    const [snapshotId] = await reserveIds("dashboard_snapshots", 1);
    const font = fontSet(dash.font_set)?.key;
    const frozen = { name: r.name ?? dash.name, themeId: dash.theme_id ?? null, ...(font ? { fontSet: font } : {}), widgets: all, data, metricIds: [...inKept] };
    const sealed = sealFrozenData(cipher, "dashboard_snapshots", snapshotId, { ...frozen, data: mapBreakdownLabels(frozen.data, sealing(cipher, "dashboard_snapshots", snapshotId), "frozen.data.") });
    const size = JSON.stringify(sealed).length;
    if (size > MAX_FROZEN || stored + size > budget) {
      tally.snapshotsLeftOut++;
      continue;
    }
    const interim = closed.has(`${dashboardId}:${p.kind}:${p.start}`);
    const { error } = await db().from("dashboard_snapshots").insert({
      id: snapshotId, workspace_id: ws, dashboard_id: dashboardId, period_kind: p.kind, period_start: p.start, period_end: p.end, label: p.label,
      taken_by: actor.personId, taken_at: r.takenAt, shown_at: r.shown ? r.takenAt : null, automatic: false, interim, frozen: sealed,
      words: await sealedWords(ws, snapshotId, { intro: (r.intro ?? "").slice(0, MAX_INTRO), widgets: {} }),
    });
    // A third Snapshot of one period: a dashboard holds one Closing and one interim.
    if (error?.code === "23505") {
      tally.snapshotsLeftOut++;
      continue;
    }
    if (error) throw new Error("A Snapshot could not be brought in.");
    stored += size;
    closed.add(`${dashboardId}:${p.kind}:${p.start}`);
    kept.set(dashboardId, (kept.get(dashboardId) ?? 0) + 1);
    tally.snapshots++;
  }
}
