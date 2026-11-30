// The Theme outside the app (GLOSSARY: Theme; ticket #542): what of a Workspace's default Theme leaves Ziffr in emails,
// on the form link and View Link pages and in chat messages: its name, logo, footer, accent, colours and fonts, and
// nothing else. Every colour is checked for contrast here (WCAG AA), so a brand colour that is too light to read is
// replaced by a readable shade of it. Never Appearance, which is only for Ziffr's own screens. Pure.
import { cleanLogo } from "@ziffr/pack/logo";
import { contrastRatio, readableOn } from "@ziffr/pack/theme-dark";
import { currentFont, fontOf, HEX } from "./themes";
import type { FontId, Theme } from "./types";

/** The part of a Theme that may leave the app (AGENTS.md rule 3: only what is needed), with the Workspace's name. */
export type ThemeLook = {
  name: string;
  /** The logo as an inline picture the Theme checks already hold to a type and size, or null. */
  logo: string | null;
  logoRatio: number;
  logoWidth: number;
  footer: string;
  canvas: string;
  surface: string;
  ink: string;
  muted: string;
  rule: string;
  /** The accent, in a shade that reads on the surface (4.5 : 1), whatever the Theme's own accent is. */
  accent: string;
  fontHeading: FontId;
  fontBody: FontId;
};

// The logo checks live in @ziffr/pack (MIT), so `npx @ziffr/pack check` and the server run one copy (spec 0039).
export { cleanLogo, LOGO_MAX_BYTES, LOGO_MAX_PIXELS, logoOk, svgIsPlain } from "@ziffr/pack/logo";
// So do the contrast functions: a Theme file's dark colours are held to them (spec 0074).
export { contrastRatio, readableOn };

/** Black or white, whichever reads better on a fill of this colour (the text of a button in the accent). */
export const onFill = (fill: string): string => (contrastRatio("#FFFFFF", fill) >= contrastRatio("#000000", fill) ? "#FFFFFF" : "#000000");

/** What leaves for a Theme and the Workspace's name. The name goes on one line, at most 80 characters. */
export function themeLook(theme: Pick<Theme, "tokens" | "slides"> | undefined, workspaceName: string): ThemeLook {
  const t = theme?.tokens;
  const ok = (c: string | undefined, d: string) => (typeof c === "string" && HEX.test(c) ? c.toUpperCase() : d);
  const surface = ok(t?.surface, "#FFFFFF");
  const ink = readableOn(ok(t?.ink, "#14161A"), surface, 7);
  const font = (f: FontId | undefined): FontId => (f && fontOf(f) ? currentFont(f) : "arial");
  const logo = theme?.slides?.logo ?? null;
  return {
    name: String(workspaceName ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Ziffr",
    logo: cleanLogo(logo),
    logoRatio: Number(theme?.slides?.logo_ratio) > 0 ? Math.min(20, Number(theme?.slides?.logo_ratio)) : 3,
    logoWidth: Math.min(400, Math.max(40, Math.round(Number(theme?.slides?.logo_width) || 140))),
    footer: String(theme?.slides?.footer ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").trim().slice(0, 120),
    canvas: ok(t?.canvas, "#F3F4F6"), surface, ink,
    muted: readableOn(ok(t?.muted, "#565C66"), surface),
    rule: ok(t?.rule, "#D8DBE0"),
    accent: readableOn(ok(t?.accent, "#2F5BEA"), surface),
    fontHeading: font(t?.fontHeading), fontBody: font(t?.fontBody),
  };
}

/** A look as a Theme, so a page that has only the look (the form link) can be painted by the same ThemeScope: its
 * colours and fonts as given, the rest neutral. The id is 0: it names no stored Theme. */
export function lookTheme(look: ThemeLook): Theme {
  return {
    id: 0, owner_id: "", name: look.name, is_default: true, updated_at: "",
    tokens: { canvas: look.canvas, surface: look.surface, ink: look.ink, muted: look.muted, rule: look.rule, accent: look.accent, data: [look.accent, look.muted, look.rule, look.ink], good: "#0B7A55", bad: "#C8401E", band: look.rule, fontHeading: look.fontHeading, fontBody: look.fontBody, fontFigures: look.fontBody, radius: 10, cards: "flat" },
    slides: { background_image: null, logo: look.logo, logo_ratio: look.logoRatio, logo_position: "top-left", logo_width: look.logoWidth, footer: look.footer, show_slide_number: false, title_size: 56, body_size: 24 },
  };
}
