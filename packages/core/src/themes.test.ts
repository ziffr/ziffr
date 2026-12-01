import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { isDark, slideDesign, themeFor, themeVars } from "./themes";
import type { Theme, ThemeTokens } from "./types";

const tokens: ThemeTokens = {
  canvas: "#F0EBE7", surface: "#FDFBF8", ink: "#221B19", muted: "#615955", rule: "#D9D3CF", accent: "#BB3D31",
  data: ["#312926"], good: "#21763C", bad: "#BE2323", band: "#E8E1DD",
  fontHeading: "inter", fontBody: "inter", fontFigures: "geist-mono", radius: 8, cards: "paper",
};
const slides = { background_image: null, logo: null, logo_ratio: 3, logo_position: "top-right" as const, logo_width: 140, footer: "Northwind", show_slide_number: true, title_size: 56, body_size: 24 };
const coral: Theme = { id: 1, owner_id: "sara", name: "Coral", tokens, slides, is_default: true, updated_at: "" };
const night: Theme = { ...coral, id: 2, name: "Night", is_default: false, tokens: { ...tokens, surface: "#171A21", ink: "#F1F3F7" } };

describe("themes", () => {
  it("uses a dashboard's own theme, else the team default", () => {
    expect(themeFor([coral, night], 2)?.name).toBe("Night");
    expect(themeFor([coral, night], null)?.name).toBe("Coral");
    expect(themeFor([coral, night], 99)?.name).toBe("Coral");
  });
  it("draws slides in the theme's colours, with the deck's own footer if it has one", () => {
    expect(slideDesign(coral, "Board only")).toMatchObject({ footer: "Board only", background_color: "#FDFBF8", text_color: "#221B19" });
    expect(slideDesign(coral)?.footer).toBe("Northwind");
  });
  it("knows dark from light and sets the content's tokens", () => {
    expect(isDark(night.tokens)).toBe(true);
    expect(isDark(tokens)).toBe(false);
    expect(themeVars(tokens)["--ring"]).toBe("#BB3D31");
  });
  it("writes every colour name the app's stylesheet defines, so nothing in a themed area keeps Ziffr's colour (spec 0079)", () => {
    const css = readFileSync(createRequire(import.meta.url).resolve("@ziffr/design-tokens/tokens.css"), "utf8");
    const light = css.slice(css.indexOf(":root {\n  color-scheme: light;"), css.indexOf(':root[data-appearance="dark"]'));
    const names = [...light.matchAll(/(--[a-z0-9-]+):\s*#[0-9a-f]{6};/g)].map((m) => m[1]!);
    expect(names).toContain("--popover");
    expect(names.filter((n) => !themeVars(tokens)[n])).toEqual([]);
  });
  it("fills the data colours a Theme does not name, and takes the card edge away only for plain cards", () => {
    expect(themeVars(tokens)["--chart-1"]).toBe("#312926");
    expect(themeVars(tokens)["--chart-5"]).toBe("#BB3D31");
    expect(themeVars({ ...tokens, data: ["#111111", "#222222", "#333333", "#444444", "#555555"] })["--chart-5"]).toBe("#555555");
    expect(themeVars(tokens)["--card-edge"]).toBeUndefined();
    expect(themeVars({ ...tokens, cards: "plain" })["--card-edge"]).toBe("none");
  });
});
