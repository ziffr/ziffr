// The Font Sets list and which fonts are drawn (GLOSSARY: Font Set; spec 0078).
import { describe, expect, it } from "vitest";
import { FONT_IDS } from "@ziffr/pack/kinds";
import { FONT_WIDTHS } from "./deck-drawing/font-widths.generated";
import { FONT_SETS, fontSet, inFontSet, inFontSetAlone, themeDrawn, themeFontNames, withFontSet } from "./font-sets";
import { themeLook } from "./theme-look";
import { fontHrefs, FONTS } from "./themes";
import type { Theme, ThemeTokens } from "./types";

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

  it("dress the Theme an object uses, which stays the same object where no set applies", () => {
    const themes = [{ id: 1, name: "Own", tokens: theme, is_default: false }, { id: 2, name: "Team", tokens: theme, is_default: true }] as Theme[];
    expect(themeDrawn({ themes }, { theme_id: 1 })).toBe(themes[0]);
    expect(themeDrawn({ themes }, { theme_id: null, font_set: "gone" })).toBe(themes[1]);
    expect(themeDrawn({ themes }, { theme_id: 1, font_set: "editorial" })).toMatchObject({ id: 1, tokens: { fontHeading: "playfair", accent: "#112233" } });
    expect(themeDrawn({ themes, teamFontSet: "office" }, { theme_id: null, font_set: null })).toMatchObject({ id: 2, tokens: { fontBody: "arial" } });
    expect(themeDrawn({ themes: [] }, { theme_id: 1, font_set: "plex" })).toBeUndefined();
    // The stylesheets loaded are those of the fonts drawn.
    expect(fontHrefs(themeDrawn({ themes }, { theme_id: 1, font_set: "office" })!.tokens)).toEqual([]);
  });

  it("replace those of every Theme sent outside, and name no pick", () => {
    const data = { themes: [{ id: 1, tokens: theme }, { id: 2, tokens: { ...theme, fontHeading: "playfair" } }] as Theme[] };
    expect(inFontSet(data, null, "gone")).toBe(data);
    const drawn = inFontSet(data, "gone", "office");
    expect(drawn.themes.map((t) => fonts(t.tokens))).toEqual([["arial", "arial", "arial"], ["arial", "arial", "arial"]]);
    expect(Object.keys(drawn)).toEqual(["themes"]);
    // The View Link page makes the look of its frame from these Themes, so it is in the same fonts.
    expect(themeLook(drawn.themes[0], "Acme")).toMatchObject({ fontHeading: "arial", fontBody: "arial" });
    expect(inFontSet(data, "classic", "office").themes[0].tokens).toMatchObject({ fontHeading: "georgia", accent: "#112233" });
    expect(data.themes[0].tokens).toBe(theme);
  });

  it("name no pick to someone who only reads a deck, whether or not a set applies", () => {
    const data = { themes: [{ id: 1, tokens: theme } as Theme], teamFontSet: "editorial", other: 1 };
    expect(inFontSetAlone(data, "classic").themes.map((t) => fonts(t.tokens))).toEqual([["georgia", "arial", "arial"]]);
    expect(inFontSetAlone(data, null).themes.map((t) => fonts(t.tokens))).toEqual([["playfair", "source-serif", "source-serif"]]);
    for (const sent of [inFontSetAlone(data, null), inFontSetAlone({ ...data, teamFontSet: "retired" }, null)]) expect(sent).not.toHaveProperty("teamFontSet");
    expect(inFontSetAlone(data, null).other).toBe(1);
  });

  it("are named for the picker's first entry, each font once", () => {
    expect(themeFontNames({ fontHeading: "playfair", fontBody: "source-serif" })).toBe("Playfair Display and Source Serif");
    expect(themeFontNames({ fontHeading: "inter", fontBody: "inter" })).toBe("Inter");
  });

  it("change nothing else of the Theme, and not the tokens given", () => {
    const before = structuredClone(theme);
    expect(withFontSet(theme, "plex", null).accent).toBe("#112233");
    expect(theme).toEqual(before);
  });
});
