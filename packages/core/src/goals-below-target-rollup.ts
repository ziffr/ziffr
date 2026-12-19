// Below target, the roll-up (GLOSSARY: Below target, Goal, Target Range, Rating, Step, Scale; spec 0124 section 5). Pure, no database and no Actor, so the browser, a
// View Link and a Snapshot judge the same way; who may see which Rating is decided before this is called (goals-overview.ts). Only Goals that HAVE a Target and whose
// latest Step does not reach it are listed, worst first by Steps short: Steps counted on the Scale (turned round for the Polarity), never a percentage. Not
// applicable and "no check-in yet" are no Step to judge: they are left out and counted. A Goal with no Target is only counted, never named.
import { isNotApplicable, ratedValues } from "./rating-reader";
import { judgeRatingTarget, ratingTargetStep, ratingTargetWords } from "./rating-target";
import { scaleView, stepWords, type ScaleView } from "./scale-view";
import type { Metric, Point } from "./types";

/** One Goal below its Target: what the row draws and nothing more (the Metric's slug opens its page). Untrusted words: drawn as text only. */
export type BelowTargetRow = {
  id: number;
  slug: string;
  name: string;
  /** How many Steps of the Scale lie between the latest Step and the Target Step (at least 1). */
  stepsShort: number;
  /** The Target in words ("On track or better"). */
  targetWords: string;
  /** The latest Step in words. */
  nowWords: string;
  /** The Scale as drawn, worst to best, for the small bar. */
  scale: ScaleView;
  /** The latest Step's number (ringed) and the Target Step's number (ticked). */
  current: number;
  target: number;
};

/** What the widget draws. Counts only: no name of a Goal that is met, without a Target or not judged. */
export type BelowTargetFacts = {
  /** The Goals below their Target, worst first, at most `cap`. */
  rows: BelowTargetRow[];
  /** How many Goals are below their Target in all (the rows and the ones beyond the cap). */
  below: number;
  /** How many Goals with a Target have reached it. */
  met: number;
  /** How many Goals have no Target. */
  noTarget: number;
  /** Goals with a Target that are not judged, and why. */
  left: { notApplicable: number; noCheckIn: number };
  /** Goals below target beyond the cap, which are not drawn. */
  more: number;
};

/** What the roll-up needs of a Rating. */
export type BelowTargetLike = Pick<Metric, "id" | "slug" | "name" | "polarity" | "target_min" | "target_max"> & { scale?: unknown };

/** The roll-up of these Ratings from their series (oldest first, each point one period). Pure. The counts cover every Rating given; only `cap` rows are listed. */
export function rollUpBelowTarget(ratings: readonly BelowTargetLike[], series: Readonly<Record<string, readonly Pick<Point, "period" | "value">[]>>, more = 0, cap = Number.POSITIVE_INFINITY): BelowTargetFacts {
  let met = 0;
  let noTarget = 0;
  const left = { notApplicable: 0, noCheckIn: 0 };
  const below: BelowTargetRow[] = [];
  for (const m of ratings) {
    const view = scaleView(m.scale, m.polarity);
    const targetStep = ratingTargetStep(m);
    const targetWords = ratingTargetWords(m);
    // A Target whose Step is not on the Scale cannot be told in words or drawn: it counts as no Target.
    if (targetStep === null || targetWords === null || !view.steps.some((s) => s.value === targetStep)) { noTarget++; continue; }
    const points = series[m.slug] ?? [];
    if (!points.length) { left.noCheckIn++; continue; }
    if (isNotApplicable(points.at(-1)!.value)) { left.notApplicable++; continue; }
    const value = ratedValues([...points]).at(-1)?.value;
    const at = view.steps.findIndex((s) => s.value === value);
    if (value === undefined || at < 0) { left.noCheckIn++; continue; } // a number the Scale does not have is no Step
    const verdict = judgeRatingTarget(m, value);
    if (verdict === "met") { met++; continue; }
    if (verdict !== "below") { left.noCheckIn++; continue; }
    // The Steps are already worst first (the Polarity turned round), so the Steps short are the places between the two.
    const short = view.steps.findIndex((s) => s.value === targetStep) - at;
    below.push({ id: m.id, slug: m.slug, name: m.name, stepsShort: Math.max(1, short), targetWords, nowWords: stepWords(view, view.steps[at]), scale: view, current: value, target: targetStep });
  }
  below.sort((a, b) => b.stepsShort - a.stepsShort || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.id - b.id);
  return { rows: below.slice(0, cap), below: below.length, met, noTarget, left, more: more + Math.max(0, below.length - cap) };
}

/** "1 Step short" or "3 Steps short". */
export const stepsShortWords = (n: number): string => `${n} ${n === 1 ? "Step" : "Steps"} short`;
