// The name of a downloaded deck's file (spec 0069; GLOSSARY: Deck).
import { describe, expect, it } from "vitest";

import { deckFileName, deckPdfName, downloadedWords } from "./file-name";

describe("the name of a deck's file", () => {
  it("names a PDF made on the server the same way", () => {
    expect(deckPdfName("Board: Q3/2026")).toBe("Board Q3 2026.pdf");
    expect(deckPdfName("  ")).toBe("Deck.pdf");
  });

  it("is the deck's name, and says which file is the one for Google Slides or the plain one", () => {
    expect(deckFileName("Monthly review", "powerpoint")).toBe("Monthly review.pptx");
    expect(deckFileName("Monthly review", "google")).toBe("Monthly review (Google Slides).pptx");
    expect(deckFileName("Monthly review", "plain")).toBe("Monthly review (Plain).pptx");
  });

  it("holds no format character, so it reads the way it is saved", () => {
    // Right-to-left override, zero-width space, byte order mark, soft hyphen and a tag character.
    expect(deckFileName("Re‮view​ 20﻿26­\u{E0041}", "powerpoint")).toBe("Review 2026.pptx");
  });

  it("holds nothing a file system refuses, and is never empty or long", () => {
    expect(deckFileName('a/b\\c:d*e?f"g<h>i|j\nk', "powerpoint")).toBe("a b c d e f g h i j k.pptx");
    expect(deckFileName(" ​/ ", "powerpoint")).toBe("Deck.pptx");
    expect(deckFileName("x".repeat(300), "powerpoint")).toBe(`${"x".repeat(100)}.pptx`);
  });
});

describe("downloadedWords", () => {
  it("says which of the files was saved", () => {
    expect(downloadedWords("powerpoint")).toBe("PowerPoint file downloaded");
    expect(downloadedWords("google")).toBe("Google Slides file downloaded");
    expect(downloadedWords("plain")).toBe("Plain file downloaded");
  });
});
