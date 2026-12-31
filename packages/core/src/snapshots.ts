// Snapshots (spec 0013, ticket #175; ADR 0007; GLOSSARY: Snapshot, Dashboard, Finding, Version): a dashboard as it
// stood for one week, month, quarter, half-year or year (spec 0020). Taking one copies the dashboard's layout and the values up to the end of
// the period, as the person taking it sees them, cut down the way a View Link is: only the Metrics on it, names
// without contact details, nothing to act on. Those never change (the database refuses it). What people write about
// it, the introduction and each Finding's words, is kept apart and stays editable; every change is a Version.
//
// One visibility system, all the way through (decided on #193): a Snapshot has no audience of its own. Whoever may
// open the dashboard may open its Snapshots once they are shown, and sees in them only the Metrics they may see now,
// as on the live dashboard; until then they are drafts for the dashboard's owner and Editors who see all they kept.
// Losing access to the dashboard loses its Snapshots; losing a Metric loses it in every Snapshot too. A Metric deleted
// since stays, marked as deleted, for who saw it when it was deleted (deleted-metrics.ts, spec 0065).
import { getMetrics } from "./workspace-data";
import { captureNotes, goalsStillNoted, notesForReader } from "./kept-notes";
import { lockedKitThings } from "./kit-lock";
import { readsAllRatings, settingsWithoutNamers } from "./rating-widget-guard";
import { readsAllSeen } from "./what-changed-rank";
import { track } from "./analytics";
import { allowedNow, restsNow } from "./total-parts";
import type { KeptData } from "./total-views";
import { recordedWidgets } from "./tag-widgets";
import { assertCan, Forbidden, Refused, type Actor } from "./actor";
import { sendingLimit } from "./sending-limit";
import { sendingLimitDefault } from "./sending-limits";
import { visibleToPrograms, getCanvasData, peopleFor, visibleDashboards, type DashboardAccess } from "./access";
import { fontSet, inFontSet } from "./font-sets";
import { assertSeesKeptMetrics, DELETED_MARK, seenInSnapshots } from "./deleted-metrics";
import { audit } from "./audit-log";
import { db } from "./db";
import { mapBreakdownLabels, openFrozenData, openObject, opening, sealFrozenData, sealing, sealObject, mapSettingsWords, WORD_KEYS } from "./sealed-words";
import { openRows, reserveIds } from "./sealed-columns";
import { workspaceCipher } from "./workspace-keys";
import { scrubErasedGoalWords } from "./goal-words-scrub";
import { periodsSeenBy } from "./value-notes";
import { nameHider } from "./hide-names";
import { peopleToHide } from "./submissions";
import { widgetWithoutOutside, withoutKeptResult } from "./deck-content";
import { analysesPlanOf } from "./analyses-plan";
import { assertSeesForCopy, offeredKeptFor, offeredToKeep } from "./offered-copies";
import type { OfferedTile } from "./offered-dashboards";
import { gatherMissing, readMissing } from "./missing";
import { isComplete, keptMissing, type KeptMissing, type MissingShown } from "./missing-rules";
import { closesOn } from "./closing";
import { dataAsOf, firstValueEnd, withoutGoals, snapshotChoicesFor, snapshotPeriod, type SnapshotChoices, type SnapshotPeriod, type SnapshotPeriodKind, withoutNoteId } from "./snapshot-periods";
import { ensureBaseline, recordVersion } from "./versions";
import { shownData } from "./view-links";
import { widgetMetricIds } from "./widget-metrics";
import { workspaceToday } from "./workspace-clock";
import type { CanvasData, Widget, WidgetSettings } from "./types";
import { yearStartOf } from "./fiscal-year";
import { keptUnit } from "./units";
import { keptMethod } from "./attainment-method";
import { normalizeMetric } from "./metric-row";
import { numberStyleOf } from "./workspace-settings";
import { dayAfter } from "./display-periods";
import { refuseSeeded, refuseShowcase } from "./demo-seeded-rows";
import { assertSnapshotTurn, type SnapshotTurn } from "./demo-snapshot-lock";
import { DEMO_ROW_CAPS, DEMO_SNAPSHOT_LIMITS } from "./demo-limits";
import { demoLimitWords } from "./demo-words";
import { DemoSizeRefused } from "./demo-visitor-limits";
import { demoCount, demoData } from "./demo-query";
import type { DemoTextKind } from "./demo-text";
import { demoKindOfWord, inDemoVisit, visitorOptionalText } from "./demo-visitor-words";
import { cleanNoteHeading, cleanNoteText, NOTE_TEXT_MAX } from "./note-widget";
import { withoutLineage } from "./lineage-strip";
import { cutSectionIds, widgetForReader, withoutCutSectionWords } from "./section-rules";
import { lateForSections } from "./section-late";

/** The words of a widget a Snapshot keeps editable: its title and a Finding's kicker, headline, subline, footnote
 * and source. Everything else about it is frozen. */
export { WORD_KEYS };
/** One of the words a Snapshot keeps editable. */
export type WordKey = (typeof WORD_KEYS)[number];
/** The words of one widget in a Snapshot. */
export type WidgetWords = Partial<Record<WordKey, string>>;
/** What people write about a Snapshot: its introduction, and each widget's words by widget id. */
export type SnapshotWords = { intro?: string; widgets?: Record<string, WidgetWords> };

/** The frozen part of a Snapshot: the dashboard's name, theme and widgets, and the data drawn, cut at the period. `data`
 * is sealed as a whole where the Workspace seals (spec 0028); `metricIds` is the plain list of the Metrics it kept (ids
 * only, no names), so who may open a draft can be asked without opening it. Snapshots frozen before have neither a
 * sealed `data` nor `metricIds`: their Metrics are read from `data.metrics`. `fontSet` is the dashboard's own Font Set,
 * by name, only where it had one; the Themes in `data` keep their own fonts. */
type Frozen = { name: string; themeId: number | null; fontSet?: string; widgets: Widget[]; data: CanvasData; metricIds?: number[]; includesOffered?: boolean; offered?: Record<number, OfferedTile>;
  /** What was missing when it was taken, as ids only (missing.ts reads it for each reader). Absent before spec 0139. */
  missing?: KeptMissing };

/** The Metric ids a Snapshot kept, from what SQL reads of its frozen part (`ids`, and the older `legacy` data.metrics).
 * Null when it says neither: a Snapshot that does not say what it kept is not opened by anyone who has not seen it, never
 * read as one that kept nothing (which every viewer would pass). */
export function keptIds(row: { ids?: unknown; legacy?: unknown } | null | undefined): number[] | null {
  const list = Array.isArray(row?.ids) ? row.ids : Array.isArray(row?.legacy) ? (row.legacy as { id?: unknown }[]).map((m) => m?.id) : null;
  return list === null ? null : list.map(Number);
}

/** The longest introduction, and the longest single word field, a Snapshot keeps. */
const MAX_INTRO = 4000;
const MAX_WORD = 600;
/** The largest frozen part a Snapshot may keep, in characters of JSON (the database allows a little more). */
const MAX_FROZEN = 7_500_000;
/** How many Snapshots a dashboard keeps at most, and how far back one may be taken, in years. */
export const MAX_SNAPSHOTS = sendingLimitDefault("snapshotsPerDashboard");
/** How many years back a Snapshot may be taken. */
export const MAX_YEARS_BACK = 10;

/** A Snapshot as lists show it, without its frozen part. */
export type SnapshotSummary = {
  id: number; dashboardId: number; kind: SnapshotPeriodKind; start: string; end: string; label: string;
  takenBy: string; takenAt: string; automatic: boolean; shownAt: string | null; wordsChangedAt: string | null;
  /** Taken by hand before the period was closed (GLOSSARY: Interim Snapshot); false for the Closing one. */
  interim: boolean;
};

/** A Snapshot opened to read: its summary, the dashboard's name and theme then, the introduction, and its widgets
 * with their words, drawn from the data it kept. `canWrite` for the dashboard's owner and Editors. */
