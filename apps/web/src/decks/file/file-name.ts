// The name a downloaded deck's file is saved under (spec 0069; GLOSSARY: Deck).
import type { DeckFileKind } from "./write-deck-file";

/** Each kind's words once saved, and what its file's name ends with: all are .pptx files, so both say which it was. */
const SAVED: Record<DeckFileKind, { words: string; ending: string }> = {
  powerpoint: { words: "PowerPoint file downloaded", ending: "" },
  google: { words: "Google Slides file downloaded", ending: " (Google Slides)" },
  plain: { words: "Plain file downloaded", ending: " (Plain)" },
};

/** What the person is told once the file is saved. */
export function downloadedWords(kind: DeckFileKind): string {
  return SAVED[kind].words;
}

/** A file name made of a deck's name, which a person typed: without format characters (some turn the reading direction,
 * so that a name seems to end in something else, others cannot be seen) and without what a file system refuses. */
export function deckFileName(deck: string, kind: DeckFileKind): string {
  return `${plainName(deck)}${SAVED[kind].ending}.pptx`;
}

/** The name of a deck's PDF file made on the server (ticket #2732), with the same characters left out. */
export const deckPdfName = (deck: string): string => `${plainName(deck)}.pdf`;

function plainName(deck: string): string {
  const plain = deck
    .replace(/\p{Cf}+/gu, "")
    .replace(/[\\/:*?"<>|\p{Cc}]+/gu, " ")
    .trim()
    .slice(0, 100);
  return plain || "Deck";
}
