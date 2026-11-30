// The Edition (GLOSSARY: Edition, Placement; spec 0074): what a Dashboard Design shows for one period, worked out from the
// Metrics it is given: each one scored, placed and worded as sentence structures (a pattern and its values, written out
// by edition-words.ts). Pure, and it knows nobody: the caller hands it only the Metrics and values its viewer may see
// (dashboard-edition.ts), so nothing here may be fed more than that. Every count and sentence comes from these alone.
import { targetFor } from "./compare";
import { changePct, difference } from "./exact";
import {
  crossed, historyCount, move, place, prominence, record, streak, timesUsual, usualChange,
  type Back, type EditionRules, type ScoredPlacement, type Side,
} from "./edition-rules";
import { targetStatus } from "./format";
import { periodEnd, shiftPeriod } from "./periods";
import type { Metric, Period, Point } from "./types";

/** One Metric as an Edition reads it: its main series by its own Period, as its viewer sees it. */
export type EditionMetric = {
  metric: Pick<Metric, "id" | "name" | "period" | "format" | "decimals" | "polarity" | "target_min" | "target_max" | "archived_at">;
  /** The values of its series, those not approved yet included. */
  points: readonly Point[];
  /** Its Target Series; where a period has none, the Target Range applies. */
  targets?: readonly Point[];
  /** The periods whose value is not approved yet (waiting for Approval, or sent back): never scored. */
  unapproved?: readonly string[];
  /** Who is asked for it, as far as its viewer may know. */
  asked?: readonly string[];
};

/** A target's two bounds, either of which may be open. */
export type Bounds = { min: number | null; max: number | null };

/** A change as it is written: in percentage points, in the Metric's own units or in percent. Never negative: the
 * direction says which way. */
export type Change = { kind: "points" | "units" | "percent"; amount: number };

/** Which way a value went from the period before. */
export type Direction = "rose" | "fell" | "held";

/** What may follow a headline. */
export type HeadlineQualifier =
  | { pattern: "record"; side: "highest" | "lowest"; span: number; period: Period }
  | { pattern: "crossedTarget"; side: "below" | "on" | "above"; target: Bounds }
  | { pattern: "streak"; direction: "rise" | "fall"; count: number };

/** A headline, and without a qualifier a brief: "[Metric] [rose | fell | held] [change] to [value][, qualifier]". */
export type Headline = { pattern: "headline"; metric: number; direction: Direction; change: Change | null; value: number; qualifier: HeadlineQualifier | null };

/** A sentence under a lead or a story. */
export type StorySentence =
  | { pattern: "difference"; metric: number; amount: number; previous: number; previousPeriod: string; period: Period }
  | { pattern: "target"; metric: number; value: number; side: "below" | "on" | "above"; gap: number; target: Bounds; crossedFrom: { side: "below" | "on" | "above"; onBound: boolean; target: Bounds; period: string; span: Period } | null }
  | { pattern: "yearEarlier"; metric: number; value: number; yearPeriod: string; period: Period }
  | { pattern: "streakRunning"; direction: "rise" | "fall"; count: number; period: Period };

/** A sentence of a quiet page, which has no lead. */
export type QuietSentence =
  | { pattern: "quietHeadline"; editionPeriod: string; period: Period }
  | { pattern: "quietLargest"; headline: Headline; times: number | null; period: Period }
  | { pattern: "quietTargets"; on: number; of: number; before: number; sameOnes: boolean; previousPeriod: string; period: Period }
  | { pattern: "quietAwaited"; count: number };

/** Any sentence of an Edition. */
export type EditionSentence = Headline | StorySentence | QuietSentence;

/** What a scored Metric's Prominence was worked out from. */
export type Score = {
  value: number;
  previous: number;
  usualChange: number;
  /** Usual Changes this change is, before the cap; null with a Usual Change of 0. */
  times: number | null;
  move: number;
  target: Bounds;
  /** The side of the target in this period and the one before: what a good or bad mark follows, never the direction. */
  side: Side;
  previousSide: Side;
  crossed: boolean;
  record: "highest" | "lowest" | null;
  streak: { direction: "rise" | "fall" | null; count: number };
  prominence: number;
};

