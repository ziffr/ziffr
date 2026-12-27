// Snapshots for programs (ticket #435; GLOSSARY: Snapshot, Dashboard, Access Key). A key with dashboards:read lists and
// reads the Snapshots of the dashboards its creator sees, exactly as the creator would on the dashboard: drafts only
// when they may open drafts, and only the Metrics they see now. One with dashboards:write takes a Snapshot as the
// creator, through the same function the web app uses, so only a dashboard they own or edit, only of a period that is
// over. A key never shows, deletes or rewrites a Snapshot: that stays with people.
import type { ApiSection } from "./api-dashboards";
import type { Widget } from "./types";
import { isSection, sectionLine, sectionLineOf, sectionPicks, sectionText, widgetForReader, withoutCutSectionWords } from "./section-rules";
import { assertCan, assertScope, Forbidden, Refused, type KeyActor, creatorOf } from "./actor";
import { noteOf, Unusable, type ApiNote } from "./api-dashboards";
import { stillExisting } from "./deleted-metrics";
import { closedForOutsiders } from "./derived-offered";
import { listSnapshots, openSnapshot, takeSnapshot, type SnapshotSummary } from "./snapshots";
import { SNAPSHOT_PERIOD_KINDS, type SnapshotPeriodKind } from "./snapshot-periods";
import { widgetMetricIds } from "./widget-metrics";
import { TEMPLATES } from "./widget-templates";

/** Most values per Metric a read returns (the latest), so one answer stays small however long a Metric runs. */
export const SNAPSHOT_VALUES_PER_METRIC = 240;

/** A Snapshot as a program sees it in a list: no author, no words. */
export type ApiSnapshotSummary = {
  id: number; dashboard: number; kind: SnapshotSummary["kind"]; label: string; start: string; end: string;
  takenAt: string; automatic: boolean; shown: boolean;
  /** Taken before the period was closed (GLOSSARY: Interim Snapshot); otherwise it is the period's Closing one. */
  interim: boolean; path: string;
};

/** One Snapshot read: the dashboard's name and introduction then, its widgets with their words, and the values it
 * kept for each Metric the creator sees now. `hiddenWidgets` counts widgets left out because they draw a Metric the
 * creator does not see (never which). `corrections` are kept values that differ from the ones recorded now. */
export type ApiSnapshot = ApiSnapshotSummary & {
  name: string; intro: string; hiddenWidgets: number;
  widgets: { id: number; view: string; title: string | null; metrics: string[]; words?: Record<string, string>; note?: ApiNote; section?: ApiSection }[];
  metrics: { slug: string; name: string; unit: string; values: { period: string; value: number }[] }[];
  corrections: { metric: string; period: string; was: number; now: number | null }[];
  /** The values that were missing when it was taken, only of Metrics the creator sees; never who was asked. */
  missing: { metric: string; periods: string[]; arrivedSince: { period: string; value: number }[] }[];
};


const summaryOf = (s: SnapshotSummary): ApiSnapshotSummary => ({
  id: s.id, dashboard: s.dashboardId, kind: s.kind, start: s.start, end: s.end, label: s.label, takenAt: s.takenAt, automatic: s.automatic, shown: s.shownAt !== null, interim: s.interim,
  path: `/dashboards/${s.dashboardId}/snapshots/${s.id}`,
});

/** A dashboard's Snapshots the key's creator may open, newest period first (scope dashboards:read); at most 200. A
 * dashboard the creator does not see is Forbidden (404). */
export async function listSnapshotsWithKey(actor: KeyActor, dashboardId: number): Promise<ApiSnapshotSummary[]> {
  assertScope(actor, "dashboards:read");
  return (await listSnapshots(creatorOf(actor), Number(dashboardId))).map(summaryOf);
}