export type OpenSnapshot = SnapshotSummary & { name: string; themeId: number | null; intro: string; widgets: Widget[]; data: CanvasData; canWrite: boolean; canDelete: boolean;
  /** How many of its widgets the reader does not get, because they draw Metrics the reader may not see now. */
  hiddenParts: number;
  /** The names of the Metrics it shows the reader that have been deleted since, without the mark. */
  deletedMetrics: string[];
  corrections: Correction[];
  /** What was missing when it was taken, the lines this reader may see; null when nothing was, or it was not kept then. */
  missing: MissingShown | null;
  /** For an interim one: the period's Closing Snapshot, when there is one the reader may open. */
  closingId: number | null };

/** A value the Snapshot kept that differs from the one recorded now (#177): the Snapshot keeps `was`; `now` is the
 * current value, null when it was removed. Only for Metrics the reader sees now. */
export type Correction = { metricId: number; slug: string; period: string; was: number; now: number | null };

const SUMMARY = "id, dashboard_id, period_kind, period_start, period_end, label, taken_by, taken_at, automatic, interim, shown_at, words_changed_at";

type Row = { id: number; dashboard_id: number; period_kind: SnapshotPeriodKind; period_start: string; period_end: string; label: string; taken_by: string; taken_at: string; automatic: boolean; interim: boolean; shown_at: string | null; words_changed_at: string | null; workspace_id?: string; frozen?: Frozen | null; words?: SnapshotWords };

const summary = (r: Row): SnapshotSummary => ({
  id: r.id, dashboardId: r.dashboard_id, kind: r.period_kind, start: r.period_start, end: r.period_end, label: r.label,
  takenBy: r.taken_by, takenAt: r.taken_at, automatic: r.automatic, shownAt: r.shown_at, wordsChangedAt: r.words_changed_at, interim: Boolean(r.interim),
});

/** The actor's role on a dashboard of their workspace, or null. */
async function roleOn(actor: Actor, dashboardId: number, known?: readonly DashboardAccess[]) {
  return (known ?? (await visibleDashboards(actor.workspaceId, actor.personId))).find((d) => d.id === dashboardId) ?? null;
}

/** A widget's words as the Snapshot starts with them: what it says now. */
function wordsOf(w: Widget): WidgetWords {
  const s = (w.settings ?? {}) as Record<string, unknown>;
  const out: WidgetWords = {};
  if (w.title) out.title = w.title;
  for (const k of WORD_KEYS) if (k !== "title" && typeof s[k] === "string" && s[k]) out[k] = s[k] as string;
  return out;
}

/** The widgets a Snapshot of a dashboard would keep, and the Metrics they draw, as the actor sees the dashboard now. */
export async function snapshotWidgets(actor: Actor, dashboardId: number): Promise<{ widgets: Widget[]; metricIds: number[] }> {
  const ws = actor.workspaceId;
  const { data: rows } = await db().from("widgets").select("*").eq("workspace_id", ws).eq("dashboard_id", dashboardId).order("y").order("x");
  // Nothing in a free layout may load from another site when shown (spec 0009).
  // A widget of "all Metrics tagged X" is kept with the Metrics the person taking it sees now, and follows the Tag no more (spec 0038).
  // An "all Ratings I may see" Goals overview is left out: a copy can only hold the Ratings it carries, so it would show a partial count (spec 0124).
  const widgets = (await recordedWidgets(actor, ((await openRows("widgets", ws, rows)) as Widget[]).map((w) => widgetWithoutOutside(withoutLineage({ ...w, settings: settingsWithoutNamers(w.settings) }))))).filter((w) => !readsAllRatings(w.template, w.settings) && !readsAllSeen(w.template, w.settings));
  return { widgets, metricIds: [...new Set(widgets.flatMap((w) => widgetMetricIds(w.metric_ids, w.settings)))] };
}

/** Whether the actor may take a Snapshot of the dashboard now: the rule `takeSnapshot` applies, without taking one (its
 * owner or an Editor, who sees every Metric on it). A Workflow's Send Snapshot step asks it when saved and when it runs. */
export async function mayTakeSnapshot(actor: Actor, dashboardId: number): Promise<boolean> {
  if (!Number.isInteger(dashboardId)) return false;
  const dash = await roleOn(actor, dashboardId);
  if (!dash || (dash.role !== "owner" && dash.role !== "editor")) return false;
  try {
    await assertSeesForCopy(actor, (await snapshotWidgets(actor, dashboardId)).metricIds);
    return true;
  } catch (err) {
    if (err instanceof Forbidden) return false;
    throw err;
  }
}

/** Which finished periods can be taken as a Snapshot of the dashboard, for the person about to take one. It asks
 * what `takeSnapshot` asks (may create; the dashboard's owner or an Editor; sees every Metric on it) and reads the
 * values the same way. What leaves the core is only which periods have values, when none does the day the first can be
 * taken, and the id of a period's Snapshot where the person may open it (the rule of `listSnapshots`): no values and
 * no Metrics. A dashboard without Metrics (Notes, free layouts) has no period ruled out for want of values. `today`
 * (yyyy-mm-dd) is the workspace's own day unless given. */
export async function snapshotChoices(actor: Actor, dashboardId: number, opts: { today?: string } = {}): Promise<SnapshotChoices> {
  assertCan(actor, "create");
  if (!Number.isInteger(dashboardId)) throw new Forbidden();
  const dash = await roleOn(actor, dashboardId);
  if (!dash || (dash.role !== "owner" && dash.role !== "editor")) throw new Forbidden();
  const { metricIds } = await snapshotWidgets(actor, dashboardId);
  await assertSeesForCopy(actor, metricIds);
  const ws = actor.workspaceId;
  let first: string | null | undefined;
  if (metricIds.length) {
    const full = await getCanvasData(ws, actor.personId, { seriesOf: metricIds });
    first = firstValueEnd(shownData(full, new Set(metricIds), dash.theme_id ?? null, () => true));
  }
  // Every one the dashboard keeps (at most a few hundred), not only the newest a list shows.
  const { data, error } = await db().from("dashboard_snapshots").select(SUMMARY).eq("workspace_id", ws).eq("dashboard_id", dashboardId).is("deleted_at", null);
  if (error) throw error;
  const taken = (await listable(actor, (data ?? []) as Row[])).map(summary);
  const today = opts.today ?? (await workspaceToday(ws));
  const choices = snapshotChoicesFor(first, today, await yearStartOf(ws), taken);
  const closes = await closesOn(actor, dashboardId, metricIds, Object.values(choices).flatMap((c) => c.periods), today);
  for (const c of Object.values(choices)) for (const p of c.periods) p.closes = closes.has(`${p.kind}:${p.start}`);
  return choices;
}

/** In a demo visit, refuses in plain words, without computing anything, a Snapshot that is certain to fail at the write: the demo
 * holds its most (visitors' Snapshots since the seed), or there is one of that dashboard and period already. Asked before the
 * demo's one turn is taken, so a script cannot keep the turn busy with Snapshots that could never be saved, and again by
 * `takeSnapshot` before it computes. Nothing outside a demo visit. */
export async function assertSnapshotRoom(actor: Actor, dashboardId: number, period: { kind: unknown; start: unknown }): Promise<void> {
  if (!inDemoVisit(actor) || !Number.isInteger(dashboardId)) return;
  const ws = actor.workspaceId;
  const state = demoData(await db().from("demo_state").select("seed_done_at").maybeSingle());
  // The seed is not finished: the database refuses the write too ("starting fresh").
  if (!state?.seed_done_at) throw new DemoSizeRefused(demoLimitWords("starting"));
  const count = demoCount(await db().from("dashboard_snapshots").select("id", { count: "exact", head: true }).eq("workspace_id", ws).gt("created_at", state.seed_done_at as string));
  if (count >= DEMO_ROW_CAPS.snapshots) throw new DemoSizeRefused(demoLimitWords("snapshots"));
  const p = snapshotPeriod(period?.kind as SnapshotPeriodKind, String(period?.start ?? ""), await yearStartOf(ws));
  if (!p) return;
  const same = demoData(await db().from("dashboard_snapshots").select("id").eq("workspace_id", ws).eq("dashboard_id", dashboardId).eq("period_kind", p.kind).eq("period_start", p.start).eq("interim", false).is("deleted_at", null).limit(1));
  if (same?.length) throw new Refused(`There is a Snapshot of ${p.label} already. Open it, or delete it first.`);
}

