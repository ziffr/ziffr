// The Font Sets list and which fonts are drawn (GLOSSARY: Font Set; spec 0078).
import { describe, expect, it } from "vitest";
import { FONT_IDS } from "@ziffr/pack/kinds";
import { FONT_WIDTHS } from "./deck-drawing/font-widths.generated";
import { FONT_SETS, fontSet, withFontSet } from "./font-sets";
import { FONTS } from "./themes";
import type { ThemeTokens } from "./types";

const theme = { accent: "#112233", fontHeading: "general-sans", fontBody: "source-serif", fontFigures: "ibm-plex-mono" } as ThemeTokens;
const fonts = (t: ThemeTokens) => [t.fontHeading, t.fontBody, t.fontFigures];

describe("the Font Sets", () => {
  it("have keys of their own and name only fonts a Theme can be given today", () => {
    expect(new Set(FONT_SETS.map((s) => s.key)).size).toBe(FONT_SETS.length);
    for (const s of FONT_SETS) {
      for (const id of [s.heading, s.body, s.figures]) {
        expect(FONT_IDS, `${s.key}: ${id}`).toContain(id);
        expect(Object.keys(FONTS), `${s.key}: ${id}`).toContain(id);
      }
    }
  });

  it("can all be measured by a made deck: headline and text fonts have a width table", () => {
    for (const s of FONT_SETS) for (const id of [s.heading, s.body]) expect(Object.keys(FONT_WIDTHS), `${s.key}: ${id}`).toContain(id);
  });

  it("are found by their key only", () => {
    expect(fontSet("editorial")?.heading).toBe("playfair");
    for (const key of ["surveys", "Editorial", "", "toString", "__proto__", null, undefined, 1, ["plex"]]) expect(fontSet(key), String(key)).toBeUndefined();
  });
});

describe("the fonts drawn", () => {
  it("are the own pick, then the team default, then the Theme's", () => {
    expect(fonts(withFontSet(theme, "editorial", "inter"))).toEqual(["playfair", "source-serif", "source-serif"]);
    expect(fonts(withFontSet(theme, null, "inter"))).toEqual(["inter", "inter", "geist-mono"]);
    expect(withFontSet(theme, null, null)).toBe(theme);
    expect(withFontSet(theme, undefined, undefined)).toBe(theme);
  });

  it("pass over a stored key Ziffr does not know", () => {
    expect(fonts(withFontSet(theme, "gone", "office"))).toEqual(["arial", "arial", "arial"]);
    expect(withFontSet(theme, "gone", 'plex"; }')).toBe(theme);
  });

  it("change nothing else of the Theme, and not the tokens given", () => {
    const before = structuredClone(theme);
    expect(withFontSet(theme, "plex", null).accent).toBe("#112233");
    expect(theme).toEqual(before);
  });
});
