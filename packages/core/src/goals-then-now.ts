// Then and now, the read for a person (GLOSSARY: Then and now, Rating, Scale; spec 0124 section 7). It starts from the Ratings the actor sees (seenRatings, the one
// place that decides it for every widget of many Ratings) and from nothing else: a Rating they may not see is in no line, list, count or "and N more". Only Ratings on
// the one Scale the setting names are read, so two Scales never share an axis. Only the facts the widget draws go back; the roll-up itself is pure (goals-then-now-rollup.ts).
import { Forbidden, type Actor } from "./actor";
import { seenRatings } from "./goals-overview";
import { isThenNowKey, rollUpThenNow, thenNowScaleKey, type ThenNowFacts } from "./goals-then-now-rollup";
import { MANY_RATINGS_MAX } from "./rating-widget-kinds";
import type { WidgetSettings } from "./types";

/** How many periods back an answer is looked for: enough for a quarter of daily check-ins and the answer before it. */
const LOOK_BACK = 400;

/** Then and now for this actor. `scaleKey` names the Scale by its opaque key (one that is no key, or that none of the Ratings the actor sees has, gives nothing); `ratingSource: "all"` reads every Rating they may see
 * on it when called (never a list kept earlier), otherwise `metricIds` are the Ratings chosen and any the actor may not see is dropped as if it did not exist. Ids come
 * from a browser: whole numbers, at most MANY_RATINGS_MAX. "Now" is the latest answer; the start is the latest answer on or before the first day of this quarter
 * (the Workspace's own quarters), or the first one after it when there is none. */
export async function goalsThenNow(actor: Actor, pick: { metricIds?: unknown; ratingSource?: WidgetSettings["ratingSource"] | unknown; scaleKey?: unknown }): Promise<ThenNowFacts> {
  const all = pick.ratingSource === "all";
  const chosen = Array.isArray(pick.metricIds) ? pick.metricIds : [];
  if (chosen.length > MANY_RATINGS_MAX || !chosen.every((id) => Number.isSafeInteger(id) && id > 0)) throw new Forbidden(`Ask for at most ${MANY_RATINGS_MAX} Ratings by id.`);
  const { yearStartOf } = await import("./fiscal-year");
  const { periodStart } = await import("./periods");
  const { workspaceToday } = await import("./workspace-clock"); // the quarter is the Workspace's own, by its day, not the server's
  const quarterStart = periodStart(await workspaceToday(actor.workspaceId), "quarter", await yearStartOf(actor.workspaceId));
  // A key is opaque: it names no Steps. A key that no Rating the person sees has is read like a key no Scale has: nothing, and the same nothing.
  const key = isThenNowKey(pick.scaleKey) ? pick.scaleKey : null;
  if (!key) return rollUpThenNow([], {}, null, quarterStart);
  const { getMetrics, getRecentObservations } = await import("./workspace-data"); // lazy: access.ts imports the loaders, which import much
  const { visibleMetricIds } = await import("./access");
  const ws = actor.workspaceId;
  const metrics = await getMetrics(ws);
  const visible = await visibleMetricIds(ws, actor.personId, metrics);
  // The sight filter comes first, then the Scale: a Rating on another Scale is never read.
  const seen = seenRatings(metrics, visible, all ? null : new Set<number>(chosen)).filter((m) => thenNowScaleKey(m.scale, m.polarity) === key);
  const listed = seen.slice(0, MANY_RATINGS_MAX);
  const slugs = new Map(listed.map((m) => [m.id, m.slug]));
  // Observations hold Not applicable (-1) too: it is an answer, left out of the line and said in words. A period waiting for approval or rejected has none here.
  const answers: Record<string, { period: string; value: number }[]> = {};
  for (const o of listed.length ? await getRecentObservations(ws, LOOK_BACK, listed.map((m) => m.id)) : []) {
    const slug = slugs.get(o.metric_id);
    if (slug) (answers[slug] ??= []).push({ period: o.period_start, value: o.value });
  }
  const facts = rollUpThenNow(listed, answers, key, quarterStart);
  return { ...facts, more: seen.length - listed.length };
}

/** On save: keeps the Scale key of a Then and now only when it is the Scale of a Rating the person chose (and may see), or, for "all", of a Rating they see; otherwise
 * drops it, so a key cannot be made up to probe for Scales. Changes `settings` in place. */
export async function keepThenNowScale(actor: Actor, settings: WidgetSettings, all: boolean, metricIds: readonly number[]): Promise<void> {
  if (!isThenNowKey(settings.thenNowScale)) { delete settings.thenNowScale; return; }
  const { getMetrics } = await import("./workspace-data");
  const { visibleMetricIds } = await import("./access");
  const metrics = await getMetrics(actor.workspaceId);
  const visible = await visibleMetricIds(actor.workspaceId, actor.personId, metrics);
  const found = seenRatings(metrics, visible, all ? null : new Set<number>(metricIds)).some((m) => thenNowScaleKey(m.scale, m.polarity) === settings.thenNowScale);
  if (!found) delete settings.thenNowScale;
}
