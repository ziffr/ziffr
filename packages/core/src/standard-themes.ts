// The standard Themes (GLOSSARY: Standard Theme, Theme): eight looks Ziffr delivers, so a Workspace has a good one from
// the first day. They are code, not rows: a Workspace gets a copy as an ordinary Theme only when an Owner or Admin adds
// one (addStandardTheme), so dashboards never change under anyone when Ziffr improves a standard Theme. Every one
// has a designed dark variant (#583; the two dark ones are dark already) and, in both variants, passes WCAG AA for text and values on cards and keeps Good and Bad apart for people with red-green colour blindness
// (standard-themes.test.ts computes both). Pure.
import ziffrDark from "@ziffr/design-tokens/themes/ziffr-dark.json";
import ziffrLight from "@ziffr/design-tokens/themes/ziffr-light.json";
import { themeFromFile, type ThemeFile } from "./theme-file";
import { withCurrentFonts } from "./themes";
import type { ThemeSlides, ThemeTokens } from "./types";

/** A standard Theme: its key, a line on what it is for, and what a Theme stores. */
export type StandardTheme = { key: string; name: string; about: string; tokens: ThemeTokens; slides: ThemeSlides };

const slides = (o: Partial<ThemeSlides> = {}): ThemeSlides => ({ background_image: null, logo: null, logo_ratio: 3, logo_position: "top-right", logo_width: 140, footer: "", show_slide_number: true, title_size: 56, body_size: 24, ...o });

/** A standard Theme read from a Theme file that @ziffr/design-tokens generates (spec 0079), so it says what the app's
 * own stylesheet says. */
const generated = (key: string, about: string, file: unknown): StandardTheme => ({ key, about, ...themeFromFile(file as ThemeFile) });

