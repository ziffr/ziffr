// The fonts Ziffr serves itself (GLOSSARY: Theme): which files may name them. A Theme file /1 and /2 are published, so
// they keep their ten fonts; a Workspace Export keeps every Theme. A Theme file is untrusted input.
import { describe, expect, it } from "vitest";
import { FONT_IDS, THEME_FILE_FONT_IDS } from "@ziffr/pack/kinds";
import { exportDocumentProblem } from "@ziffr/pack/workspace-export";
import { STANDARD_THEMES } from "./standard-themes";
import { checkThemeFile, themeFileFontProblem, themeToFile } from "./theme-file";
import { cleanTokens } from "./theme-tokens";
import { FONTS, fontHrefs } from "./themes";

const NEWER = ["geologica", "geologica-sharp", "bricolage-grotesque", "bricolage-condensed", "newsreader"] as const;
const base = STANDARD_THEMES[0];
const SLOTS = ["fontHeading", "fontBody", "fontFigures"] as const;

describe("the five newer fonts", () => {
  it("are the Theme editor's to choose and the server keeps them", () => {
    expect([...FONT_IDS]).toEqual([...THEME_FILE_FONT_IDS, ...NEWER]);
    for (const id of NEWER) {
      expect(FONTS[id].href).toBe(`/fonts/${id}/font.css`);
      expect(cleanTokens({ ...base.tokens, fontBody: id })?.fontBody).toBe(id);
    }
  });

  it("load only for a Theme that names them", () => {
    for (const t of STANDARD_THEMES) expect(fontHrefs(t.tokens).filter((h) => h.startsWith("/fonts/")), t.key).toEqual([]);
    const one = { ...base.tokens, fontHeading: "arial", fontBody: "newsreader", fontFigures: "arial" } as const;
    expect(fontHrefs(one)).toEqual(["/fonts/newsreader/font.css"]);
  });
});

describe("a Theme file and a newer font", () => {
  it("formats /1 and /2 keep the ten fonts they were published with, and refuse the others", () => {
    expect([...THEME_FILE_FONT_IDS]).toEqual(["general-sans", "inter", "ibm-plex-sans", "libre-franklin", "source-serif", "playfair", "georgia", "arial", "geist-mono", "ibm-plex-mono"]);
    for (const format of ["ziffr.theme/1", "ziffr.theme/2"]) {
      for (const id of NEWER) {
        const file = { ...themeToFile(base.name, base.tokens, base.slides), format, fonts: { heading: id, body: "arial", figures: "arial" } };
        const res = checkThemeFile(JSON.stringify(file));
        expect(res.ok ? [] : res.problems.map((p) => p.path), `${format} ${id}`).toContain("fonts.heading");
      }
    }
  });

  it("says why a Theme that uses one cannot be a file, in whichever of the three places", () => {
    for (const t of STANDARD_THEMES) expect(themeFileFontProblem(t.tokens), t.key).toBeNull();
    for (const slot of SLOTS) {
      expect(themeFileFontProblem({ ...base.tokens, [slot]: "bricolage-condensed" })).toBe("A Theme file cannot hold the font Bricolage Grotesque Condensed yet. Choose another font to put this Theme in a file.");
    }
    // A name every object inherits is not a font: it is left to the check of the file's shape.
    for (const name of ["constructor", "toString"]) expect(themeFileFontProblem({ ...base.tokens, fontBody: name as never })).toBeNull();
  });
});

describe("a Workspace Export and a newer font", () => {
  it("keeps the Theme", () => {
    for (const id of NEWER) {
      const file = themeToFile("Ours", { ...base.tokens, fontHeading: id, fontBody: id, fontFigures: id }, base.slides);
      expect(exportDocumentProblem("theme", file), id).toBeNull();
    }
  });

  it("still takes only a font Ziffr ships", () => {
    const file = themeToFile("Ours", base.tokens, base.slides);
    for (const bad of ["comic-sans", "Newsreader", "../newsreader", "/fonts/newsreader/font.css", "https://example.com/a.css", "__proto__", "", 7, null, ["newsreader"]]) {
      expect(exportDocumentProblem("theme", { ...file, fonts: { ...file.fonts, body: bad } }), JSON.stringify(bad)).toContain("fonts.body");
    }
  });
});
