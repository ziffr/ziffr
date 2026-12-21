// Goals overview, the read for a person (GLOSSARY: Goals overview, Rating; spec 0124 section 2), and the one place that says "which Ratings may this person see" for
// every widget of many Ratings. It starts from the Metrics the actor sees (visibleMetricIds) and from nothing else, so a Rating they may not see is not in the
// rows, the counts or the cap: no name, no tone, no "and 1 more". Only the facts the widget draws go back. The roll-up itself is pure (goals-rollup.ts).
import { Forbidden, type Actor } from "./actor";
import { PERIODS } from "./periods";
import { GOALS_THEN_NOW_KIND, MANY_RATINGS_MAX, holdsManyRatings } from "./rating-widget-kinds";
import { isThenNowKey } from "./goals-then-now-rollup";
import { rollUpGoals, type GoalsOverviewFacts } from "./goals-rollup";
import type { Metric, WidgetSettings } from "./types";

/** The Ratings of a Workspace's Metrics that this actor may see, in use, by name. "All" leaves out Metrics hidden from lists; a chosen one does not. */
export function seenRatings(metrics: Metric[], visible: Set<number>, only: ReadonlySet<number> | null): Metric[] {
  return metrics
    .filter((m) => m.kind === "rating" && !m.archived_at && visible.has(m.id) && (only ? only.has(m.id) : !m.hidden_from_lists))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.id - b.id);
}

/** What the Goals widgets of ONE batched request share (see goals-batch.ts): each read is made once and every widget of the batch takes its answer from it. It is made
 * for one Actor and lives for one request, never longer, so nothing in it can outlive a change of who may see what. Without one, every call reads for itself. */
export type GoalsRead = Map<string, Promise<unknown>>;

/** A new, empty set of shared reads, for one Actor and one request. */
export const newGoalsRead = (): GoalsRead => new Map();

/** `make()` once per `key` within `read`; without `read` it just runs. A failed read is shared too, so the widgets of one request fail alike. */
export function once<T>(read: GoalsRead | undefined, key: string, make: () => Promise<T>): Promise<T> {
  if (!read) return make();
  let had = read.get(key) as Promise<T> | undefined;
  if (!had) { had = make(); read.set(key, had); }
  return had;
}

/** The Workspace's Metrics and which of them the actor may see: the first read of every Goals widget, made once per batch. */
export function metricsAndVisible(actor: Actor, read?: GoalsRead): Promise<{ metrics: Metric[]; visible: Set<number> }> {
  return once(read, "metrics+visible", async () => {
    const { getMetrics } = await import("./workspace-data"); // lazy: access.ts imports the loaders, which import much; keep this file light for a browser's import of rollUpGoals
    const { visibleMetricIds } = await import("./access");
    const metrics = await getMetrics(actor.workspaceId);
    return { metrics, visible: await visibleMetricIds(actor.workspaceId, actor.personId, metrics) };
  });
}

/** The last `points` answers of each of the Metrics `ids` (all of them already checked to be seen), as getRecentObservations reads them; one read per distinct ask within a batch. */
export function recentOf(actor: Actor, points: number, ids: readonly number[], read?: GoalsRead) {
  return once(read, `recent:${points}:${ids.join(",")}`, async () => {
    const { getRecentObservations } = await import("./workspace-data");
    return ids.length ? getRecentObservations(actor.workspaceId, points, [...ids]) : [];
  });
}

/** The Ratings this actor sees for a widget of many Ratings, with their series as the rest of Ziffr reads them (Not applicable left out): the first step of every
 * Goals widget that reads many Ratings. `ratingSource: "all"` reads every Rating they may see when it is called; otherwise `metricIds` are the ones chosen, and any
 * the actor may not see is dropped as if it did not exist. Ids come from a browser: whole numbers, at most MANY_RATINGS_MAX. `read` is the batch's shared reads. */
