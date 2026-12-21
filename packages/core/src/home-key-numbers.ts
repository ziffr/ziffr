// Home's "Key numbers" (spec 0080, ticket #1673; GLOSSARY: Home, Metric Owner, Target Range, Share, Group): a few Metrics
// with their latest value, status against the target, change and the picture that fits (usual range, Goals heatmap cells). They are the Metrics the person pinned
// (GLOSSARY: Pinned Metric); without a pin, the ones they are Metric Owner of, or, for someone who owns none, the most
// recently updated ones they may see. Security: every Metric comes
// out of `allSeriesFor` (Totals worked out for this reader) and is kept only when `visibleMetricIds` lets this person see
// it (Share, Group, Token, Stand-in, Guest rules as the Metrics list), so a Metric they may not see never shows by name,
// value, status or count; no count of Metrics is returned at all. Only what Home draws leaves here: no Metric id, owner id,
// description or setting beyond the unit and target fields the chip needs. The Goals by week card names other weekly Goals too,
// taken from the same sight-checked list. Nothing comes from the browser.
import { allSeriesFor, visibleMetricIds } from "./access";
import { Forbidden, type Actor } from "./actor";
import { db } from "./db";
import { yearStartOf } from "./fiscal-year";
import { formatValue } from "./format";
import { goalTileFacts, type GoalTone } from "./goal-tile";
import { heatmapFacts, type HeatRow } from "./goals-heatmap-rollup";
import { isArchived } from "./metric-row";
import type { NumberStyle } from "./number-style";
import { usualRange } from "./methods/quantiles";
import { periodLabel, periodStart, shiftPeriod, type YearStart } from "./periods";
import { storedMetricPins } from "./pinned-metrics";
import { isNotApplicable } from "./rating-reader";
import { judgeRatingTarget, ratingTargetStep, ratingTargetWords, type RatingTargetVerdict } from "./rating-target";
import { scaleView, stepWords, type ScaleView } from "./scale-view";
import { minimumPeriods } from "./suitability";
import { targetInEffect } from "./target-in-effect";
import { noValuesWords } from "./total-rules";
import type { Metric, Point } from "./types";
import { workspaceToday } from "./workspace-clock";
import { getRecentObservations, getSeriesValues } from "./workspace-data";
import { numberStyleOf } from "./workspace-settings";

/** The most Metrics Home shows. */
const KEY_NUMBERS_MOST = 6;
/** How many recent values a trend line draws. */
const TREND_POINTS = 12;
/** How many of the newest recorded values are looked at to tell which Metrics were updated last. */
const RECENT_WINDOW = 1000;

/** How many check-ins back a Rating's card shows. */
const RECENT_STEPS = 6;
/** The Goals by week card: how many Goals and how many of the newest weeks it shows. */
const WEEK_GOALS = 3;
const WEEK_COLUMNS = 6;

/** The picture a card draws: a trend line over its usual range, bars (a Metric whose values add up), a gauge (a percentage with a
 * Target), a Rating's Scale, or Goals by week (the first pinned Rating that is checked in weekly). */
export type KeyCardKind = "line" | "bars" | "gauge" | "rating" | "weeks";

/** The Goals by week card: the newest weeks, one row for each Goal, the pinned one first. */
export type KeyWeeks = { columns: { start: string; label: string }[]; rows: HeatRow[] };

/** What a Rating's card draws beyond the figure: its Scale, the latest Step, the Target and the recent Steps. No note, no name of who checked in. */
export type KeyRating = {
  view: ScaleView;
  /** The latest Step's number, null with no check-in or Not applicable. */
  current: number | null;
  tone: GoalTone;
  target: { step: number; words: string } | null;
  verdict: RatingTargetVerdict | null;
  /** The last Steps, oldest first. */
  recent: { period: string; label: string; tone: GoalTone }[];
};

/** One row: only what the row draws. */
export type KeyNumber = {
  name: string;
  /** The Metric's address, which the row links to. */
  slug: string;
  card: KeyCardKind;
  /** Set for a Rating only. */
  rating: KeyRating | null;
  decimals: Metric["decimals"];
  unit: Metric["unit"];
  unit_position: Metric["unit_position"];
  polarity: Metric["polarity"];
  /** The Target Range in effect for the latest value's period (the status chip reads these). */
  target_min: number | null;
  target_max: number | null;
  targetWords: string;
  /** The latest value, null before the first one. */
  value: number | null;
  /** The latest value written as the Workspace writes numbers, or a dash. */
  valueWords: string;
  /** The period of the latest value in a few words, or why there is none. */
  periodWords: string;
  /** The period before the latest, which the change is measured against; null when there is none. */
  previousWords: string | null;
  /** Relative change against the period before, null when there is none to compare. */
  change: number | null;
  /** The last values, oldest first. */
  trend: Point[];
  /** A trend line's usual range (the middle 80 % of the values read), null with too few values to say. */
  usual: { low: number; high: number; words: string } | null;
  /** A gauge's year on year: the same period a year before and the relative change on it, null without that value. */
  yearAgo: { words: string; change: number } | null;
  /** Set for the Goals by week card only. */
  weeks: KeyWeeks | null;
};