/** One Snapshot the key's creator may open (scope dashboards:read), cut down to what they see now. */
export async function getSnapshotWithKey(actor: KeyActor, snapshotId: number): Promise<ApiSnapshot> {
  assertScope(actor, "dashboards:read");
  const s = await openSnapshot(creatorOf(actor), Number(snapshotId), { noGoals: true });
  // A program is an outsider (spec 0104 decision 4): a Metric calculated over offered numbers whose Offers lack Beyond members is judged live
  // and left out as if it never existed, and so is every Metric deleted since (people keep a deleted one in a Snapshot; a program never does).
  // The check covers the saved Metrics and every id a widget draws, so a widget with no saved entry is dropped too. A failed check throws, never "open".
  const ws = creatorOf(actor).workspaceId;
  const wanted = [...new Set([...s.data.metrics.map((m) => m.id), ...s.widgets.flatMap((w) => widgetMetricIds(w.metric_ids ?? [], w.settings))])];
  const existing = await stillExisting(ws, wanted);
  const closed = new Set([...wanted.filter((id) => !existing.includes(id)), ...(await closedForOutsiders(ws, existing))]);
  const open = s.data.metrics.filter((m) => !closed.has(m.id));
  const openSlugs = new Set(open.map((m) => m.slug));
  const slugOf = new Map(open.map((m) => [m.id, m.slug]));
  // A Section's line is written from what this program may read alone (GLOSSARY: Section).
  const openWidgets = s.widgets.filter((w) => !widgetMetricIds(w.metric_ids ?? [], w.settings).some((m) => closed.has(m)));
  const readable = withoutCutSectionWords(s.widgets, openWidgets.map((w) => widgetForReader(w as Widget, (id) => slugOf.has(id)) ?? (w as Widget)));
  const sectionOf = (w: { id: number; template: string }): { section?: ApiSection } => {
    const own = readable.find((x) => x.id === w.id);
    if (!own || !isSection(own)) return {};
    const words = own.settings?.sectionWords, line = sectionLineOf(own.settings);
    return { section: {
      line, ...(words ? { words } : {}), folded: own.settings?.sectionFolded === true, metrics: sectionPicks(own.settings).flatMap((id) => slugOf.get(id) ?? []),
      says: line === "words" ? words ?? "" : sectionText(sectionLine(own, readable, { ...s.data, metrics: open })),
    } };
  };
  const widgets = openWidgets.map((w) => {
    const settings = (w.settings ?? {}) as Record<string, unknown>;
    const words: Record<string, string> = {};
    if (TEMPLATES[w.template]?.kind === "story") for (const k of ["kicker", "headline", "subline", "footnote", "source"]) if (typeof settings[k] === "string" && settings[k]) words[k] = settings[k] as string;
    return { id: w.id, view: String(w.template), title: w.title, metrics: [...new Set(widgetMetricIds(w.metric_ids ?? [], w.settings))].map((m) => slugOf.get(m)).filter((x): x is string => Boolean(x)), ...(Object.keys(words).length ? { words } : {}), ...noteOf(w), ...sectionOf(w) };
  });
  return {
    ...summaryOf(s), name: s.name, intro: s.intro, hiddenWidgets: s.hiddenParts, widgets,
    // Data was cut to the Metrics the creator sees now; the unit is the one the Snapshot kept.
    metrics: open.map((m) => ({ slug: m.slug, name: m.name, unit: m.unit, values: (s.data.series[m.slug] ?? []).slice(-SNAPSHOT_VALUES_PER_METRIC).map((p) => ({ period: p.period, value: p.value })) })),
    corrections: s.corrections.filter((c) => openSlugs.has(c.slug)).map((c) => ({ metric: c.slug, period: c.period, was: c.was, now: c.now })),
    // Missing values only: people, Questions and Tasks stay with the people on the dashboard. The same cut as the values.
    missing: (s.missing?.lines ?? []).flatMap((l) => {
      const slug = l.kind === "value" ? slugOf.get(l.metricId) : undefined;
      return l.kind === "value" && slug ? [{ metric: slug, periods: l.periods, arrivedSince: l.since.map((x) => ({ period: x.start, value: x.value })) }] : [];
    }),
  };
}

/** Takes a Snapshot of a dashboard for a period that is over, as the key's creator (scope dashboards:write; only
 * while their role may create, and only a dashboard they own or edit and whose Metrics they all see). It starts as
 * a draft for the owner and Editors to show. A refusal in Ziffr's words about the request is Unusable (422). */
export async function takeSnapshotWithKey(actor: KeyActor, dashboardId: number, period: { kind: string; start: string }): Promise<ApiSnapshotSummary> {
  assertScope(actor, "dashboards:write");
  assertCan(creatorOf(actor), "create");
  if (!SNAPSHOT_PERIOD_KINDS.includes(period.kind as SnapshotPeriodKind)) throw new Unusable("Pick a week, month, quarter, half-year or year to take the Snapshot of.");
  let id: number;
  try {
    id = await takeSnapshot(creatorOf(actor), Number(dashboardId), period, { accessKeyId: Number(actor.key.id) });
  } catch (e) {
    // takeSnapshot's refusals (not over yet, taken already, too large) are words for the person asking; anything else is a 500.
    if (e instanceof Refused) throw new Unusable(e.message);
    throw e;
  }
  const made = (await listSnapshots(creatorOf(actor), Number(dashboardId))).find((s) => s.id === id);
  if (!made) throw new Forbidden();
  return summaryOf(made);
}