/** Takes a Snapshot of a dashboard for a week, month, quarter, half-year or year (`start` is its first day) that is over, within the
 * last ten years: the dashboard's owner and Editors, who must see every Metric on it. It starts as a draft. It is the period's
 * Closing Snapshot when Ziffr takes it (`automatic`), when it is taken to close the period (`close`), or when the period is
 * closed anyway: everything Locked, or its closing day passed (closing.ts). Until then it is an interim one, which replaces
 * the interim one before it. A period with a Closing Snapshot takes no other. `today` (yyyy-mm-dd) is the workspace's own day unless given, as the daily run does. Returns its id. */
export async function takeSnapshot(actor: Actor, dashboardId: number, period: { kind: unknown; start: unknown }, opts: { automatic?: boolean; close?: boolean; today?: string; accessKeyId?: number; workflowId?: number; turn?: SnapshotTurn } = {}): Promise<number> {
  assertCan(actor, "create");
  if (!Number.isInteger(dashboardId)) throw new Forbidden();
  const p = snapshotPeriod(period?.kind as SnapshotPeriodKind, String(period?.start ?? ""), await yearStartOf(actor.workspaceId));
  if (!p) throw new Refused("Pick a week, month, quarter, half-year or year to take the Snapshot of.");
  const dash = await roleOn(actor, dashboardId);
  if (!dash || (dash.role !== "owner" && dash.role !== "editor")) throw new Forbidden();
  // In the demo: only with the demo's one turn to take a Snapshot, and never of the showcase, which is refused before any numbers are computed.
  assertSnapshotTurn(actor, opts.turn);
  await refuseShowcase(actor, "dashboard", dashboardId);
  await assertSnapshotRoom(actor, dashboardId, period);
  const ws = actor.workspaceId;
  // Only a period that is over: one still running or to come would keep today's values under its name. And not
  // further back than anyone reports on, so nobody fills the database with Snapshots of the 1900s.
  const today = opts.today ?? (await workspaceToday(ws));
  if (p.end >= today) throw new Refused(`${p.label} is not over yet. Take its Snapshot once it is.`);
  if (Number(p.start.slice(0, 4)) < Number(today.slice(0, 4)) - MAX_YEARS_BACK) throw new Refused(`Snapshots go back ${MAX_YEARS_BACK} years at most.`);
  const { data: sofar, error: unread } = await db().from("dashboard_snapshots").select("id, interim, shown_at, taken_by, words_changed_at, period_kind, period_start").eq("workspace_id", ws).eq("dashboard_id", dashboardId).is("deleted_at", null);
  if (unread || !sofar) throw new Error("The dashboard's Snapshots could not be read.");
  const ofPeriod = sofar.filter((r) => r.period_kind === p.kind && r.period_start === p.start);
  if (ofPeriod.some((r) => !r.interim)) throw new Refused(`There is a Snapshot of ${p.label} already. Open it, or delete it first.`);
  const { widgets, metricIds } = await snapshotWidgets(actor, dashboardId);
  // Whoever takes it vouches for what it shows: every Metric on it must be one they see, or a live Offered Metric they read as a
  // non-Guest member (spec 0088 D5); never through an Access Key. The offered numbers are kept sealed in the data, marked.
  await assertSeesForCopy(actor, metricIds, { viaKey: opts.accessKeyId !== undefined });
  const interim = !opts.automatic && !opts.close && !(await closesOn(actor, dashboardId, metricIds, [p], today)).has(`${p.kind}:${p.start}`);
  // The interim ones it takes the place of, by the rules of deleting one; one that stays counts as any other Snapshot does.
  const replaced = await replaceable(actor, dash.role, ofPeriod.filter((r) => r.interim && (interim || !r.shown_at)), opts.accessKeyId, opts.automatic);
  // One interim Snapshot per period: where the actor may not replace the one there is, they take none beside it.
  if (interim && replaced.length < ofPeriod.length) throw new Refused(`There is an interim Snapshot of ${p.label} already, and ${opts.accessKeyId === undefined ? "only the dashboard's owner can replace it" : "it was shown, written in or taken by someone else, so it is replaced in Ziffr only"}.`);
  const most = await sendingLimit("snapshotsPerDashboard");
  if (sofar.length - replaced.length >= most) throw new Refused(`A dashboard keeps ${most} Snapshots at most. Delete old ones first.`);
  const offered = await offeredToKeep(actor, metricIds, p.end);
  const full = await getCanvasData(ws, actor.personId, { seriesOf: metricIds, keepNoteId: true });
  // The values of the Metric periods complete by the period's last day; Targets and Projections as they are now.
  // The taker is given what they may see of each Total; what each period rested on is kept, for whoever reads it later.
  // A Goal tile's note extract is kept with the Snapshot as it was (and its id, so erasing the note for good can empty it: `scrubGoalWords`).
  const cut = dataAsOf(shownData(full, new Set(metricIds), dash.theme_id ?? null, () => true), p.end);
  // What a Section's line said was late, among the periods this Snapshot holds.
  cut.late = await lateForSections(ws, widgets, full.metrics.filter((m) => metricIds.includes(m.id)), { until: p.end });
  const rests = await restsNow(ws, cut);
  // Each note as it is now, for the periods kept, as the taker reads it (spec 0064).
  const notes = await captureNotes(actor, cut.metrics, cut.series);
  if (notes) cut.notes = notes;
  const data: KeptData & { offered?: Record<number, OfferedTile> } = { ...cut, ...(rests ? { rests } : {}), ...(offered ? { offered } : {}) };
  // What was missing on the day, as ids only: read from the values as the taker sees them, before anything can arrive.
  const missing = await gatherMissing(ws, {
    metrics: full.metrics.filter((m) => metricIds.includes(m.id) && cut.metrics.some((x) => x.id === m.id)), p, today, flows: opts.workflowId ? [opts.workflowId] : [],
    stands: (m, start) => ((cut.pending?.[m.id] ?? []).includes(start) ? "waits" : (cut.series[m.slug] ?? []).some((x) => x.period === start) || cut.breakdowns?.[m.id]?.[start] ? "in" : "out"),
  });
  // Each widget keeps what drawing needs, nothing else.
  const kept = widgets.map((w) => ({ id: w.id, template: w.template, metric_ids: w.metric_ids, settings: w.settings, title: w.title, x: w.x, y: w.y, w: w.w, h: w.h }) as Widget);
  // The words are kept apart (and sealed, spec 0028) and every reader puts them back on the widgets: the frozen part
  // never holds them, so it is not a second, readable copy.
  const words: SnapshotWords = { intro: String(dash.intro ?? ""), widgets: Object.fromEntries(kept.map((w) => [String(w.id), wordsOf(w)])) };
  // A key Ziffr does not know is not kept.
  const font = fontSet(dash.font_set)?.key;
  const frozen: Frozen = { name: dash.name, themeId: dash.theme_id ?? null, ...(font ? { fontSet: font } : {}), widgets: kept.map((w) => ({ ...w, title: null, settings: mapSettingsWords(w.settings, () => undefined) as WidgetSettings })), data, ...(isComplete(missing) ? {} : { missing }) };
  // The words are bound to their Snapshot, so its id is taken first.
  const [snapshotId] = await reserveIds("dashboard_snapshots", 1);
  // The Breakdown labels it froze are words too: sealed for this Snapshot, at their place in its data.
  const cipher = await workspaceCipher(ws);
  const labelled: Frozen = { ...frozen, ...(offered ? { includesOffered: true } : {}), metricIds: data.metrics.map((m) => m.id), data: mapBreakdownLabels(frozen.data, sealing(cipher, "dashboard_snapshots", snapshotId), "frozen.data.") };
  // Then the whole data, with its values, names and Targets, as one sealed text.
  const sealedFrozen = sealFrozenData(cipher, "dashboard_snapshots", snapshotId, labelled);
  if (JSON.stringify(sealedFrozen).length > MAX_FROZEN) throw new Refused("This dashboard holds too much to keep as a Snapshot. Take one of a smaller dashboard.");
  // A visitor's Snapshot is smaller still: the demo holds twenty of them, and the size is known before anything is written.
  if (inDemoVisit(actor) && JSON.stringify(sealedFrozen).length > DEMO_SNAPSHOT_LIMITS.frozenBytes) throw new DemoSizeRefused("This dashboard holds too much to keep as a Snapshot in the demo. Take one of a smaller dashboard.");
  const { data: made, error } = await db().from("dashboard_snapshots").insert({
    id: snapshotId, workspace_id: ws, dashboard_id: dashboardId, period_kind: p.kind, period_start: p.start, period_end: p.end, label: p.label,
    taken_by: actor.personId, automatic: Boolean(opts.automatic), interim, frozen: sealedFrozen, words: await sealedWords(ws, snapshotId, words),
  }).select("id").single();
  if (error?.code === "23505") throw new Refused(`There is a Snapshot of ${p.label} already. Open it, or delete it first.`);
  if (error || !made) throw new Error("The Snapshot could not be taken.");
  await dropInterim(actor, { id: dashboardId, name: dash.name, role: dash.role }, p, replaced, snapshotId, interim, opts.accessKeyId, opts.automatic);
  await scrubErasedGoalWords(ws, cut, { table: "dashboard_snapshots", id: made.id as number }); // a note erased for good while this was being taken
  await audit(actor, { kind: "snapshot.taken", object: { type: "dashboard", id: dashboardId, name: dash.name }, accessKeyId: opts.accessKeyId, details: { snapshot_id: made.id, period: p.label, ...(offered ? { includes_offered: true } : {}), automatic: Boolean(opts.automatic), ...(interim ? { interim: true } : {}), ...(missing.values.length ? { values_missing: missing.values.length } : {}), ...(missing.tasks.length ? { tasks_missing: missing.tasks.length } : {}), ...(opts.accessKeyId ? { via: "api" } : {}), ...(opts.workflowId ? { via: "workflow", workflow_id: opts.workflowId } : {}) } });
  track(actor, "snapshot_taken", { trigger: opts.accessKeyId ? "access_key" : opts.automatic ? "automatic" : "person" });
  return made.id as number;
}