/** Home's Key numbers: "pinned" are the person's pins, "mine" are Metrics the person owns, "recent" the most recently updated ones they may see. */
export type KeyNumbers = { heading: "pinned" | "mine" | "recent"; rows: KeyNumber[]; numberStyle: NumberStyle };

/** The picture that fits a Metric. */
function cardOf(m: Metric, target: { min: number | null; max: number | null }, value: number | null): KeyCardKind {
  if (m.kind === "rating") return "rating";
  if (m.aggregation === "sum") return "bars";
  return (m.unit ?? "").trim() === "%" && value !== null && (target.min !== null || target.max !== null) ? "gauge" : "line";
}

/** A trend line's usual range from the values read, by the usual range Method; nothing where it has too few to say. */
function usualOf(m: Metric, points: Point[], style: NumberStyle): KeyNumber["usual"] {
  const found = usualRange(points, m.period, { least: minimumPeriods("usualRange") });
  if (!found || found.low === found.high) return null;
  return { low: found.low, high: found.high, words: `Usual range ${formatValue(m, found.low, style)} to ${formatValue(m, found.high, style)}` };
}

/** The same period a year before the latest, and the change on it. */
function yearAgoOf(m: Metric, points: Point[], yearStart: YearStart): KeyNumber["yearAgo"] {
  const last = points.at(-1);
  if (!last) return null;
  const at = periodStart(shiftPeriod(last.period, "year", -1), m.period, yearStart);
  const then = points.find((p) => p.period === at);
  return then?.value ? { words: periodLabel(at, m.period, yearStart, true), change: (last.value - then.value) / Math.abs(then.value) } : null;
}

/** The Goals by week card for the pinned weekly Rating: it first, then other weekly Goals by name. `goals` are already sight-checked. */
async function weeksOf(ws: string, pinned: Metric, goals: Metric[], series: Record<string, Point[]>, yearStart: YearStart, today: string): Promise<KeyWeeks> {
  const others = goals.filter((m) => m.id !== pinned.id && m.period === "week" && !m.hidden_from_lists).sort((a, b) => a.name.localeCompare(b.name));
  const shown = [pinned, ...others.slice(0, WEEK_GOALS - 1)];
  // The series leave Not applicable out, so those weeks are read apart.
  const na: Record<string, string[]> = {};
  const slugs = new Map(shown.map((m) => [m.id, m.slug]));
  for (const o of await getRecentObservations(ws, WEEK_COLUMNS, shown.map((m) => m.id))) {
    const slug = slugs.get(o.metric_id);
    if (slug && isNotApplicable(o.value)) (na[slug] ??= []).push(o.period_start);
  }
  const facts = heatmapFacts(shown, series, na, { chosen: "week", yearStart, today });
  return {
    columns: facts.columns.slice(-WEEK_COLUMNS),
    rows: shown.flatMap((m) => facts.rows.filter((r) => r.id === m.id)).map((r) => ({ ...r, cells: r.cells.slice(-WEEK_COLUMNS) })),
  };
}

/** A Rating's card, from its points (Not applicable is left out of them) and whether the latest answer was Not applicable. */
function ratingOf(m: Metric, points: Point[], na: boolean): KeyRating {
  const facts = goalTileFacts(m, points, RECENT_STEPS);
  const view = scaleView(m.scale, m.polarity);
  const current = na ? null : (view.steps.find((s) => s.value === points.at(-1)?.value)?.value ?? null);
  const step = ratingTargetStep(m);
  const words = ratingTargetWords(m);
  return {
    view, current, tone: na ? "neutral" : facts.tone,
    target: step !== null && words !== null && view.steps.some((s) => s.value === step) ? { step, words } : null,
    verdict: na ? null : judgeRatingTarget(m, points.at(-1)?.value),
    recent: facts.trend,
  };
}

/** The Ratings among these whose latest answer is Not applicable: the series leave that answer out (rating-reader.ts). The
 * Metrics are already sight-checked. */
async function notApplicableNow(ws: string, ratings: Metric[], series: Record<string, Point[]>): Promise<Set<number>> {
  if (!ratings.length) return new Set();
  const latest = new Map<number, { period: string; value: number }>();
  for (const o of await getRecentObservations(ws, 1, ratings.map((m) => m.id))) {
    const had = latest.get(o.metric_id);
    if (!had || o.period_start > had.period) latest.set(o.metric_id, { period: o.period_start, value: o.value });
  }
  return new Set(ratings.filter((m) => {
    const a = latest.get(m.id);
    return a && isNotApplicable(a.value) && a.period >= (series[m.slug]?.at(-1)?.period ?? "");
  }).map((m) => m.id));
}

