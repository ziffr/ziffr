// The Goal tile (GLOSSARY: Goal tile, Rating, Step, Polarity; spec 0122, slice 3): what one tile of a Rating Metric shows, worked out
// as pure rules so a browser, a View Link, a Snapshot and a deck draw the same. It imports no database and no Actor, so client code may use it.

/** The template (widget view) of the Goal tile: the one View that may hold a Rating. */
export const GOAL_TEMPLATE = "goal";

/** How a Step reads against the goal, as a Design Token colour name the page maps to `var(--good)` and the like; never a fixed colour. */
export type GoalTone = "good" | "middling" | "bad" | "neutral";

import { ratingPointsForDisplay } from "./rating-values-for-display";

type Step = { label: string; value: number | null };

/** The longest note extract a tile carries (characters); a View Link sends no more than this of a note. */
export const GOAL_NOTE_MAX = 140;

/** The first sentence of a note, as plain text cut to GOAL_NOTE_MAX; null for no words. Untrusted words: the page draws them as text only. */
export function firstSentence(words: string | null | undefined): string | null {
  const text = String(words ?? "").replace(/\s+/g, " ").trim();
  if (!text) return null;
  const end = text.search(/[.!?](\s|$)/);
  const one = end >= 0 ? text.slice(0, end + 1) : text;
  return one.length > GOAL_NOTE_MAX ? `${one.slice(0, GOAL_NOTE_MAX - 1).trimEnd()}…` : one;
}

/** The numbered Steps of a Scale as the page's own value type (no Not applicable), lowest first. Reads a stored scale defensively. */
export function numberedOf(scale: unknown): (Step & { value: number })[] {
  if (!Array.isArray(scale)) return [];
  return scale
    .filter((s): s is Step & { value: number } => typeof s?.label === "string" && typeof s?.value === "number" && Number.isFinite(s.value))
    .sort((a, b) => a.value - b.value);
}

/** The tone of a Step number on a Scale: the top third good, the middle middling, the bottom bad when higher is better; reversed when
 * lower is better. A target Polarity has no Rating target range here, so it is neutral. A Scale of one Step is neutral. */
export function stepTone(scale: unknown, value: number, polarity: "higher" | "lower" | "target" | string): GoalTone {
  const steps = numberedOf(scale);
  const at = steps.findIndex((s) => s.value === value);
  if (at < 0 || steps.length < 2 || (polarity !== "higher" && polarity !== "lower")) return "neutral";
  const from = at / (steps.length - 1); // 0 = bottom Step, 1 = top Step
  const goodness = polarity === "higher" ? from : 1 - from;
  return goodness >= 2 / 3 ? "good" : goodness > 1 / 3 ? "middling" : "bad";
}

/** What a Goal tile shows, from the Rating's Scale, its Polarity and its points (oldest first). Not applicable (null or the reserved -1)
 * is left out, so a period with none is a gap, never a Step. `trend` is the last `periods` Steps' tones, oldest first. */
export function goalTileFacts(metric: { scale?: unknown; polarity: string }, points: readonly { period: string; value: number }[], periods = 6): {
  label: string | null; tone: GoalTone; trend: { period: string; label: string; tone: GoalTone }[];
} {
  const steps = numberedOf(metric.scale);
  const own = ratingPointsForDisplay(points).filter((p) => steps.some((s) => s.value === p.value)); // anything but a numbered Step is Not applicable
  const view = (p: { period: string; value: number }) => ({ period: p.period, label: steps.find((s) => s.value === p.value)?.label ?? String(p.value), tone: stepTone(steps, p.value, metric.polarity) });
  const last = own.at(-1);
  return { label: last ? view(last).label : null, tone: last ? view(last).tone : "neutral", trend: own.slice(-periods).map(view) };
}
