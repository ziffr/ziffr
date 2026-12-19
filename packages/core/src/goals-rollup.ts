// The roll-up of many Ratings by tone (GLOSSARY: Goals overview, Rating, Step, Scale; spec 0124 section 2 on spec 0122's roll-up rules). Pure, no database and no
// Actor, so the browser, a View Link and a Snapshot count the same way. Not applicable and "no check-in yet" are left out of the counts; Ratings of
// different Scales are counted by tone only and never averaged (the tone is `stepTone`, the one rule). Who may see which Rating is decided in goals-overview.ts.
import { stepTone, type GoalTone } from "./goal-tile";
import { isNotApplicable, ratedValues } from "./rating-reader";
import { scaleView, stepWords } from "./scale-view";
import type { Metric, Point } from "./types";

/** One Goal in the list: what the row draws and nothing more (the Metric's slug opens its page). Untrusted words: drawn as text only. */
export type GoalRow = {
  id: number;
  slug: string;
  name: string;
  /** The tone of the latest Step; "neutral" for a Goal that is not counted. */
  tone: GoalTone;
  /** The latest Step in words, or "Not applicable" / "No check-in yet" for a Goal that is not counted. */
  words: string;
  /** Whether it counts: a Goal with a latest Step does; Not applicable and no check-in do not. */
  counted: boolean;
};

/** The roll-up the widget draws. */
export type GoalsOverviewFacts = {
  /** The Goals, worst first: bad, then middling, then neutral, then good, then the ones not counted. */
  rows: GoalRow[];
  /** How many counted Goals are in each tone. */
  counts: Record<"good" | "middling" | "bad" | "neutral", number>;
  /** How many Goals are left out of `counts`, and why. */
  left: { notApplicable: number; noCheckIn: number };
  /** Goals the viewer sees beyond the cap, which are not drawn. Counts only what this viewer sees. */
  more: number;
};

/** What the widget needs of a Rating to roll it up. */
export type RatingLike = Pick<Metric, "id" | "slug" | "name" | "polarity"> & { scale?: unknown };

const ORDER: Record<GoalTone, number> = { bad: 0, middling: 1, neutral: 2, good: 3 };

/** The roll-up of these Ratings from their series (oldest first, each point one period). Pure. The counts cover every Rating given; only `cap` rows
 * (the worst first) are listed, and the rest add to `more`, so a long list never undercounts the bar. A Rating whose series is missing counts as "no check-in yet". */
export function rollUpGoals(ratings: readonly RatingLike[], series: Readonly<Record<string, readonly Pick<Point, "period" | "value">[]>>, more = 0, cap = Number.POSITIVE_INFINITY): GoalsOverviewFacts {
  const counts = { good: 0, middling: 0, bad: 0, neutral: 0 };
  const left = { notApplicable: 0, noCheckIn: 0 };
  const rows = ratings.map((m): GoalRow & { rank: number } => {
    const points = series[m.slug] ?? [];
    const base = { id: m.id, slug: m.slug, name: m.name };
    if (!points.length) { left.noCheckIn++; return { ...base, tone: "neutral", words: "No check-in yet", counted: false, rank: 1 }; }
    // The latest period's answer: Not applicable is a recorded answer that is no Step, so it is left out, never read as an older Step.
    if (isNotApplicable(points.at(-1)!.value)) { left.notApplicable++; return { ...base, tone: "neutral", words: "Not applicable", counted: false, rank: 1 }; }
    const value = ratedValues([...points]).at(-1)!.value;
    const view = scaleView(m.scale, m.polarity);
    const step = view.steps.find((s) => s.value === value);
    if (!step) { left.noCheckIn++; return { ...base, tone: "neutral", words: "No check-in yet", counted: false, rank: 1 }; } // a number the Scale does not have is no Step
    const tone = stepTone(m.scale, value, m.polarity);
    counts[tone]++;
    // Within a tone the Step nearer the worst end comes first; the Steps are already worst first (the Polarity turned round).
    return { ...base, tone, words: stepWords(view, step), counted: true, rank: view.steps.indexOf(step) / Math.max(1, view.steps.length - 1) };
  });
  rows.sort((a, b) => Number(!a.counted) - Number(!b.counted) || ORDER[a.tone] - ORDER[b.tone] || a.rank - b.rank || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.id - b.id);
  const listed = rows.slice(0, cap);
  return { rows: listed.map((r) => ({ id: r.id, slug: r.slug, name: r.name, tone: r.tone, words: r.words, counted: r.counted })), counts, left, more: more + (rows.length - listed.length) };
}