/** The standard Themes Ziffr delivers, in the order they are shown. */
export const STANDARD_THEMES: StandardTheme[] = [
  generated("ziffr-light", "Ziffr's own look: white cards on a warm stone ground, with a blue accent. The safe choice for most dashboards.", ziffrLight),
  generated("ziffr-dark", "The same look on a dark ground, for screens in dim rooms.", ziffrDark),
  {
    // Quiet navy and brick (owner choice, 2026-12): the data, good and bad colours of Ziffr's own look, on cool slate grounds.
    key: "quiet", name: "Quiet", about: "Deep slate navy, a calm forest green and a muted brick red on cool grey. For dashboards that should look serious, not playful.",
    tokens: { canvas: "#EEF0F3", surface: "#FFFFFF", ink: "#1C2430", muted: "#586270", rule: "#D5DAE0", accent: "#2F4A73", data: ["#2F4A73", "#6B7585", "#946524", "#3B7378", "#6D5A8C"], good: "#327652", bad: "#953F2C", band: "#E1E6EC", fontHeading: "ibm-plex-sans", fontBody: "ibm-plex-sans", fontFigures: "ibm-plex-sans", radius: 6, cards: "flat", dark: { canvas: "#10151B", surface: "#171E26", ink: "#E6EBF0", muted: "#A3AEBB", rule: "#2B3540", accent: "#8EA8D0", data: ["#8EA8D0", "#9AA4B2", "#D2AE6E", "#78B4B8", "#AB9CCB"], good: "#9BE5BD", bad: "#D97D72", band: "#222B35" } },
    slides: slides(),
  },
  {
    key: "tokyo", name: "Tokyo", about: "Dark, with vivid pink, sky and yellow, and figures in a monospaced face. Made for a wall display.",
    tokens: { canvas: "#0B0A1A", surface: "#14122B", ink: "#F1EEFF", muted: "#A39FCC", rule: "#2E2A5A", accent: "#FF3EA5", data: ["#FF3EA5", "#38BDF8", "#FACC15", "#A78BFA"], good: "#2EE6A6", bad: "#FF4D6D", band: "#211E45", fontHeading: "inter", fontBody: "inter", fontFigures: "geist-mono", radius: 6, cards: "flat" },
    slides: slides(),
  },
  {
    key: "paris", name: "Paris", about: "Warm paper tones, a bordeaux accent and serif headlines. For reports that are read, not glanced at.",
    tokens: { canvas: "#EFE6DA", surface: "#FBF6EE", ink: "#2B1F1A", muted: "#6B5A4E", rule: "#DACBB8", accent: "#9B2C3B", data: ["#9B2C3B", "#A06A12", "#6B7F5E", "#3F4A6B"], good: "#2F6B3A", bad: "#B3261E", band: "#EADFCF", fontHeading: "playfair", fontBody: "source-serif", fontFigures: "source-serif", radius: 4, cards: "flat", dark: { canvas: "#17110E", surface: "#211914", ink: "#F1E7DA", muted: "#B5A596", rule: "#3A2D25", accent: "#E0707F", data: ["#E0707F", "#D9A441", "#8FAE80", "#8E9BD0"], good: "#8CDB9B", bad: "#EB5545", band: "#2D221B" } },
    slides: slides({ title_size: 52 }),
  },
  {
    key: "oslo", name: "Oslo", about: "Cool, quiet and restrained: slate blues and greens, hairline cards, nothing that shouts.",
    tokens: { canvas: "#E9EEF2", surface: "#F8FAFB", ink: "#1D2A33", muted: "#526571", rule: "#CCD6DD", accent: "#2B6C8F", data: ["#2B6C8F", "#5E88A0", "#7C8F9A", "#5C7C6F"], good: "#1F7A5C", bad: "#B4412E", band: "#DCE5EA", fontHeading: "ibm-plex-sans", fontBody: "ibm-plex-sans", fontFigures: "ibm-plex-sans", radius: 6, cards: "flat", dark: { canvas: "#0D1318", surface: "#151D24", ink: "#E3EAEF", muted: "#93A5B1", rule: "#2A3843", accent: "#6FB4D6", data: ["#6FB4D6", "#8FB0C2", "#8497A3", "#7FB59F"], good: "#4CC59B", bad: "#F28B73", band: "#1F2B34" } },
    slides: slides(),
  },
  {
    key: "print", name: "Print", about: "Black on white with strong contrast and fonts PowerPoint has everywhere. For PDF, paper and projectors.",
    tokens: { canvas: "#FFFFFF", surface: "#FFFFFF", ink: "#000000", muted: "#404040", rule: "#8A8A8A", accent: "#0033CC", data: ["#000000", "#0033CC", "#6B6B6B", "#B34100"], good: "#005F9E", bad: "#C2410C", band: "#E6E6E6", fontHeading: "arial", fontBody: "arial", fontFigures: "arial", radius: 0, cards: "plain", dark: { canvas: "#000000", surface: "#000000", ink: "#FFFFFF", muted: "#BFBFBF", rule: "#8A8A8A", accent: "#6E9BFF", data: ["#FFFFFF", "#6E9BFF", "#A6A6A6", "#FF9A5C"], good: "#5CC0FF", bad: "#FF9A5C", band: "#262626" } },
    slides: slides({ body_size: 28 }),
  },
  {
    // The colours of spec 0074, "Survey as a file", as its Theme names them: canvas and cards are one ground, accent
    // and the first data colour are the design's mark. Good by day and Bad by night
    // are a little off the design's (#2C5B00, #FD9C5D): the design's pairs are too close for red-green colour blindness.
    key: "survey", name: "Survey", about: "Drafting film and graphite by day, blue-black with one lime signal by night. Light, airy type for a calm reading of the numbers.",
    tokens: { canvas: "#E9EDF0", surface: "#E9EDF0", ink: "#0E171E", muted: "#465259", rule: "#C5CCD0", accent: "#397100", data: ["#397100", "#4F606D", "#2C373F"], good: "#326829", bad: "#A02D00", band: "#D9DFE3", fontHeading: "geologica-sharp", fontBody: "geologica", fontFigures: "geologica-sharp", radius: 4, cards: "flat", dark: { canvas: "#04090C", surface: "#04090C", ink: "#EBEFF2", muted: "#8F9AA0", rule: "#20282C", accent: "#BCF053", data: ["#BCF053", "#86A3B3", "#BDC6CA"], good: "#BCF053", bad: "#F99E63", band: "#111A1F" } },
    slides: slides(),
  },
];

/** The Theme among a Workspace's own that already is this standard Theme: the one with its name, or one with the very
 * same tokens (a copy that was renamed). What the Theme picker leaves out of its standard group, and what adding with
 * `reuse` answers instead of a second copy. */
export function addedStandardTheme<T extends { name: string; tokens: ThemeTokens }>(std: StandardTheme, themes: T[]): T | undefined {
  // The database keeps no order of keys, so both sides are written with their keys sorted.
  const text = (v: unknown) => JSON.stringify(v, (_k, x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));
  const own = text(std.tokens);
  // A copy made while the standard Theme named a font Ziffr offers no longer is still that copy.
  return themes.find((t) => t.name === std.name) ?? themes.find((t) => text(withCurrentFonts(t.tokens)) === own);
}

/** A standard Theme by its key, or undefined. */
export const standardTheme = (key: unknown): StandardTheme | undefined => STANDARD_THEMES.find((t) => t.key === key);

/** The Theme every new Workspace starts with: Ziffr Light, with nothing of any other workspace (no logo, no footer). */
export const STARTER_THEME: { name: string; tokens: ThemeTokens; slides: ThemeSlides } = (({ name, tokens, slides }) => ({ name, tokens, slides }))(STANDARD_THEMES[0]!);