/** Closes a finished period now (GLOSSARY: Closing Snapshot): takes its Closing Snapshot by hand though something is still
 * missing; what is, is kept with it. The rules are those of `takeSnapshot`. It cannot be undone except by deleting it. */
export async function closePeriodNow(actor: Actor, dashboardId: number, period: { kind: unknown; start: unknown }, opts: { today?: string; turn?: SnapshotTurn } = {}): Promise<number> {
  return takeSnapshot(actor, dashboardId, period, { ...opts, close: true });
}

/** Which interim Snapshots the actor may have replaced, by the rules of `deleteSnapshot`: the dashboard's owner any; an Editor
 * only a draft they took themselves that nobody was shown or has written in, so taking one never removes what others
 * were given or wrote. An Access Key is held to the Editor's rule whatever the person's role: a program may not remove what
 * was shown or written, as it cannot delete a Snapshot either. What Ziffr takes by itself or for a Workflow (`automatic`)
 * is held to it too for a written draft: nobody's words go without someone choosing to. Never one of the demo's seed. */
async function replaceable(actor: Actor, role: string, rows: { id: number; shown_at: string | null; taken_by: string | null; words_changed_at: string | null }[], accessKeyId?: number, automatic?: boolean): Promise<number[]> {
  const own = role !== "owner" || accessKeyId !== undefined;
  const out: number[] = [];
  for (const r of rows) {
    if (own && (r.taken_by !== actor.personId || r.shown_at)) continue;
    if (own || (automatic && !r.shown_at)) {
      if (r.words_changed_at) continue;
      // A draft that was written in has a Version.
      const { count, error } = await db().from("versions").select("id", { count: "exact", head: true }).eq("object_type", "snapshot").eq("object_id", r.id);
      if (error || count) continue;
    }
    if (await refuseSeeded(actor, "dashboard_snapshots", r.id).then(() => true, () => false)) out.push(r.id);
  }
  return out;
}

/** Removes the interim Snapshots a new one takes the place of, as `deleteSnapshot` does: numbers, words and Versions go, and
 * each is written down. What may go is asked again now, since taking one takes a while: one shown or written in meanwhile
 * stays. The new Snapshot is there by now, so a failure here leaves an extra one, never none. */
async function dropInterim(actor: Actor, dash: { id: number; name: string; role: string }, p: SnapshotPeriod, ids: number[], by: number, interim: boolean, accessKeyId?: number, automatic?: boolean): Promise<void> {
  if (!ids.length) return;
  const ws = actor.workspaceId;
  const { data: rows } = await db().from("dashboard_snapshots").select("id, shown_at, taken_by, words_changed_at").eq("workspace_id", ws).eq("interim", true).in("id", ids).is("deleted_at", null);
  for (const id of await replaceable(actor, dash.role, (rows ?? []).filter((r) => interim || !r.shown_at), accessKeyId, automatic)) {
    let q = db().from("dashboard_snapshots").update({ deleted_at: new Date().toISOString(), deleted_by: actor.personId, frozen: null, words: {} }).eq("id", id).eq("workspace_id", ws).eq("interim", true).is("deleted_at", null);
    // Only the owner in person, taking a new interim one, replaces one that was shown.
    if (!interim || dash.role !== "owner" || accessKeyId !== undefined) q = q.is("shown_at", null);
    if (automatic) q = q.is("words_changed_at", null);
    const { data: gone, error } = await q.select("id");
    if (error) console.error("An interim Snapshot that was replaced could not be removed");
    if (error || !gone?.length) continue;
    await db().from("versions").delete().eq("object_type", "snapshot").eq("object_id", id);
    await audit(actor, { kind: "snapshot.deleted", object: { type: "dashboard", id: dash.id, name: dash.name }, accessKeyId, details: { snapshot_id: id, period: p.label, replaced_by: by } });
  }
}

/** A dashboard's Snapshots the actor may open, newest period first: shown ones for everyone who may open the
 * dashboard, drafts too for its owner and Editors. */
export async function listSnapshots(actor: Actor, dashboardId: number, known?: readonly DashboardAccess[]): Promise<SnapshotSummary[]> {
  if (!Number.isInteger(dashboardId)) throw new Forbidden();
  // `known`: this actor's own switchableDashboards, when the caller has them already.
  const dash = await roleOn(actor, dashboardId, known);
  if (!dash) throw new Forbidden();
  let q = db().from("dashboard_snapshots").select(SUMMARY).eq("workspace_id", actor.workspaceId).eq("dashboard_id", dashboardId).is("deleted_at", null);
  if (dash.role !== "owner" && dash.role !== "editor") q = q.not("shown_at", "is", null);
  // Newest first by the period's last day; of those ending on the same day the longer first: 2026, H2 2026, Q4
  // 2026, December 2026.
  const { data } = await q.order("period_end", { ascending: false }).order("period_start").order("interim").order("id", { ascending: false }).limit(200);
  return (await listable(actor, (data ?? []) as Row[])).map(summary);
}

/** Of a dashboard's Snapshot rows, those that may be told to someone who already passed the dashboard's own check. A
 * draft is listed only to those who could open it: its label and period say what it covers, so an owner or Editor who
 * does not see every Metric it kept gets neither (#448, the same rule as `readable`). */