/** A scored Metric where the Edition puts it. A lead and a story carry a headline and sentences, a brief a headline. */
export type ScoredEntry = { metric: number; placement: ScoredPlacement; period: string; score: Score; headline: Headline | null; sentences: StorySentence[] };

/** Why a Metric stands in the table without a score. */
export type NotScored =
  | { reason: "otherPeriod"; period: Period }
  | { reason: "notApproved" }
  | { reason: "tooLittleHistory" }
  | { reason: "noPreviousValue" }
  | { reason: "archived" };

/** A table row of a Metric that is not scored; `period` is the one its row shows, null where it has no value. */
export type UnscoredEntry = { metric: number; placement: "table"; period: string | null; score: null; notScored: NotScored };

/** A Metric without a value for the Edition's period, with who is asked for it. */
export type AwaitedEntry = { metric: number; placement: "awaited"; asked: string[] };

/** What a Dashboard Design shows for one period. */
export type Edition = {
  /** The first day of the Edition's period; null where no Metric of the main Period has a value. */
  period: string | null;
  /** The main Period: the commonest among the Metrics, the first in reading order of two as common. */
  span: Period | null;
  /** The periods the dateline can step to, newest first. */
  periods: string[];
  banner: boolean;
  lead: ScoredEntry | null;
  stories: ScoredEntry[];
  briefs: ScoredEntry[];
  /** Every other Metric but the awaited ones, in reading order. */
  table: (ScoredEntry | UnscoredEntry)[];
  awaited: AwaitedEntry[];
  /** The words of a quiet page (no lead); empty with a lead. */
  quiet: QuietSentence[];
};

/** The commonest Period among Metrics given in reading order. */
function mainPeriod(metrics: readonly EditionMetric[]): Period | null {
  const count = new Map<Period, number>();
  for (const { metric } of metrics) count.set(metric.period, (count.get(metric.period) ?? 0) + 1);
  // A Map keeps the order its keys came in, so of two as common the first one read wins.
  return [...count].reduce<[Period, number] | null>((best, next) => (!best || next[1] > best[1] ? next : best), null)?.[0] ?? null;
}

const finiteValues = (points: readonly Point[]) => new Map(points.filter((p) => Number.isFinite(p.value)).map((p) => [p.period, p.value]));

// The same period a year before; a yearly Metric's is the period before, which the first sentence already names.
const YEAR_BACK: Partial<Record<Period, number>> = { day: 365, week: 52, month: 12, quarter: 4 };

/** How a change is written: points for a percentage, units for a whole number below 100, percent otherwise, unless the
 * rules say percent or units. Percent falls back to units where the value before is 0. */
export function changeOf(metric: Pick<Metric, "format" | "decimals">, value: number, previous: number, how: EditionRules["change"]): Change {
  const amount = Math.abs(difference(value, previous));
  if (metric.format === "percent") return { kind: "points", amount };
  const count = metric.format === "number" && metric.decimals === 0 && Math.abs(value) < 100 && Math.abs(previous) < 100;
  const share = changePct(value, previous);
  if (how === "units" || (how === "auto" && count) || share === null) return { kind: "units", amount };
  return { kind: "percent", amount: Math.abs(share) };
}

type Worked = { input: EditionMetric; values: Map<string, number>; back: Back; score: Score; prominence: number };

function headline(w: Worked, rules: EditionRules, withQualifier: boolean): Headline {
  const { metric } = w.input;
  const s = w.score;
  const direction: Direction = s.value > s.previous ? "rose" : s.value < s.previous ? "fell" : "held";
  const qualifier = (): HeadlineQualifier | null => {
    for (const q of rules.qualifiers) {
      if (q === "record" && s.record) return { pattern: "record", side: s.record, span: rules.recordSpan, period: metric.period };
      if (q === "crossedTarget" && s.crossed) return { pattern: "crossedTarget", side: s.side!, target: s.target };
      if (q === "streak" && s.streak.direction && s.streak.count >= rules.streakMin) return { pattern: "streak", direction: s.streak.direction, count: s.streak.count };
    }
    return null;
  };
  return {
    pattern: "headline",
    metric: metric.id,
    direction,
    change: direction === "held" ? null : changeOf(metric, s.value, s.previous, rules.change),
    value: s.value,
    qualifier: withQualifier ? qualifier() : null,
  };
}

