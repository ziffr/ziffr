// The Themes that left the Standard Themes (GLOSSARY: Standard Theme, Starter Kit): Tokyo, Paris and Survey are kept in a
// Starter Kit file for the Marketplace. It passes the Pack checks, each Theme reads well, and it does not come with the app.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkPack } from "@ziffr/pack";
import { INCLUDED_PACK_FILES } from "./included-packs.generated";
import { themeFromFile } from "./theme-file";
import { cleanTokens } from "./theme-tokens";

const text = readFileSync(new URL("../../../packs/marketplace-drafts/tokyo-paris-survey-themes.pack.json", import.meta.url), "utf8");

describe("the Tokyo, Paris and Survey Starter Kit", () => {
  it("is a valid Starter Kit of three Themes that are stored as written", () => {
    const res = checkPack(text);
    expect(res.ok ? [] : res.problems).toEqual([]);
    if (!res.ok) return;
    const themes = res.pack.contents.themes!.map((t) => themeFromFile(t.theme));
    expect(themes.map((t) => t.name)).toEqual(["Tokyo", "Paris", "Survey"]);
    for (const t of themes) expect(cleanTokens(t.tokens), t.name).toEqual(t.tokens);
  });

  it("is not bundled into the app", () => {
    expect(INCLUDED_PACK_FILES.map(([name]) => name)).not.toContain("tokyo-paris-survey-themes");
  });
});
