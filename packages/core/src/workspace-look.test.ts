// The team default Font Set outside the app (GLOSSARY: Theme, Font Set; spec 0078), without a database.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { emailHtml } from "./branded-email";
import { FONT_SETS } from "./font-sets";
import { lookTheme, themeLook } from "./theme-look";
import { fontHrefs, FONTS } from "./themes";
import { STARTER_THEME } from "./standard-themes";
import { workspaceLook } from "./workspace-look";

const stored = vi.hoisted(() => ({ workspace: {} as Record<string, unknown>, themes: [] as unknown[] }));
vi.mock("./db", () => ({
  db: () => ({
    from: (table: string) => ({
      select: () => ({
        eq: () => (table === "themes" ? Promise.resolve({ data: stored.themes }) : { limit: () => ({ maybeSingle: () => Promise.resolve({ data: stored.workspace }) }) }),
      }),
    }),
  }),
}));

// A Theme whose fonts differ from those of every Font Set, so any change shows.
const own = { ...STARTER_THEME, tokens: { ...STARTER_THEME.tokens, fontHeading: "geologica", fontBody: "newsreader", fontFigures: "geist-mono" } as const };
const content = { text: "Please report it." };
const cases = [
  ["a default Theme", [{ id: 1, tokens: own.tokens, slides: own.slides, is_default: true }], own],
  ["no Theme", [], STARTER_THEME],
] as const;

describe.each(cases)("the look outside the app, with %s", (_name, themes, drawn) => {
  beforeEach(() => { stored.themes = [...themes]; });

  it.each([["nothing", null], ["no column", undefined], ["an empty text", ""], ["a key Ziffr does not know", "retired"]])("is unchanged when the team default holds %s", async (_what, font_set) => {
    stored.workspace = { name: "Acme", font_set };
    const look = await workspaceLook("w");
    const before = themeLook(drawn, "Acme");
    expect(look).toEqual(before);
    expect(emailHtml(look, content)).toBe(emailHtml(before, content));
  });

  it.each(FONT_SETS.map((s) => [s.key, s] as const))("takes the headline and text fonts of the team default %s, and nothing else", async (key, set) => {
    stored.workspace = { name: "Acme", font_set: key };
    const look = await workspaceLook("w");
    expect(look).toEqual({ ...themeLook(drawn, "Acme"), fontHeading: set.heading, fontBody: set.body });
    // A page painted from the look (the form link) asks for no font file but these.
    const wanted = [set.heading, set.body].map((f) => (FONTS[f] as { href?: string }).href).filter(Boolean);
    expect(new Set(fontHrefs(lookTheme(look).tokens))).toEqual(new Set(wanted));
  });
});