function storySentences(w: Worked, period: string, rules: EditionRules): StorySentence[] {
  const { metric } = w.input;
  const s = w.score;
  const span = metric.period;
  const before = shiftPeriod(period, span, -1);
  const out: StorySentence[] = [{ pattern: "difference", metric: metric.id, amount: difference(s.value, s.previous), previous: s.previous, previousPeriod: before, period: span }];
  if (s.side) {
    const then = bounds(w.input, before);
    out.push({
      pattern: "target", metric: metric.id, value: s.value, side: s.side, target: s.target, gap: gapTo(s.target, s.value),
      crossedFrom: s.crossed ? { side: s.previousSide!, onBound: s.previous === then.min || s.previous === then.max, target: then, period: before, span } : null,
    });
  }
  const years = YEAR_BACK[span];
  if (years) {
    const then = shiftPeriod(period, span, -years);
    const value = w.values.get(then);
    if (value !== undefined) out.push({ pattern: "yearEarlier", metric: metric.id, value, yearPeriod: then, period: span });
  }
  if (s.streak.direction && s.streak.count >= rules.streakMin) out.push({ pattern: "streakRunning", direction: s.streak.direction, count: s.streak.count, period: span });
  return out;
}

function bounds(input: EditionMetric, period: string): Bounds {
  const t = targetFor(input.metric, period, input.targets ? [...input.targets] : undefined);
  return { min: t.min === null ? null : Number(t.min), max: t.max === null ? null : Number(t.max) };
}

// "on" is the good side: at or above a floor, at or under a ceiling, within a range, as a Metric's target label has it.
function sideOf(input: EditionMetric, period: string, value: number): Side {
  const t = bounds(input, period);
  return targetStatus({ target_min: t.min, target_max: t.max }, value);
}

// How far a value is from the bound it broke; on the good side, from the one bound there is (0 within two).
function gapTo({ min, max }: Bounds, value: number): number {
  if (min !== null && (value < min || max === null)) return Math.abs(difference(value, min));
  if (max !== null && (value > max || min === null)) return Math.abs(difference(value, max));
  return 0;
}

// A Metric of the main Period for the Edition's period: its score, or why it has none.
function work(input: EditionMetric, period: string, rules: EditionRules): { worked: Worked } | { notScored: NotScored } | "awaited" {
  const { metric } = input;
  const all = finiteValues(input.points);
  if (!all.has(period)) return metric.archived_at ? { notScored: { reason: "archived" } } : "awaited";
  const unapproved = new Set(input.unapproved ?? []);
  if (unapproved.has(period)) return { notScored: { reason: "notApproved" } };
  // From here on only approved values: an unapproved one is in no change, record, streak or sentence.
  const values = new Map([...all].filter(([p]) => !unapproved.has(p)));
  const back: Back = Array.from({ length: rules.history + 1 }, (_, i) => values.get(shiftPeriod(period, metric.period, -i)));
  const usual = usualChange(back, rules.history);
  if (historyCount(back, rules.history) < rules.minHistory || usual === null) return { notScored: { reason: "tooLittleHistory" } };
  const value = back[0]!;
  const previous = back[1];
  if (previous === undefined) return { notScored: { reason: "noPreviousValue" } };
  const before = shiftPeriod(period, metric.period, -1);
  const change = difference(value, previous);
  const side = sideOf(input, period, value);
  const previousSide = sideOf(input, before, previous);
  const measures = {
    move: move(change, usual, rules.cap),
    crossed: crossed(previousSide, side),
    record: record(back, rules.recordSpan),
    streak: streak(back, rules.history),
  };
  const score: Score = {
    value, previous, usualChange: usual, times: timesUsual(change, usual), ...measures,
    target: bounds(input, period), side, previousSide,
    prominence: prominence({ move: measures.move, crossed: measures.crossed, record: measures.record !== null, streak: measures.streak.count }, rules),
  };
  return { worked: { input, values, back, score, prominence: score.prominence } };
}

