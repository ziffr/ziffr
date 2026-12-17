// One-line meanings of the Steps of the preset Scales (GLOSSARY: Scale, Step; spec 0122): code constants keyed by preset id and Step number,
// so no column holds them. A custom Scale has none and shows its labels. They read as "higher is better" (the way a Scale is made), so
// scale-view.ts uses them for that Polarity only. Pure; browsers import it.
import type { ScalePresetId } from "./rating-presets";

/** What a preset says of its Steps: a meaning per Step number, and where the Scale is long, only the words at its two ends. */
export type PresetMeanings = { steps?: Record<number, string>; ends?: { worst: string; best: string } };

/** The meanings shipped for each preset Scale (1 to 10 names only its two ends). */
export const PRESET_MEANINGS: Record<ScalePresetId, PresetMeanings> = {
  "1-10": { ends: { worst: "Not at all", best: "Completely" } },
  "1-5": { steps: { 1: "Very poor: far from where we need to be", 2: "Poor: clearly below what we need", 3: "Fair: acceptable, with room to improve", 4: "Good: where we want to be", 5: "Excellent: better than we hoped" } },
  "1-4": { steps: { 1: "Poor: well below what we need", 2: "Fair: below where we want to be", 3: "Good: where we want to be", 4: "Excellent: better than we hoped" } },
  "1-4-status": { steps: { 1: "Will miss the goal unless something changes", 2: "Could slip; needs attention soon", 3: "Going as planned", 4: "Goal reached" } },
  "yes-maybe-no": { steps: { 1: "Not the case", 2: "Partly, or too early to say", 3: "The case" } },
  "yes-no": { steps: { 1: "Not the case", 2: "The case" } },
};