export async function seenRatingsWithSeries(actor: Actor, pick: { metricIds?: unknown; ratingSource?: WidgetSettings["ratingSource"] | unknown }, read?: GoalsRead): Promise<{ seen: Metric[]; series: Record<string, { period: string; value: number }[]> }> {
  const all = pick.ratingSource === "all";
  const chosen = Array.isArray(pick.metricIds) ? pick.metricIds : [];
  if (chosen.length > MANY_RATINGS_MAX || !chosen.every((id) => Number.isSafeInteger(id) && id > 0)) throw new Forbidden(`Ask for at most ${MANY_RATINGS_MAX} Ratings by id.`);
  const { metrics, visible } = await metricsAndVisible(actor, read);
  const seen = seenRatings(metrics, visible, all ? null : new Set<number>(chosen));
  // The counts cover every Rating the viewer sees (the sight filter came first); only the listed rows are capped, and the rest are told as a number.
  // A Rating is no Total and no formula, so its series come from getSeriesOf alone: the breakdowns, Targets series and Condensed Values seriesFor also reads are not drawn by any Goals widget.
  const series = await once(read, `series:${seen.map((m) => m.id).join(",")}`, async () => {
    if (!seen.length) return {} as Record<string, { period: string; value: number }[]>;
    const { getSeriesOf } = await import("./workspace-data");
    const got = await getSeriesOf(actor.workspaceId, metrics, seen.map((m) => m.id), {}, { sees: (id) => visible.has(id), aims: {} });
    return Object.fromEntries(seen.map((m) => [m.slug, got[m.slug] ?? []]));
  });
  return { seen, series };
}

/** The Ratings this actor sees for a widget of many Ratings, with their series (Not applicable put back as the latest answer): the ONE read every such widget starts
 * from. `ratingSource: "all"` reads every Rating they may see when it is called (never a list kept earlier); otherwise `metricIds` are the Ratings chosen, and any
 * the actor may not see is dropped as if it did not exist. Ids come from a browser: whole numbers, at most MANY_RATINGS_MAX. */
export async function seenRatingsWithAnswers(actor: Actor, pick: { metricIds?: unknown; ratingSource?: WidgetSettings["ratingSource"] | unknown }, read?: GoalsRead): Promise<{ seen: Metric[]; series: Record<string, { period: string; value: number }[]> }> {
  const { seen, series } = await seenRatingsWithSeries(actor, pick, read);
  // The series leave Not applicable out (rating-reader.ts), but the latest answer must still be seen as one: a Rating answered "Not applicable" is answered, not
  // "no check-in yet". Only Ratings of `seen` (the sight filter came first) are read; a period waiting for approval or rejected has no answer here either.
  const { isNotApplicable } = await import("./rating-reader");
  const bySlug = new Map(seen.map((m) => [m.id, m.slug]));
  const latest = new Map<number, { period: string; value: number }>();
  for (const o of await recentOf(actor, 1, seen.map((m) => m.id), read)) {
    const had = latest.get(o.metric_id);
    if (!had || o.period_start > had.period) latest.set(o.metric_id, { period: o.period_start, value: o.value });
  }
  const withAnswers = { ...series };
  for (const [id, a] of latest) {
    const slug = bySlug.get(id);
    if (slug && isNotApplicable(a.value) && a.period >= (series[slug]?.at(-1)?.period ?? "")) withAnswers[slug] = [...(series[slug] ?? []), { period: a.period, value: a.value }];
  }
  return { seen, series: withAnswers };
}

/** The Goals overview for this actor (see seenRatingsWithAnswers for who may be in it). */
export async function goalsOverview(actor: Actor, pick: { metricIds?: unknown; ratingSource?: WidgetSettings["ratingSource"] | unknown }, read?: GoalsRead): Promise<GoalsOverviewFacts> {
  const { seen, series } = await seenRatingsWithAnswers(actor, pick, read);
  return rollUpGoals(seen, series, 0, MANY_RATINGS_MAX);
}

/** Cleans, in place, the `ratingSource` of settings a browser sent for a widget of this view: only a widget of many Ratings keeps one, and only "all". Returns
 * whether "all" is set, in which case the stored Metric list must be empty (each viewer's Ratings are read when it is drawn, never frozen). */
export function cleanRatingSource(template: string, settings: WidgetSettings): boolean {
  // The Scale a Then and now draws is kept only on that widget, and only as an opaque key (16 hex characters); keepThenNowScale then checks it against the Ratings.
  if (template !== GOALS_THEN_NOW_KIND || !isThenNowKey(settings.thenNowScale)) delete settings.thenNowScale;
  // The heatmap's cadence is one of the known words, kept only on a heatmap; any other text is dropped, never stored.
  if (template !== "goals-heatmap" || !(PERIODS as readonly unknown[]).includes(settings.heatmapPeriod)) delete settings.heatmapPeriod;
  if (holdsManyRatings(template) && settings.ratingSource === "all") return true;
  delete settings.ratingSource;
  return false;
}
