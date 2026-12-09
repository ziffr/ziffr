// The small picture on a deck's card (GLOSSARY: Deck, Slide): the cover alone, drawn with no data, and never an error.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { DeckCover } from "@ziffr/core/deck-read";

import { DECK, slideOf, THEMES } from "./check/samples";
import { drawDeckCover } from "./made-drawing";
import { SlideView } from "./slide-view";

const theme = THEMES["ziffr-light"]!.tokens ? { tokens: THEMES["ziffr-light"]!.tokens, slides: THEMES["ziffr-light"]!.slides } : undefined!;
const cover = (name: string): DeckCover => ({
  name, footer: null, theme,
  description: { design: "column", emphasis: "strong", slides: [{ ...slideOf("cover"), metrics: [] }] } as unknown as DeckCover["description"],
});

describe("a deck's cover picture", () => {
  it("draws the deck's name on the cover and nothing else", () => {
    const drawing = drawDeckCover(cover("Weekly service review"), "2026-12-09")!;
    expect(drawing.slides).toHaveLength(1);
    const html = renderToStaticMarkup(<SlideView slide={drawing.slides[0]!} look={drawing.look} />);
    expect(html).toContain("Weekly service review");
  });

  it("gives null, not an error, when the drawing fails", () => {
    expect(drawDeckCover({ ...cover("x"), description: null as never }, "2026-12-09")).toBeNull();
    expect(DECK).toBeDefined();
  });
});