async function listable(actor: Actor, rows: Row[]): Promise<Row[]> {
  const drafts = rows.filter((r) => !r.shown_at).map((r) => r.id);
  if (!drafts.length) return rows;
  const [{ data: kept, error }, { visible }] = await Promise.all([
    db().from("dashboard_snapshots").select("id, ids:frozen->metricIds, legacy:frozen->data->metrics").eq("workspace_id", actor.workspaceId).in("id", drafts),
    seenInSnapshots(actor.workspaceId, actor.personId),
  ]);
  if (error) throw error;
  // Allowed ones are listed, so a draft that did not come back is left out rather than shown.
  const allowed = new Set(((kept ?? []) as unknown as { id: number; ids?: unknown; legacy?: unknown }[])
    .filter((k) => (keptIds(k) ?? [-1]).every((m) => visible.has(m))).map((k) => k.id));
  return rows.filter((r) => r.shown_at || allowed.has(r.id));
}

/** The Snapshot with its dashboard role, if the actor may open it; Forbidden otherwise. */
async function readable(actor: Actor, snapshotId: number, columns: string) {
  if (!Number.isInteger(snapshotId)) throw new Forbidden();
  const { data } = await db().from("dashboard_snapshots").select(columns).eq("id", snapshotId).eq("workspace_id", actor.workspaceId).is("deleted_at", null).maybeSingle();
  const row = data as unknown as Row | null;
  if (!row) throw new Forbidden();
  if (row.frozen) {
    // Data that does not open reads as a Snapshot that is not there.
    const opened = await openedFrozen(actor.workspaceId, row.id, row.frozen);
    if (!opened) throw new Forbidden();
    row.frozen = opened;
  }
  const dash = await roleOn(actor, row.dashboard_id);
  if (!dash) throw new Forbidden();
  const writer = dash.role === "owner" || dash.role === "editor";
  // A draft is for the dashboard's owner and Editors only, and only for those who see every Metric it kept: whoever
  // reads, writes or shows a draft vouches for it, as whoever took it did (second security review of spec 0013).
  if (!row.shown_at) {
    if (!writer) throw new Forbidden();
    await assertSeesKept(actor, snapshotId);
    // A draft that kept offered numbers is for those who are given them (spec 0088 D5).
    const kept = row.frozen?.offered;
    if (kept && Object.keys(kept).length !== Object.keys((await offeredKeptFor(actor, kept, row.taken_at)) ?? {}).length) throw new Forbidden();
  }
  return { row, role: dash.role, writer };
}

/** Whether the actor may read a Snapshot and its Versions, and write its words: the same rules as opening it. */
export async function snapshotAccess(actor: Actor, snapshotId: number): Promise<{ view: boolean; edit: boolean }> {
  try {
    const { writer } = await readable(actor, snapshotId, "id, dashboard_id, shown_at");
    return { view: true, edit: writer };
  } catch (err) {
    if (err instanceof Forbidden) return { view: false, edit: false };
    throw err;
  }
}

/** Refuses anyone who does not see every Metric a Snapshot kept. */
async function assertSeesKept(actor: Actor, snapshotId: number) {
  const { data } = await db().from("dashboard_snapshots").select("ids:frozen->metricIds, legacy:frozen->data->metrics").eq("id", snapshotId).eq("workspace_id", actor.workspaceId).maybeSingle();
  const kept = keptIds(data as { ids?: unknown; legacy?: unknown } | null);
  if (kept === null) throw new Forbidden();
  await assertSeesKeptMetrics(actor, kept);
}

/** A Snapshot's data, counting "to date" from the day after its period (spec 0018): a widget shown by quarter keeps
 * what it showed then, a quarter still running then marked so, however long ago that was. */
function keptDay(data: CanvasData, row: Pick<Row, "period_end">): CanvasData {
  return { ...data, today: dayAfter(row.period_end) };
}

/** A Snapshot's frozen part with its data and Breakdown labels opened; ones frozen before sealing pass as they are. Null
 * when the data does not open: the Snapshot then reads as missing. */
async function openedFrozen(ws: string, snapshotId: number, frozen: Frozen): Promise<Frozen | null> {
  const cipher = await workspaceCipher(ws);
  const opened = openFrozenData(cipher, "dashboard_snapshots", snapshotId, frozen);
  if (!opened) return null;
  // The offered numbers are set aside: only `offeredKeptFor` gives them back, to a person (spec 0088 D5). Every reader that does
  // not ask (a link, a Guest's page, a key) therefore never holds them.
  const { offered, ...rest } = opened.data as CanvasData & { offered?: Record<number, OfferedTile> };
  return { ...opened, data: mapBreakdownLabels(rest as CanvasData, opening(cipher, "dashboard_snapshots", snapshotId), "frozen.data."), ...(frozen.includesOffered && offered ? { offered } : {}) };
}

/** What a Snapshot kept, in the fonts it is drawn in (spec 0078): the dashboard's own Font Set as it kept it, else the
 * team default of today, else its Theme's own. Never written back. */
async function inKeptFonts(ws: string, data: CanvasData, own: string | undefined): Promise<CanvasData> {
  const { data: team } = await db().from("workspaces").select("font_set").eq("id", ws).maybeSingle();
  return inFontSet(data, own, team?.font_set as string | null | undefined);
}

/** A Snapshot's words sealed for it, as they are stored (spec 0028): bound to the Workspace and the Snapshot. */
export async function sealedWords(ws: string, snapshotId: number, words: SnapshotWords): Promise<Record<string, unknown>> {
  return sealObject(await workspaceCipher(ws), { table: "dashboard_snapshots", column: "words", row: snapshotId }, words);
}

/** The words of a Snapshot row, opened; plain ones from before sealing pass as they are, ones that do not open read as
 * none. */
async function readWords(ws: string, row: { id: number; words?: unknown }): Promise<SnapshotWords> {
  return openObject(await workspaceCipher(ws), { table: "dashboard_snapshots", column: "words", row: row.id }, row.words) as SnapshotWords;
}

/** A Snapshot's widgets carrying the words written about them. */
function withWords(widgets: Widget[], words: SnapshotWords): Widget[] {
  return widgets.map((w) => {
    const own = words.widgets?.[String(w.id)] ?? {};
    const settings: WidgetSettings = { ...(w.settings ?? {}) };
    for (const k of WORD_KEYS) if (k !== "title") (settings as Record<string, unknown>)[k] = own[k] || undefined;
    return { ...w, title: own.title || null, settings };
  });
}

/** Opens a Snapshot to read: its widgets carry the words written about them, drawn from the data it kept. */
/** `opts.noGoals` leaves the Goal tiles' note extracts out: for a caller that does not draw them (API, export, a deck). */
/** `opts.asPerson` is said only by a caller that reads for a signed-in person on their own screen: it alone is given the offered numbers a
 * copy kept (spec 0088 D5). Never inferred from the actor: the API and every key path leave it out and get none. It must only be
 * passed by code serving a signed-in person (web pages), never by key, link, job, email or export code. The Deck PDF/PPTX export is
 * built in the browser from the page data, so a signed-in member's exported file holds the same numbers as their screen (the owner's open question; behaviour unchanged). */
export async function openSnapshot(actor: Actor, snapshotId: number, opts: { asPerson?: boolean; noGoals?: boolean; forExport?: boolean } = {}): Promise<OpenSnapshot> {
  const { row, role, writer } = await readable(actor, snapshotId, `${SUMMARY}, frozen, words`);
  const frozen = row.frozen as Frozen;
  const words = await readWords(actor.workspaceId, row);
  const data = await inKeptFonts(actor.workspaceId, keptDay(frozen.data, row), frozen.fontSet);
  const seen = await forReader(actor, withWords(frozen.widgets, words), data, frozen.themeId, undefined, opts.asPerson === true ? await offeredKeptFor(actor, frozen.offered, row.taken_at) : undefined, opts.forExport);
  const ids = seen.data.metrics.map((m) => m.id);
  const kept = keptMissing(frozen.missing);
  const now = ids.length ? await recordedNow(actor, ids) : null;
  const corrections = now ? correctedSince(seen.data, now) : [];
  // The box "What was missing" is read for this reader, by today's rules; a program gets the missing values only, and no name.
  const lines = await readMissing(actor, kept, { metrics: seen.data.metrics, now, valuesOnly: opts.asPerson !== true });
  return { ...summary(row), name: frozen.name, themeId: frozen.themeId, intro: String(words.intro ?? ""), widgets: seen.widgets, data: opts.noGoals ? withoutGoals(seen.data) : seen.data, hiddenParts: seen.hidden, deletedMetrics: seen.deleted, canWrite: writer, canDelete: role === "owner", corrections, missing: kept && lines.length ? { at: kept.at, lines } : null, closingId: row.interim ? await closingOf(actor, row) : null };
}

