// The Themes Starter Kit (GLOSSARY: Starter Kit, Theme), a file for the Marketplace. It passes the Pack checks, each
// Theme is stored as written, and it does not come with the app. How each Theme reads is checked in standard-themes.test.ts.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkPack } from "@ziffr/pack";
import { INCLUDED_PACK_FILES } from "./included-packs.generated";
import { themeFromFile } from "./theme-file";
import { cleanSlides, cleanTokens } from "./theme-tokens";

const text = readFileSync(new URL("../../../packs/marketplace-themes/themes.pack.json", import.meta.url), "utf8");
const NAMES = ["Tokyo", "Paris", "Survey", "Graphite", "Forest", "Sand", "Terracotta", "Plum", "Night Signal", "Citrus", "Full Contrast"];

describe("the Themes Starter Kit", () => {
  it("is a valid Starter Kit of eleven Themes that are stored as written", () => {
    const res = checkPack(text);
    expect(res.ok ? [] : res.problems).toEqual([]);
    if (!res.ok) return;
    const themes = res.pack.contents.themes!.map((t) => themeFromFile(t.theme));
    expect(themes.map((t) => t.name)).toEqual(NAMES);
    for (const t of themes) {
      expect(cleanTokens(t.tokens), t.name).toEqual(t.tokens);
      expect(cleanSlides(t.slides), t.name).toEqual(t.slides);
    }
  });

  it("is not bundled into the app", () => {
    expect(INCLUDED_PACK_FILES.map(([name]) => name)).not.toContain("themes");
  });
});
