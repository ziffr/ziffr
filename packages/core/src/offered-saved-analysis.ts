// Saved Analyses and Findings over Offered Metrics (GLOSSARY: Offered Metric, Offer, Analysis, Takeaway, Finding, Snapshot; spec 0100
// decisions 13 and 14, ticket 7). Two small pieces of pure policy, no reads:
//
//   - THE ONE REDUCED RESULT. `reduceSlots` is the ONLY function that lets an analysis run on fewer inputs than were picked, and only for
//     a person for themselves (a non-Guest member of the target, never a key) who has the dropped ones on their own canvas as offered rows.
//     It drops what is no longer served, says "n of m inputs used" with no name, and gives up ("Not available") below the Method's minimum.
//     Everyone else (a Guest, a View Link, a Deck share, a key, a sent message, an Alert) never reaches it: their run is refused as a whole,
//     because leaving one input out would change a median and name the input by its absence. `offered-saved-analysis.guard.test.ts` lists
//     who may call it.
//   - THE FINDING REFUSAL. A Finding (a kept Takeaway with a Thread and its own audience) over an offered input is not kept in version 1:
//     it would be a second copy store with its own audience and erase-person duty. `assertFindingKeepable` says so in words.
// Nothing here names a Metric, a Workspace or an id.
import { Refused } from "./actor";
import type { SlotDef } from "./method-picker";

/** The words under a result that was worked out from fewer inputs than were picked; they name no input. */
export const inputsUsedNote = (used: number, picked: number): string => `${used} of ${picked} inputs used. The others are no longer available.`;

/** Said at "Keep as a Finding" over a result that reads an Offered Metric (spec 0100 decision 14). */
export const FINDING_OFFERED_REFUSED = "This uses numbers offered by another Workspace, so it can't be kept as a Finding. Pin the analysis as a Widget instead, or run it again here.";

/** What a saved or pinned analysis says when too few inputs remain: the same words for a withdrawn Offer, a deleted Metric and one never served (spec 0100 decision 14). */
export const NOT_AVAILABLE_SAVED = "Not available";

/** The words that say a result cannot be kept as a Finding, or null: it applies when any input is an Offered Metric. */
export const findingRefusal = (inputs: { offered: boolean }[]): string | null => (inputs.some((i) => i.offered) ? FINDING_OFFERED_REFUSED : null);

/** Refuses, in words, to keep a result as a Finding when any of its inputs is an Offered Metric; every store of a kept Takeaway calls it first. */
export function assertFindingKeepable(inputs: { offered: boolean }[]): void {
  const refusal = findingRefusal(inputs);
  if (refusal) throw new Refused(refusal);
}

/** The slots of a saved analysis without the inputs that are gone (`dropped`), or null when too little remains: a single-input slot
 * that lost its Metric, a many-slot below its minimum, or nothing left to run. Pure; the caller decides who may call it (see the head). */
export function reduceSlots(slots: readonly SlotDef[], ids: Record<string, number[]>, dropped: ReadonlySet<number>): Record<string, number[]> | null {
  const out: Record<string, number[]> = {};
  for (const slot of slots) {
    const kept = (ids[slot.id] ?? []).filter((i) => !dropped.has(i));
    if (slot.many ? kept.length < slot.many.min : !kept.length && !slot.optional) return null;
    out[slot.id] = kept;
  }
  return out;
}
