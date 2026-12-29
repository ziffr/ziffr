// The roll-up of many Ratings by tone (GLOSSARY: Goals overview, Rating, Step, Scale; spec 0124 section 2 on spec 0122's roll-up rules). Pure, no database and no
// Actor, so the browser, a View Link and a Snapshot count the same way. Not applicable and "no check-in yet" are left out of the counts; Ratings of
// different Scales are counted by tone only and never averaged (the tone is `stepTone`, the one rule). Who may see which Rating is decided in goals-overview.ts.
import { stepTone, type GoalTone } from "./goal-tile";
import { isNotApplicable, ratedValues, ratingAverage } from "./rating-reader";
import { presetOfSteps } from "./rating-presets";
import { scaleView, stepWords, type ScaleView } from "./scale-view";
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
  /** The roll-up of the answers in one line, when every counted Goal is on the same Scale with the same Polarity: "3.6 of 5, nearest Ahead" for a numeric
   * Scale, "3 Yes, 1 Maybe, 1 No (60% Yes)" for a Yes Scale. Absent for mixed Scales or fewer than two answers. */
  rollup?: string;
};

/** The roll-up line of answers on one Scale (spec 0122, Roll-up): counts per Step and the share of Yes for a Yes Scale, else the average. */
function rollupLine(stored: unknown, view: ScaleView, values: readonly number[]): string | undefined {
  const byValue = [...view.steps].sort((a, b) => b.value - a.value); // highest number first: Yes before No
  const preset = presetOfSteps([...byValue].reverse());
  if (preset === "yes-no" || preset === "yes-maybe-no") {
    const n = (v: number) => values.filter((x) => x === v).length;
    return `${byValue.map((s) => `${n(s.value)} ${s.label}`).join(", ")} (${Math.round((n(byValue[0].value) / values.length) * 100)}% ${byValue[0].label})`;
  }
  const result = ratingAverage(stored, values);
  if (!result?.nearest) return undefined;
  const nearest = view.steps.find((s) => s.value === result.nearest!.value);
  const average = `${Number(result.average.toFixed(1))} of ${byValue[0].value}`;
  // A Step whose label is only its number (1 to 10) adds no word.
  return nearest && nearest.label !== String(nearest.value) ? `${average}, nearest ${nearest.label}` : `Average ${average}`;
}

/** What the widget needs of a Rating to roll it up. */
export type RatingLike = Pick<Metric, "id" | "slug" | "name" | "polarity"> & { scale?: unknown };

const ORDER: Record<GoalTone, number> = { bad: 0, middling: 1, neutral: 2, good: 3 };

/** The roll-up of these Ratings from their series (oldest first, each point one period). Pure. The counts cover every Rating given; only `cap` rows
 * (the worst first) are listed, and the rest add to `more`, so a long list never undercounts the bar. A Rating whose series is missing counts as "no check-in yet". */
export function rollUpGoals(ratings: readonly RatingLike[], series: Readonly<Record<string, readonly Pick<Point, "period" | "value">[]>>, more = 0, cap = Number.POSITIVE_INFINITY): GoalsOverviewFacts {
  const counts = { good: 0, middling: 0, bad: 0, neutral: 0 };
  const left = { notApplicable: 0, noCheckIn: 0 };
  // The counted answers, by Scale and Polarity: different Scales are never averaged together.
  const answers: number[] = [];
  const scales = new Map<string, [stored: unknown, view: ScaleView]>();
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
    answers.push(value);
    scales.set(JSON.stringify([m.polarity, view.steps.map((s) => [s.value, s.label])]), [m.scale, view]);
    // Within a tone the Step nearer the worst end comes first; the Steps are already worst first (the Polarity turned round).
    return { ...base, tone, words: stepWords(view, step), counted: true, rank: view.steps.indexOf(step) / Math.max(1, view.steps.length - 1) };
  });
  rows.sort((a, b) => Number(!a.counted) - Number(!b.counted) || ORDER[a.tone] - ORDER[b.tone] || a.rank - b.rank || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.id - b.id);
  const listed = rows.slice(0, cap);
  const rollup = scales.size === 1 && answers.length > 1 ? rollupLine(...[...scales.values()][0], answers) : undefined;
  return { rows: listed.map((r) => ({ id: r.id, slug: r.slug, name: r.name, tone: r.tone, words: r.words, counted: r.counted })), counts, left, more: more + (rows.length - listed.length), ...(rollup ? { rollup } : {}) };
}