/** The Metrics ordered by when a value was last recorded, newest first; those not seen in the newest values come last, by name. */
async function byRecency(ws: string, metrics: Metric[]): Promise<Metric[]> {
  if (!metrics.length) return [];
  const { data } = await db().from("observations").select("metric_id, created_at").eq("workspace_id", ws).in("metric_id", metrics.map((m) => m.id)).order("created_at", { ascending: false }).limit(RECENT_WINDOW);
  const last = new Map<number, string>();
  for (const o of data ?? []) if (!last.has(o.metric_id as number)) last.set(o.metric_id as number, String(o.created_at));
  return [...metrics].sort((a, b) => (last.get(b.id) ?? "").localeCompare(last.get(a.id) ?? "") || a.name.localeCompare(b.name));
}

/** The person's Key numbers: their pinned Metrics in pin order; else up to six Metrics in use that they own and may see,
 * newest update first; else the six most recently updated Metrics they may see. A Feed Key is nobody and has none. */
export async function keyNumbers(actor: Actor): Promise<KeyNumbers> {
  if ((actor as { feed?: boolean }).feed || typeof actor.personId !== "string") throw new Forbidden();
  const ws = actor.workspaceId;
  const [{ metrics, series, targets: aimed }, yearStart, numberStyle, today] = await Promise.all([allSeriesFor(actor, { points: 30 }), yearStartOf(ws), numberStyleOf(ws), workspaceToday(ws)]);
  const seen = await visibleMetricIds(ws, actor.personId, metrics);
  const inUse = metrics.filter((m) => seen.has(m.id) && !isArchived(m));
  // Without a pin only numbers are picked; a Rating is a Key number when the person pinned it. A pinned Rating stays after a
  // plan lapse, as a Goal tile does (GLOSSARY: Rating); pinning one asks the plan (pinned-metrics.ts).
  const usable = inUse.filter((m) => m.kind !== "rating");
  // Pins are filtered through the same sight as everything else here, so a Metric no longer shared drops out. A Guest
  // or key without pins reads an empty list.
  const byId = new Map(inUse.map((m) => [m.id, m]));
  const pins = actor.key ? [] : (await storedMetricPins(actor)).flatMap((id) => byId.get(id) ?? []);
  const mine = usable.filter((m) => m.owner_id === actor.personId);
  const chosen = pins.length ? pins.slice(0, KEY_NUMBERS_MOST) : (await byRecency(ws, mine.length ? mine : usable)).slice(0, KEY_NUMBERS_MOST);
  // Read only for the Metrics that are shown.
  const own = chosen.length ? (await getSeriesValues(ws, chosen.map((m) => m.id))).targets : {};
  const na = await notApplicableNow(ws, chosen.filter((m) => m.kind === "rating"), series);
  // One Goals by week card: the first pinned Rating checked in weekly. Further Ratings draw their Scale.
  const weekly = chosen.find((m) => m.kind === "rating" && m.period === "week");
  const weeks = weekly ? await weeksOf(ws, weekly, inUse.filter((m) => m.kind === "rating"), series, yearStart, today) : null;
  const rows = chosen.map((m): KeyNumber => {
    const pts = series[m.slug] ?? [];
    const last = pts.at(-1);
    const prev = pts.at(-2);
    const target = targetInEffect(m, { latest: last?.period, today, yearStart }, (m.total?.targets === "parts" ? aimed : own)[m.id], numberStyle);
    const rating = m.kind === "rating" ? ratingOf(m, pts, na.has(m.id)) : null;
    const step = rating?.view.steps.find((s) => s.value === rating.current);
    const value = rating ? rating.current : last ? last.value : null;
    const card = m === weekly ? "weeks" : cardOf(m, target, value);
    return {
      card, rating,
      usual: card === "line" ? usualOf(m, pts, numberStyle) : null,
      yearAgo: card === "gauge" ? yearAgoOf(m, pts, yearStart) : null,
      weeks: card === "weeks" ? weeks : null,
      name: m.name, slug: m.slug, decimals: m.decimals, unit: m.unit, unit_position: m.unit_position, polarity: m.polarity,
      target_min: target.min, target_max: target.max, targetWords: target.words,
      value,
      valueWords: rating ? (na.has(m.id) ? (rating.view.notApplicable?.label ?? "Not applicable") : step ? stepWords(rating.view, step) : "–") : last ? formatValue(m, last.value, numberStyle) : "–",
      periodWords: last ? periodLabel(last.period, m.period, yearStart, true) : noValuesWords(m),
      previousWords: prev && !rating ? periodLabel(prev.period, m.period, yearStart, true) : null,
      change: !rating && last && prev && prev.value ? (last.value - prev.value) / Math.abs(prev.value) : null,
      trend: rating ? [] : pts.slice(-TREND_POINTS),
    };
  });
  return { heading: pins.length ? "pinned" : mine.length ? "mine" : "recent", rows, numberStyle };
}
