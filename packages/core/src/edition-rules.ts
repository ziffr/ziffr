// The rules of a Dashboard Design (GLOSSARY: Dashboard Design, Usual Change, Prominence, Placement; spec 0074): what an
// Edition measures about a Metric, how far it stands out and where it goes. Pure, and the typed value a Dashboard Design
// file will fill: every key below is a key of that file, under the same name and nesting. Its numbers are held to their
// bounds here (boundedRules), whoever hands the rules in; the rest of checking a file, unknown keys among it, belongs to
// the file's reader.
import { difference, exactTotal } from "./exact";

/** What can follow a headline: the first true one in the rules' order is written. */
export type Qualifier = "record" | "crossedTarget" | "streak";

/** The rules of a Dashboard Design, as its file states them. */
export type EditionRules = {
  /** How many periods before the Edition's period the Usual Change is worked out over. */
  history: number;
  /** With fewer values than this among them, a Metric is not scored. */
  minHistory: number;
  /** The most a Move counts. */
  cap: number;
  weights: { move: number; crossedTarget: number; record: number; streak: number };
  /** From this many changes in the same direction on, a Streak counts. */
  streakMin: number;
  /** How many periods, this one included, a Record is the highest or lowest of. */
  recordSpan: number;
  lead: { min: number; chart: "line-with-target" | "bars"; tally: boolean };
  /** The lead is drawn as a banner from this Prominence on; null for never. */
  banner: { min: number | null };
  stories: { min: number; max: number };
  story: { chart: "spark-line" | "bars" | "none"; sentences: number };
  /** A brief needs a Prominence above this. */
  briefs: { above: number; max: number };
  /** What a quiet page shows: a small chart for every scored Metric, or the table. */
  quiet: "all-charts" | "table";
  qualifiers: Qualifier[];
  /** How a change is written; points are always used for a percentage Metric. */
  change: "auto" | "percent" | "units";
  table: { columns: ("change" | "target" | "sparkline")[] };
};

/** The built-in rules, those of the Dashboard Design "Front page". */
export const FRONT_PAGE_RULES: EditionRules = {
  history: 12,
  minHistory: 6,
  cap: 10,
  weights: { move: 1, crossedTarget: 1, record: 0, streak: 0 },
  streakMin: 3,
  recordSpan: 13,
  lead: { min: 2, chart: "line-with-target", tally: true },
  banner: { min: 4 },
  stories: { min: 2, max: 3 },
  story: { chart: "spark-line", sentences: 2 },
  briefs: { above: 1, max: 6 },
  quiet: "all-charts",
  qualifiers: ["record", "crossedTarget", "streak"],
  change: "auto",
  table: { columns: ["change", "target", "sparkline"] },
};

/** The most periods a history or a Record's span may reach back over. */
const MOST_PERIODS = 120;
/** The most stories, briefs or sentences of a story the rules may ask for. */
const MOST_ENTRIES = 20;

/** The rules with every number in its bounds, so that none can make an Edition large or fail: counts are whole numbers
 * within their limits, `minHistory` at most `history`, and a weight, threshold or cap is finite. A value that is no
 * finite number is the built-in rules' own. */
export function boundedRules(rules: EditionRules): EditionRules {
  const d = FRONT_PAGE_RULES;
  const finite = (value: number, fallback: number) => (Number.isFinite(value) ? value : fallback);
  const whole = (value: number, fallback: number, least: number, most: number) => Math.min(most, Math.max(least, Math.trunc(finite(value, fallback))));
  const history = whole(rules.history, d.history, 1, MOST_PERIODS);
  const w = rules.weights;
  return {
    ...rules,
    history,
    minHistory: whole(rules.minHistory, d.minHistory, 1, history),
    cap: finite(rules.cap, d.cap),
    weights: {
      move: finite(w.move, d.weights.move),
      crossedTarget: finite(w.crossedTarget, d.weights.crossedTarget),
      record: finite(w.record, d.weights.record),
      streak: finite(w.streak, d.weights.streak),
    },
    streakMin: finite(rules.streakMin, d.streakMin),
    recordSpan: whole(rules.recordSpan, d.recordSpan, 1, MOST_PERIODS),
    lead: { ...rules.lead, min: finite(rules.lead.min, d.lead.min) },
    // Null is "never a banner", which stays.
    banner: { min: rules.banner.min === null ? null : finite(rules.banner.min, d.banner.min!) },
    stories: { min: finite(rules.stories.min, d.stories.min), max: whole(rules.stories.max, d.stories.max, 0, MOST_ENTRIES) },
    story: { ...rules.story, sentences: whole(rules.story.sentences, d.story.sentences, 0, MOST_ENTRIES) },
    briefs: { above: finite(rules.briefs.above, d.briefs.above), max: whole(rules.briefs.max, d.briefs.max, 0, MOST_ENTRIES) },
  };
}