/** What was missing in a Snapshot, the lines the actor may read; null when they may not open it. Used where a Snapshot is
 * listed with how complete it is (snapshot-status.ts), so it is read by the same rules as the Snapshot itself. */
export async function missingOfSnapshot(actor: Actor, id: number): Promise<MissingShown | null> {
  const open = await openSnapshot(actor, id, { asPerson: true }).catch(() => null);
  return open && (open.missing ?? { at: open.takenAt.slice(0, 10), lines: [] });
}

/** The Closing Snapshot of an interim one's period, when the actor may open it. */
async function closingOf(actor: Actor, row: Row): Promise<number | null> {
  const { data } = await db().from("dashboard_snapshots").select(SUMMARY).eq("workspace_id", actor.workspaceId).eq("dashboard_id", row.dashboard_id).eq("period_kind", row.period_kind).eq("period_start", row.period_start).eq("interim", false).is("deleted_at", null);
  const dash = await roleOn(actor, row.dashboard_id);
  const writes = dash?.role === "owner" || dash?.role === "editor";
  return (await listable(actor, ((data ?? []) as Row[]).filter((r) => r.shown_at || writes)))[0]?.id ?? null;
}

/** What the Totals in a Snapshot rested on when it was taken (total-views.ts). Server only: it names Metrics its reader
 * may not see. The caller has already opened the Snapshot for a person. */
export async function keptRests(ws: string, snapshotId: number): Promise<KeptData["rests"]> {
  const { data, error } = await db().from("dashboard_snapshots").select("id, frozen").eq("id", snapshotId).eq("workspace_id", ws).maybeSingle();
  if (error) throw new Error("The Snapshot could not be read.");
  const row = data as unknown as Pick<Row, "id" | "frozen"> | null;
  const frozen = row?.frozen ? await openedFrozen(ws, row.id, row.frozen) : null;
  return (frozen?.data as KeptData | undefined)?.rests;
}

/** What of a Snapshot one reader gets (spec 0013, decided on #193): visibility carries all the way through, so only
 * the Metrics they may see now, as on the live dashboard. A widget that draws any other Metric stays out whole: its
 * title and settings can name it. `hidden` counts the widgets left out. A Guest is shown no one else of the people it
 * kept (the Workspace's, as its taker saw them). A Metric deleted since is given to who saw it when it was deleted,
 * its name marked, and named in `deleted`. */
export async function forReader(actor: Pick<Actor, "personId" | "workspaceId"> & { role?: Actor["role"] }, widgets: Widget[], data: CanvasData, themeId: number | null, allowed?: readonly number[], offered?: Record<number, OfferedTile>, forExport = false, noteOpts: { dropRemoved?: boolean } = {}): Promise<{ widgets: Widget[]; data: CanvasData; hidden: number; deleted: string[] }> {
  const [{ visible: seen, deleted }, yearStart, numberStyle] = await Promise.all([seenInSnapshots(actor.workspaceId, actor.personId), yearStartOf(actor.workspaceId), numberStyleOf(actor.workspaceId)]);
  // A View Link also keeps to the Metrics agreed when it was made.
  // `offered` is what `offeredKeptFor` gave this reader (never passed for a link): its Metrics count as seen, nothing else does.
  const visible = new Set([...(allowed ? [...seen].filter((m) => allowed.includes(m)) : seen), ...Object.keys(offered ?? {}).map(Number)]);
  // What a Locked Kit holds is taken out of a kept copy too; only a data export reads it.
  if (!forExport) for (const id of (await lockedKitThings(actor.workspaceId)).metric) visible.delete(id);
  const shown = withoutCutSectionWords(widgets, widgets.flatMap((w) => widgetForReader(w, (m) => visible.has(m)) ?? [])).map((w) => withoutKeptResult(w)); // a saved result is never frozen into or read from a Snapshot
  const ids = new Set(data.metrics.map((m) => m.id).filter((m) => visible.has(m)));
  // Quarters are drawn from the workspace's year start now: a Snapshot taken under another keeps its values, and
  // Comparisons are computed, so they follow (spec 0017). Its numbers are written in the Number Style of now, and a
  // Metric kept before units had a side shows the unit its format used to add (spec 0022). Attainment is not only
  // written but computed differently by each method, so it keeps the Workspace's method and each Metric's own as they
  // were when it was taken; one taken before there was a choice keeps Ratio (#130).
  // The people frozen in it are those the person who took it saw: a Guest reads only themselves (peopleFor).
  const people = await peopleFor({ workspaceId: actor.workspaceId, personId: actor.personId, role: actor.role ?? "member" }, data.people);
  const metrics = data.metrics.map((m) => normalizeMetric(keptUnit(deleted.has(m.id) ? { ...m, name: `${m.name}${DELETED_MARK}` } : m)));
  const kept = { ...data, people, metrics, yearStart, numberStyle, attainmentMethod: keptMethod(data.attainmentMethod) };
  // A Total's period the copy kept is given only if it is open now, or the reader sees every Metric counted in it then.
  const totals = await allowedNow(actor.workspaceId, (data as KeptData).rests, (m) => visible.has(m));
  const gone = data.metrics.filter((m) => deleted.has(m.id) && ids.has(m.id)).map((m) => m.name);
  const shownKept = shownData(kept, ids, themeId, totals);
  // A Goal tile's note extract was kept as it was when the copy was made: a Guest reads no other person's name in it (as in a Value Note
  // read live), and nobody is sent the id of the note, which only an erase for good needs (`scrubGoalWords`).
  const hide = actor.role === "guest" && shownKept.goals ? nameHider((await peopleToHide(actor.workspaceId)).filter((p) => p.id !== actor.personId)) : null;
  // The words go only to a reader who may see that period's note now (a Guest not one of a value held for approval, nobody one of a value they may not see).
  const seenPeriods = new Map(await Promise.all(Object.entries(shownKept.goals ?? {}).filter(([, g]) => g.note && g.period).map(async ([id, g]) => [id, await periodsSeenBy(actor, Number(id), [g.period as string])] as const)));
  const keptGoals = shownKept.goals && noteOpts.dropRemoved ? await goalsStillNoted(actor, shownKept.goals) : shownKept.goals;
  const goals = keptGoals ? Object.fromEntries(Object.entries(keptGoals).map(([id, e]) => { const g = withoutNoteId(e); return [id, g.note && !seenPeriods.get(id)?.has(g.period as string) ? { ...g, note: null } : hide && g.note ? { ...g, note: hide(g.note) } : g]; })) : undefined;
  // Kept notes are judged like the Goal tile's extract: only for what this reader may see now.
  const notes = await notesForReader(actor, shownKept.notes, shownKept, noteOpts);
  delete shownKept.notes;
  return { widgets: shown, data: { ...shownKept, ...(notes ? { notes } : {}), ...(goals ? { goals } : {}), plan: await analysesPlanOf(actor.workspaceId), /* the plan of now, never the one frozen with the Snapshot */ ...(offered ? { offered } : {}) }, hidden: widgets.length - shown.length, deleted: gone };
}

