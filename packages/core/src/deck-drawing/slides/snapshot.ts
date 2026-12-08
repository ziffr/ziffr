// The snapshot slide of a deleted Snapshot (specs 0061 and 0069; GLOSSARY: Slide Type, Snapshot Part). A Snapshot Part
// whose numbers are there is drawn as a chart or a table (draw-deck.ts), so only this is left to say. Visibility: the
// core sends such a slide only to who may open the Snapshot's dashboard. Pure.
import type { SlideType } from "../slide-type";

/** A Snapshot Part whose Snapshot was deleted: it says so, and shows nothing of it. */
export const snapshot: SlideType = {
  id: "snapshot",
  section: "Slides",
  agenda: false,
  /** The sentence. Every slide names a source, and nothing of the Snapshot is left to name but Ziffr. */
  fill: () => ({ headline: "This Snapshot was deleted.", source: "Ziffr", cannot: "This Snapshot was deleted." }),
  /** Draws nothing under the sentence. */
  draw: () => [],
};