/** A Metric's values by the place of their period: 0 is the Edition's period, 1 the one before, and so on. A period
 * without a value is `undefined`. */
export type Back = readonly (number | undefined)[];

/** The Usual Change: the median of the absolute changes between consecutive periods among the `history` periods before
 * the Edition's period. Null where no two consecutive periods both have a value. */
export function usualChange(values: Back, history: number): number | null {
  const changes: number[] = [];
  for (let i = 1; i < history; i++) {
    const after = values[i];
    const before = values[i + 1];
    if (after !== undefined && before !== undefined) changes.push(Math.abs(difference(after, before)));
  }
  if (!changes.length) return null;
  changes.sort((a, b) => a - b);
  const middle = Math.floor(changes.length / 2);
  return changes.length % 2 ? changes[middle] : exactTotal([changes[middle - 1], changes[middle]], 2);
}

/** How many of the `history` periods before the Edition's period have a value. */
export function historyCount(values: Back, history: number): number {
  return values.slice(1, history + 1).filter((v) => v !== undefined).length;
}

/** How many Usual Changes a change is, before the cap; null where the Usual Change is 0, which measures nothing. */
export function timesUsual(change: number, usual: number): number | null {
  return usual === 0 ? null : Math.abs(change) / usual;
}

/** The Move: the change counted in Usual Changes, at most `cap`. With a Usual Change of 0, any change counts as `cap`
 * and no change as 0. */
export function move(change: number, usual: number, cap: number): number {
  const times = timesUsual(change, usual);
  if (times === null) return change === 0 ? 0 : cap;
  return Math.min(cap, times);
}

/** Which side of its target a value is on; null without a target. */
export type Side = "below" | "on" | "above" | null;

/** Crossed: the side of the target differs between the period before and this one. */
export function crossed(before: Side, now: Side): boolean {
  return before !== null && now !== null && before !== now;
}

/** Record: whether this value is higher, or lower, than every other of the last `span` periods. Null unless each of them
 * has a value; an equal value elsewhere makes it no record. */
export function record(values: Back, span: number): "highest" | "lowest" | null {
  const now = values[0];
  const others = values.slice(1, span);
  if (now === undefined || others.length < span - 1 || !others.every((v): v is number => v !== undefined)) return null;
  if (others.every((v) => now > v)) return "highest";
  return others.every((v) => now < v) ? "lowest" : null;
}

/** The Streak: how many consecutive changes in the same direction end in this period, counted over at most `history`
 * changes. No change, or a period without a value, ends it. */
export function streak(values: Back, history: number): { direction: "rise" | "fall" | null; count: number } {
  let direction: "rise" | "fall" | null = null;
  let count = 0;
  for (let i = 0; i < history; i++) {
    const after = values[i];
    const before = values[i + 1];
    if (after === undefined || before === undefined || after === before) break;
    const way = after > before ? "rise" : "fall";
    if (direction !== null && way !== direction) break;
    direction = way;
    count++;
  }
  return { direction, count };
}

/** What a Prominence is made of. */
export type Measures = { move: number; crossed: boolean; record: boolean; streak: number };

/** The Prominence: the weighted sum of the Move, Crossed, Record and a long enough Streak, rounded to one decimal. */
export function prominence(m: Measures, rules: Pick<EditionRules, "weights" | "streakMin">): number {
  const w = rules.weights;
  const sum = w.move * m.move + w.crossedTarget * Number(m.crossed) + w.record * Number(m.record) + w.streak * Number(m.streak >= rules.streakMin);
  return Math.round(sum * 10) / 10;
}

/** Where a scored Metric goes. An awaited Metric is not scored and has its own place. */
export type ScoredPlacement = "lead" | "story" | "brief" | "table";

/** The Placement of every scored Metric, given in the dashboard's reading order: ranked by Prominence (a tie keeps the
 * reading order), the first is the lead from `lead.min` on, the next ones from `stories.min` on are stories, those above
 * `briefs.above` are briefs, each up to its most, and the rest are table rows. Without a lead there are no stories. */
export function place<T extends { prominence: number }>(scored: readonly T[], rules: EditionRules): { item: T; placement: ScoredPlacement }[] {
  let lead = false;
  let stories = 0;
  let briefs = 0;
  return [...scored]
    .sort((a, b) => b.prominence - a.prominence)
    .map((item, rank) => {
      const p = item.prominence;
      if (rank === 0 && p >= rules.lead.min) {
        lead = true;
        return { item, placement: "lead" as const };
      }
      if (lead && stories < rules.stories.max && p >= rules.stories.min) {
        stories++;
        return { item, placement: "story" as const };
      }
      if (briefs < rules.briefs.max && p > rules.briefs.above) {
        briefs++;
        return { item, placement: "brief" as const };
      }
      return { item, placement: "table" as const };
    });
}
