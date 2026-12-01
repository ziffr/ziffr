import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { drawDeck, type SlideDrawing } from "@ziffr/core/deck-drawing/draw-deck";
import { createPen } from "@ziffr/core/deck-drawing/objects";

import { DECK, slideOf, THEMES } from "./check/samples";
import { slideFontsHrefs, slideFontStack } from "./fonts";
import { SlideView } from "./slide-view";

const typed = '<img src=x onerror=alert(1)> "quoted" & more';

const render = (more: SlideDrawing["objects"] = []) => {
  const drawing = drawDeck({ ...DECK, name: typed, design: "column", emphasis: "strong", theme: THEMES["ziffr-light"]!, slides: [slideOf("cover")] });
  const slide = drawing.slides[0]!;
  return renderToStaticMarkup(<SlideView slide={{ ...slide, objects: [...slide.objects, ...more] }} look={drawing.look} />);
};

describe("a slide on screen", () => {
  it("writes typed words as text, never as markup", () => {
    const html = render();
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img");
  });

  it("says what it is to those who cannot see it: a slide, its name, its heading", () => {
    const html = render();
    expect(html).toContain('aria-roledescription="slide"');
    expect(html).toContain('role="heading"');
  });

  it("scales by its width through a registered length, which WebKit needs", () => {
    const html = render();
    expect(html).toContain("--slide-width:100cqw;transform:scale(tan(atan2(var(--slide-width), 1280px)))");
    const css = readFileSync(join(__dirname, "../../app/globals.css"), "utf8");
    expect(css).toMatch(/@property --slide-width \{ syntax: "<length>";/);
  });

  it("draws a picture only from a data address", () => {
    const pen = createPen();
    const box = { x: 0, y: 0, w: 10, h: 10 };
    const pictures = (src: string) => render([{ ...pen.picture(box, src, "Added"), id: "added" }]).includes('alt="Added"');
    expect(pictures("data:image/png;base64,AA==")).toBe(true);
    for (const src of ["https://example.com/a.png", "javascript:alert(1)", "data:text/html;base64,AA=="]) expect(pictures(src)).toBe(false);
  });

  it("is always as designed: its colours come from the drawing", () => {
    // The one variable a slide may use is its own width, which it sets itself: no colour and no font comes from the page.
    expect(render().replace("var(--slide-width)", "")).not.toMatch(/light-dark|var\(--/);
  });
});

describe("a slide's fonts", () => {
  it("ask for the font with Arial's widths before Arial, and load it", () => {
    expect(slideFontStack("arial")).toBe('"Arimo", "Arial", sans-serif');
    expect(slideFontStack("source-serif")).toBe('"Source Serif 4", serif');
    expect(slideFontStack("geist-mono")).toBe('"Geist Mono", monospace');
    expect(slideFontsHrefs({ head: "georgia", body: "ibm-plex-sans" })).toEqual(["https://fonts.googleapis.com/css2?family=Gelasio:wght@400;700&family=IBM+Plex+Sans:wght@400;700&display=swap"]);
  });

  it("load a font Ziffr serves from Ziffr, and nothing from elsewhere for it", () => {
    expect(slideFontStack("bricolage-condensed")).toBe('"Bricolage Grotesque Condensed", sans-serif');
    expect(slideFontsHrefs({ head: "bricolage-condensed", body: "newsreader" })).toEqual(["/fonts/bricolage-condensed/font.css", "/fonts/newsreader/font.css"]);
    expect(slideFontsHrefs({ head: "geologica", body: "inter" })).toEqual(["https://fonts.googleapis.com/css2?family=Inter:wght@400;700&display=swap", "/fonts/geologica/font.css"]);
  });
});
