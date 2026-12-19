// The Goal tile (GLOSSARY: Goal tile, Rating, Step, Polarity; spec 0122, slice 3): what one tile of a Rating Metric shows, worked out
// as pure rules so a browser, a View Link, a Snapshot and a deck draw the same. It imports no database and no Actor, so client code may use it.

/** The template (widget view) of the Goal tile: the one View that may hold a Rating. */
export const GOAL_TEMPLATE = "goal"; // = GOAL_KIND in rating-widget-kinds.ts, which lists every kind that holds a Rating

/** How a Step reads against the goal, as a Design Token colour name the page maps to `var(--good)` and the like; never a fixed colour. */
export type GoalTone = "good" | "middling" | "bad" | "neutral";

import { ratedValues } from "./rating-reader";
import { presetOfSteps, type ScalePresetId } from "./rating-presets";

type Step = { label: string; value: number | null };

/** The longest note extract a tile carries (characters); a View Link sends no more than this of a note. */
export const GOAL_NOTE_MAX = 140;

/** The first sentence of a note, as plain text cut to `max` (GOAL_NOTE_MAX unless told); null for no words. Untrusted words: the page draws them as text only. */
export function firstSentence(words: string | null | undefined, max: number = GOAL_NOTE_MAX): string | null {
  const text = String(words ?? "").replace(/\s+/g, " ").trim();
  if (!text) return null;
  const end = text.search(/[.!?](\s|$)/);
  const one = end >= 0 ? text.slice(0, end + 1) : text;
  return one.length > max ? `${one.slice(0, max - 1).trimEnd()}…` : one;
}

/** The numbered Steps of a Scale as the page's own value type (no Not applicable), lowest first. Reads a stored scale defensively. */
export function numberedOf(scale: unknown): (Step & { value: number })[] {
  if (!Array.isArray(scale)) return [];
  return scale
    .filter((s): s is Step & { value: number } => typeof s?.label === "string" && typeof s?.value === "number" && Number.isFinite(s.value))
    .sort((a, b) => a.value - b.value);
}

/** The tone of each Step of the six preset Scales, worst Step first, for "higher is better" (reversed where lower is better). Written out so the
 * words, not a formula, decide where a preset's middle is: "At risk" is middling, not bad; a 1 to 4 Scale has one weak Step, one middling, two good. */
export const PRESET_TONES: Record<ScalePresetId, readonly GoalTone[]> = {
  "1-4-status": ["bad", "middling", "good", "good"], // Off track, At risk, On track, Done
  "1-5": ["bad", "bad", "middling", "good", "good"],
  "1-4": ["bad", "middling", "good", "good"],
  "1-10": ["bad", "bad", "bad", "middling", "middling", "middling", "middling", "good", "good", "good"], // 1-3, 4-7, 8-10
  "yes-maybe-no": ["bad", "middling", "good"], // No, Maybe, Yes
  "yes-no": ["bad", "good"], // No, Yes
};

/** Where a Scale of no preset (a custom list of Steps) turns from bad to middling and from middling to good, as a share of the way from its
 * worst Step (0) to its best (1): the bottom 30% is bad, the top 30% good, the middle middling. So 2 Steps are bad and good; 3 are bad, middling, good;
 * 4 are bad, middling, middling, good; 5 are bad, bad, middling, good, good; 7 are two bad, three middling, two good. */
const BAD_BELOW = 0.3;
const GOOD_ABOVE = 0.7;

/** The tone of a Step number on a Scale, by its place on the Scale and the Polarity (the one rule every screen, Snapshot and deck uses).
 * Higher is better: the lowest Steps are bad, the middle ones middling, the top ones good. Lower is better: the same, turned round. The six preset
 * Scales read from PRESET_TONES (their words decide); any other Scale from its place (BAD_BELOW, GOOD_ABOVE). A target Polarity has no Rating target
 * range here, so it is neutral; so is a Scale of one Step, a number the Scale does not have, and Not applicable (-1, which is no Step). */
export function stepTone(scale: unknown, value: number, polarity: "higher" | "lower" | "target" | string): GoalTone {
  const steps = numberedOf(scale);
  const at = steps.findIndex((s) => s.value === value);
  if (at < 0 || steps.length < 2 || (polarity !== "higher" && polarity !== "lower")) return "neutral";
  const fromWorst = polarity === "higher" ? at : steps.length - 1 - at; // 0 = the worst Step for this Polarity
  const preset = presetOfSteps(steps);
  if (preset) return PRESET_TONES[preset][fromWorst] ?? "neutral";
  const goodness = fromWorst / (steps.length - 1); // 0 = worst Step, 1 = best Step
  return goodness < BAD_BELOW ? "bad" : goodness > GOOD_ABOVE ? "good" : "middling";
}

/** What a Goal tile shows, from the Rating's Scale, its Polarity and its points (oldest first). Not applicable (null or the reserved -1)
 * is left out, so a period with none is a gap, never a Step. `trend` is the last `periods` Steps' tones, oldest first. */
export function goalTileFacts(metric: { scale?: unknown; polarity: string }, points: readonly { period: string; value: number }[], periods = 6): {
  label: string | null; tone: GoalTone; trend: { period: string; label: string; tone: GoalTone }[];
} {
  const steps = numberedOf(metric.scale);
  const own = ratedValues(points).filter((p) => steps.some((s) => s.value === p.value)); // anything but a numbered Step is Not applicable
  const view = (p: { period: string; value: number }) => ({ period: p.period, label: steps.find((s) => s.value === p.value)?.label ?? String(p.value), tone: stepTone(steps, p.value, metric.polarity) });
  const last = own.at(-1);
  return { label: last ? view(last).label : null, tone: last ? view(last).tone : "neutral", trend: own.slice(-periods).map(view) };
}