function quietPage(scored: readonly Worked[], awaited: number, period: string, span: Period, rules: EditionRules): QuietSentence[] {
  const out: QuietSentence[] = [{ pattern: "quietHeadline", editionPeriod: period, period: span }];
  const largest = scored.reduce<Worked | null>((best, w) => (!best || w.score.move > best.score.move ? w : best), null);
  if (largest && largest.score.move > 0) out.push({ pattern: "quietLargest", headline: headline(largest, rules, false), times: largest.score.times, period: span });
  // Counted over the scored Metrics alone, which are the viewer's own (spec 0074, Security).
  const aimed = scored.filter((w) => w.score.side !== null && w.score.previousSide !== null);
  if (aimed.length) {
    const on = aimed.filter((w) => w.score.side === "on");
    const before = aimed.filter((w) => w.score.previousSide === "on");
    out.push({
      pattern: "quietTargets", on: on.length, of: aimed.length, before: before.length,
      sameOnes: on.length === before.length && on.every((w) => w.score.previousSide === "on"),
      previousPeriod: shiftPeriod(period, span, -1), period: span,
    });
  }
  if (awaited) out.push({ pattern: "quietAwaited", count: awaited });
  return out;
}

/** The periods with a value among the Metrics of the main Period, newest first: what the dateline steps through. */
export function editionPeriods(metrics: readonly EditionMetric[]): string[] {
  const span = mainPeriod(metrics);
  const all = metrics.filter((m) => m.metric.period === span).flatMap((m) => [...finiteValues(m.points).keys()]);
  return [...new Set(all)].sort().reverse();
}

/** The Edition of Metrics given in the dashboard's reading order, for `period` or, without one, the newest period any of
 * them has a value in. The caller checks that a period it was sent is one of `editionPeriods`. */
export function buildEdition(metrics: readonly EditionMetric[], rules: EditionRules, period?: string): Edition {
  const span = mainPeriod(metrics);
  const periods = editionPeriods(metrics);
  const at = period ?? periods[0] ?? null;
  const unscored: UnscoredEntry[] = [];
  const awaited: AwaitedEntry[] = [];
  const scored: Worked[] = [];
  const order = new Map(metrics.map((m, i) => [m.metric.id, i]));
  const row = (id: number, shown: string | null, notScored: NotScored) => unscored.push({ metric: id, placement: "table", period: shown, score: null, notScored });
  for (const input of metrics) {
    const { id } = input.metric;
    if (input.metric.period !== span) {
      // Its row shows its newest value that had begun by the end of the Edition's period.
      const end = at && span ? periodEnd(at, span) : null;
      const shown = [...finiteValues(input.points).keys()].filter((p) => !end || p <= end).sort().at(-1) ?? null;
      row(id, shown, { reason: "otherPeriod", period: input.metric.period });
      continue;
    }
    const result = at ? work(input, at, rules) : input.metric.archived_at ? { notScored: { reason: "archived" } as const } : ("awaited" as const);
    if (result === "awaited") awaited.push({ metric: id, placement: "awaited", asked: [...(input.asked ?? [])] });
    else if ("notScored" in result) row(id, result.notScored.reason === "archived" ? null : at, result.notScored);
    else scored.push(result.worked);
  }
  const placed = place(scored, rules).map(({ item, placement }): ScoredEntry => {
    const featured = placement === "lead" || placement === "story";
    const sentences = featured ? storySentences(item, at!, rules) : [];
    return {
      metric: item.input.metric.id, placement, period: at!, score: item.score,
      headline: placement === "table" ? null : headline(item, rules, featured),
      // The lead says all it can; a story as many sentences as the rules give it.
      sentences: placement === "story" ? sentences.slice(0, rules.story.sentences) : sentences,
    };
  });
  const lead = placed.find((e) => e.placement === "lead") ?? null;
  const table = [...placed.filter((e) => e.placement === "table"), ...unscored].sort((a, b) => order.get(a.metric)! - order.get(b.metric)!);
  return {
    period: at, span, periods,
    banner: lead !== null && rules.banner.min !== null && lead.score.prominence >= rules.banner.min,
    lead,
    stories: placed.filter((e) => e.placement === "story"),
    briefs: placed.filter((e) => e.placement === "brief"),
    table, awaited,
    quiet: !lead && at && span ? quietPage(scored, awaited.length, at, span, rules) : [],
  };
}
