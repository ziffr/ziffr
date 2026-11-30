// The name a downloaded deck's file is saved under (spec 0069; GLOSSARY: Deck).
import type { DeckFileKind } from "./write-deck-file";

/** A file name made of a deck's name, which a person typed: without format characters (some turn the reading direction,
 * so that a name seems to end in something else, others cannot be seen) and without what a file system refuses. */
export function deckFileName(deck: string, kind: DeckFileKind): string {
  const plain = deck
    .replace(/\p{Cf}+/gu, "")
    .replace(/[\\/:*?"<>|\p{Cc}]+/gu, " ")
    .trim()
    .slice(0, 100);
  return `${plain || "Deck"}${kind === "google" ? " (Google Slides)" : ""}.pptx`;
}