/** What a View Link to a Snapshot shows (#178), read from the Snapshot each time it is opened: what it kept and the
 * words written about it, nothing else. Null when it is a draft, deleted or of another dashboard. No Actor: the
 * link's owner chose to show it, as with any View Link (view-links.ts checks the link first). The offered numbers the copy kept are
 * given only to `withOffered` (the link builders, which judge them again: spec 0088 D5, D6); everyone else gets none. */
export async function snapshotForLink(snapshotId: number, dashboardId: number, keptWords?: SnapshotWords | null, withOffered = false): Promise<{ name: string; themeId: number | null; intro: string; widgets: Widget[]; data: CanvasData; label: string; takenAt: string; interim: boolean; offered?: Record<number, OfferedTile>; words: SnapshotWords } | null> {
  const { data } = await db().from("dashboard_snapshots").select(`${SUMMARY}, workspace_id, frozen, words`).eq("id", snapshotId).eq("dashboard_id", dashboardId).is("deleted_at", null).not("shown_at", "is", null).maybeSingle();
  const row = data as unknown as Row | null;
  if (!row?.frozen) return null;
  const frozen = await openedFrozen(String(row.workspace_id), row.id, row.frozen);
  if (!frozen) return null;
  row.frozen = frozen;
  // A link shows the words as they were when its owner made it, if it kept them; changed since, they stay in Ziffr.
  const words = keptWords ?? await readWords(String(row.workspace_id), row);
  const widgets = withWords(row.frozen.widgets, words);
  const drawn = await inKeptFonts(String(row.workspace_id), keptDay(row.frozen.data, row), frozen.fontSet);
  return { name: row.frozen.name, themeId: row.frozen.themeId, intro: String(words.intro ?? ""), widgets, data: drawn, label: row.label, takenAt: row.taken_at, interim: Boolean(row.interim), words, ...(withOffered && row.frozen.offered ? { offered: row.frozen.offered } : {}) };
}

/** A shown Snapshot as one reader gets it on a deck's slide (spec 0061): what opening it shows them. */
export type ShownSnapshot = SnapshotSummary & {
  name: string; intro: string;
  /** The widgets the reader may see, with the words written about them, in reading order. */
  widgets: Widget[];
  /** How many widgets the Snapshot keeps, the ones this reader does not get included. */
  kept: number;
  /** The Sections (ids of their bars) with a card this reader does not get: words written about the whole Section are not for them. For the core only. */
  cutSections: number[];
  data: CanvasData;
  /** What was missing when it was taken, the lines this reader may see. */
  missing: MissingShown | null;
};

/** A shown Snapshot for a deck that draws it (spec 0061), by exactly the rules of opening it: whoever may open the
 * dashboard, and of it the Metrics they may see now. "deleted" is told only to who may open the dashboard, and only
 * of one that was shown. Null for everything else, so that a draft, a Snapshot of a dashboard that is not shared, one
 * of another Workspace and an id nobody has answer alike. The id may come from a deck's document: untrusted. */
export async function shownForReader(actor: Actor, snapshotId: number, opts: { asPerson?: boolean; noGoals?: boolean } = {}): Promise<ShownSnapshot | "deleted" | null> {
  if (!Number.isSafeInteger(snapshotId) || snapshotId <= 0) return null;
  const { data: found } = await db().from("dashboard_snapshots").select(`${SUMMARY}, frozen, words, deleted_at`).eq("id", snapshotId).eq("workspace_id", actor.workspaceId).maybeSingle();
  const row = found as unknown as (Row & { deleted_at: string | null }) | null;
  if (!row?.shown_at || !(await roleOn(actor, row.dashboard_id))) return null;
  if (row.deleted_at) return "deleted";
  const frozen = row.frozen ? await openedFrozen(actor.workspaceId, row.id, row.frozen) : null;
  if (!frozen) return null;
  const words = await readWords(actor.workspaceId, row);
  const seen = await forReader(actor, withWords(inReadingOrder(frozen.widgets), words), keptDay(frozen.data, row), frozen.themeId, actor.viaKey ? [...await visibleToPrograms(actor.workspaceId, actor.personId, await getMetrics(actor.workspaceId))] : undefined, opts.asPerson === true ? await offeredKeptFor(actor, frozen.offered, row.taken_at) : undefined);
  // On a slide a Snapshot's quarters keep their months: the Fiscal Year it kept, where it kept one (spec 0061).
  const data = { ...(opts.noGoals ? withoutGoals(seen.data) : seen.data), yearStart: frozen.data.yearStart ?? seen.data.yearStart };
  const missed = keptMissing(frozen.missing);
  const ids = seen.data.metrics.map((m) => m.id);
  const lines = missed ? await readMissing(actor, missed, { metrics: seen.data.metrics, now: ids.length ? await recordedNow(actor, ids) : null, valuesOnly: opts.asPerson !== true }) : [];
  const cutSections = [...cutSectionIds(frozen.widgets, seen.widgets)].map(Number);
  return { ...summary(row), name: frozen.name, intro: String(words.intro ?? ""), widgets: seen.widgets, kept: frozen.widgets.length, cutSections, data, missing: missed && lines.length ? { at: missed.at, lines } : null };
}

/** Widgets top to bottom, then left to right: the order a Snapshot is read in. */
const inReadingOrder = (widgets: Widget[]) => [...widgets].sort((a, b) => a.y - b.y || a.x - b.x || a.id - b.id);

/** What is recorded now for some Metrics, as the reader sees it: the other side of `correctedSince`. Only the series
 * of Metrics the reader sees come back: getCanvasData leaves the others out. */
export async function recordedNow(actor: Actor, metricIds: number[]): Promise<CanvasData> {
  return getCanvasData(actor.workspaceId, actor.personId, { seriesOf: metricIds });
}

/** The values a Snapshot kept that were corrected or removed since, of the data the reader gets from it, against what
 * they see recorded today (`now`). */
export function correctedSince(kept: CanvasData, now: CanvasData): Correction[] {
  const out: Correction[] = [];
  for (const m of kept.metrics) {
    const current = now.series[m.slug];
    if (!current || !now.metrics.some((x) => x.id === m.id)) continue;
    const byPeriod = new Map(current.map((p) => [p.period, p.value]));
    for (const p of kept.series[m.slug] ?? []) {
      const value = byPeriod.has(p.period) ? byPeriod.get(p.period)! : null;
      if (value !== p.value) out.push({ metricId: m.id, slug: m.slug, period: p.period, was: p.value, now: value });
    }
  }
  return out;
}

/** Only the words a Snapshot keeps editable, each a string within size, for widgets it has. */
function cleanWords(actor: Actor, input: unknown, widgetIds: Set<string>, current: SnapshotWords): SnapshotWords {
  const src = (input && typeof input === "object" ? input : {}) as { intro?: unknown; widgets?: unknown };
  const out: SnapshotWords = { intro: current.intro ?? "", widgets: { ...(current.widgets ?? {}) } };
  // A visitor's words go through the demo's text rules (the cleaned text is what is kept); words left as they were are not asked
  // again, since the editor sends them all back (spec 0051, ticket 10).
  const asked = (text: string, before: string | undefined, kind: DemoTextKind) => (inDemoVisit(actor) && text !== (before ?? "") ? String(visitorOptionalText(actor, text, kind)) : text);
  if (src.intro !== undefined) out.intro = asked(String(src.intro ?? ""), current.intro, "description").slice(0, MAX_INTRO);
  if (src.widgets !== undefined) {
    if (!src.widgets || typeof src.widgets !== "object" || Array.isArray(src.widgets)) throw new Error("These words cannot be saved.");
    for (const [id, w] of Object.entries(src.widgets as Record<string, unknown>)) {
      // Only widgets the Snapshot has, and only their words: its numbers, charts and layout stay as they were.
      if (!widgetIds.has(id) || !w || typeof w !== "object" || Array.isArray(w)) throw new Error("These words cannot be saved.");
      const next: WidgetWords = {};
      for (const [k, v] of Object.entries(w as Record<string, unknown>)) {
        if (!(WORD_KEYS as readonly string[]).includes(k)) throw new Error("Only the words of a Snapshot can be changed.");
        // A note's text is longer than a Finding's words and keeps its lines, within the note's own limits.
        // A Section's own words are one short line, as its heading is.
        const note = k === "note" ? cleanNoteText(v ?? "") : k === "sectionWords" ? cleanNoteHeading(v ?? "") : null;
        if (note && !note.ok) throw new Refused(note.problem);
        const text = asked(note ? note.text : String(v ?? ""), current.widgets?.[id]?.[k as WordKey], demoKindOfWord(k)).slice(0, note ? NOTE_TEXT_MAX : MAX_WORD);
        if (text) next[k as WordKey] = text;
      }
      out.widgets![id] = next;
    }
  }
  return out;
}

/** A writer who lacks a card of a Section is not given its words, so what they write leaves those as they are now. */
function keepCutSectionWords(next: SnapshotWords, current: SnapshotWords, all: Widget[], seen: Widget[]): void {
  for (const id of cutSectionIds(all, seen)) {
    const kept = current.widgets?.[id]?.sectionWords;
    const words: WidgetWords = { ...next.widgets?.[id] };
    delete words.sectionWords;
    if (kept !== undefined) words.sectionWords = kept;
    if (next.widgets?.[id] || kept !== undefined) (next.widgets ??= {})[id] = words;
  }
}

/** Changes what is written about a Snapshot (its introduction, its widgets' words): the dashboard's owner and
 * Editors. Every change is a Version; once it is shown, the Snapshot then says its words changed since. */
export async function editSnapshotWords(actor: Actor, snapshotId: number, words: unknown): Promise<void> {
  const { row, writer } = await readable(actor, snapshotId, "id, dashboard_id, shown_at, frozen, words");
  if (!writer) throw new Forbidden();
  // A Snapshot the seed made keeps its words (a landing page example): refused here, before any write.
  await refuseSeeded(actor, "dashboard_snapshots", snapshotId);
  const frozen = row.frozen as Frozen;
  // Only the widgets this writer gets in the Snapshot (#193): a widget drawing a Metric they do not see keeps its words.
  const seen = await forReader(actor, frozen.widgets, frozen.data, frozen.themeId);
  const current = await readWords(actor.workspaceId, row);
  const next = cleanWords(actor, words, new Set(seen.widgets.map((w) => String(w.id))), current);
  keepCutSectionWords(next, current, frozen.widgets, seen.widgets);
  if (JSON.stringify(next) === JSON.stringify(current)) return;
  await ensureBaseline("snapshot", snapshotId, actor.personId);
  const { error } = await db().from("dashboard_snapshots").update({ words: await sealedWords(actor.workspaceId, snapshotId, next) }).eq("id", snapshotId).eq("workspace_id", actor.workspaceId);
  if (error) throw new Error("The words could not be saved.");
  // Said after the write, from the row as it is now: a Snapshot shown while this edit was under way (by a Workflow, say) is one whose words changed since.
  await db().from("dashboard_snapshots").update({ words_changed_at: new Date().toISOString() }).eq("id", snapshotId).eq("workspace_id", actor.workspaceId).not("shown_at", "is", null);
  await recordVersion("snapshot", snapshotId, actor.personId);
}

/** The words a restored Version brings back for this actor: the old introduction and the old words of the widgets
 * they get in the Snapshot; a widget drawing a Metric they do not see keeps its words as they are now (#193). */
export async function restorableWords(actor: Actor, snapshotId: number, old: unknown): Promise<SnapshotWords> {
  const { data } = await db().from("dashboard_snapshots").select("id, frozen, words").eq("id", snapshotId).eq("workspace_id", actor.workspaceId).is("deleted_at", null).maybeSingle();
  const row = data as { id: number; frozen: Frozen | null; words: SnapshotWords | null } | null;
  const kept = row?.frozen ? await openedFrozen(actor.workspaceId, snapshotId, row.frozen) : null;
  if (!row || !kept) throw new Forbidden();
  row.frozen = kept;
  const given = (await forReader(actor, kept.widgets, kept.data, kept.themeId)).widgets;
  const seen = new Set(given.map((w) => String(w.id)));
  const before = (old && typeof old === "object" && !Array.isArray(old) ? old : {}) as SnapshotWords;
  const now = await readWords(actor.workspaceId, row);
  const widgets: Record<string, WidgetWords> = {};
  for (const w of kept.widgets) {
    const id = String(w.id);
    const pick = seen.has(id) ? before.widgets?.[id] : now.widgets?.[id];
    if (pick && typeof pick === "object") widgets[id] = pick;
  }
  const next = { intro: typeof before.intro === "string" ? before.intro : String(now.intro ?? ""), widgets };
  keepCutSectionWords(next, now, kept.widgets, given);
  return next;
}

/** Ends a Snapshot's draft: everyone who may open the dashboard sees it from now on. Its owner and Editors; `workflowId` when a Workflow's Send Snapshot step does it. */
export async function showSnapshot(actor: Actor, snapshotId: number, opts: { workflowId?: number } = {}): Promise<void> {
  const { row, writer } = await readable(actor, snapshotId, "id, dashboard_id, label, shown_at");
  if (!writer) throw new Forbidden();
  if (row.shown_at) return;
  await refuseSeeded(actor, "dashboard_snapshots", snapshotId);
  // A Workflow shows only a draft nobody has written in (a Version exists once someone does), decided in the same statement
  // that shows it, so a word written meanwhile cannot slip in between; one written in is left for its writer.
  if (opts.workflowId) {
    const { data: shown, error } = await db().rpc("show_untouched_snapshot", { p_workspace: actor.workspaceId, p_id: snapshotId, p_by: actor.personId });
    if (error) throw new Error("The Snapshot could not be shown.");
    if (!shown) throw new Refused("This Snapshot has been written in: show it by hand.");
  } else {
    const { error } = await db().from("dashboard_snapshots").update({ shown_at: new Date().toISOString(), shown_by: actor.personId }).eq("id", snapshotId).eq("workspace_id", actor.workspaceId).is("shown_at", null);
    if (error) throw new Error("The Snapshot could not be shown.");
  }
  const { data: d } = await db().from("dashboards").select("name").eq("id", row.dashboard_id).eq("workspace_id", actor.workspaceId).maybeSingle();
  await audit(actor, { kind: "snapshot.shown", object: { type: "dashboard", id: row.dashboard_id, name: d?.name ?? null }, details: { snapshot_id: snapshotId, period: row.label, ...(opts.workflowId ? { via: "workflow", workflow_id: opts.workflowId } : {}) } });
}

/** Deletes a Snapshot: its numbers and words go; only that it existed stays, so it is not taken again by itself.
 * Only the dashboard's owner, as with deleting the dashboard. */
export async function deleteSnapshot(actor: Actor, snapshotId: number): Promise<void> {
  const { row, role } = await readable(actor, snapshotId, "id, dashboard_id, label, shown_at");
  if (role !== "owner") throw new Forbidden();
  // The seed's Snapshots are never deleted in the demo: refused here, before any write.
  await refuseSeeded(actor, "dashboard_snapshots", snapshotId);
  const { error } = await db().from("dashboard_snapshots").update({ deleted_at: new Date().toISOString(), deleted_by: actor.personId, frozen: null, words: {} }).eq("id", snapshotId).eq("workspace_id", actor.workspaceId).is("deleted_at", null);
  if (error) throw new Error("The Snapshot could not be deleted.");
  // Its Versions held its words: they go with it.
  await db().from("versions").delete().eq("object_type", "snapshot").eq("object_id", snapshotId);
  const { data: d } = await db().from("dashboards").select("name").eq("id", row.dashboard_id).eq("workspace_id", actor.workspaceId).maybeSingle();
  await audit(actor, { kind: "snapshot.deleted", object: { type: "dashboard", id: row.dashboard_id, name: d?.name ?? null }, details: { snapshot_id: snapshotId, period: row.label } });
}
