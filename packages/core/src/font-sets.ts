// The Font Sets Ziffr ships (GLOSSARY: Font Set; spec 0078): one named choice of fonts for headlines, text and figures,
// picked apart from the colours of a Theme. A dashboard, a deck and the team each may name one by its key; this module
// is the list and the one place that says which fonts are drawn. A key is only ever looked up here, never written into a
// style. Only sets whose headline and text fonts a made deck can measure are listed. Pure.
import { fontOf, FONTS, themeFor } from "./themes";
import type { FontId, Theme, ThemeTokens } from "./types";

type FontSetRow = { key: string; name: string; heading: FontId; body: FontId; figures: FontId };

/** The Font Sets, in the order a picker offers them. */
export const FONT_SETS = [
  { key: "plex", name: "IBM Plex", heading: "ibm-plex-sans", body: "ibm-plex-sans", figures: "ibm-plex-sans" },
  { key: "franklin", name: "Libre Franklin", heading: "libre-franklin", body: "libre-franklin", figures: "libre-franklin" },
  { key: "inter", name: "Inter", heading: "inter", body: "inter", figures: "geist-mono" },
  { key: "editorial", name: "Editorial", heading: "playfair", body: "source-serif", figures: "source-serif" },
  { key: "office", name: "Office", heading: "arial", body: "arial", figures: "arial" },
  { key: "classic", name: "Classic", heading: "georgia", body: "arial", figures: "arial" },
  { key: "survey", name: "Survey", heading: "geologica-sharp", body: "geologica", figures: "geologica-sharp" },
  { key: "front-page", name: "Front page", heading: "bricolage-condensed", body: "newsreader", figures: "bricolage-grotesque" },
] as const satisfies readonly FontSetRow[];

/** The Font Set with this key, or undefined: for none picked, and for a stored key Ziffr does not know (any more). */
export function fontSet(key: unknown) {
  return FONT_SETS.find((s) => s.key === key);
}

/** The Theme's tokens with the three fonts that are drawn: those of the dashboard's or deck's own pick, else of the team
 * default Font Set, else the Theme's own. A key Ziffr does not know counts as none. Everything that draws keeps reading
 * `ThemeTokens`, so it needs no second input, and a browser or a View Link need be told of no font but these. */
export function withFontSet<T extends Pick<ThemeTokens, "fontHeading" | "fontBody" | "fontFigures">>(tokens: T, own: string | null | undefined, team: string | null | undefined): T {
  const set = fontSet(own) ?? fontSet(team);
  return set ? { ...tokens, fontHeading: set.heading, fontBody: set.body, fontFigures: set.figures } : tokens;
}

/** The Theme a dashboard is drawn in (its own or the team default), in the Font Set that applies: its own pick, else the
 * team default. The Theme itself, the same object, where neither names one. */
export function themeDrawn(data: { themes: Theme[]; teamFontSet?: string }, object: { theme_id: number | null; font_set?: string | null }): Theme | undefined {
  const theme = themeFor(data.themes, object.theme_id);
  if (!theme) return theme;
  const tokens = withFontSet(theme.tokens, object.font_set, data.teamFontSet);
  return tokens === theme.tokens ? theme : { ...theme, tokens };
}

/** Data as a View Link or a Snapshot's reader is sent it (GLOSSARY: View Link, Snapshot): where a Font Set applies, the
 * dashboard's own pick, else the team default, every Theme in it carries that set's fonts in place of its own. The page
 * then draws them with no pick to be told of, so neither pick goes along and no font that is not drawn is named
 * (rule 3). The same object where neither names a set Ziffr knows. */
export function inFontSet<D extends { themes: Theme[] }>(data: D, own: string | null | undefined, team: string | null | undefined): D {
  if (!fontSet(own) && !fontSet(team)) return data;
  return { ...data, themes: data.themes.map((t) => ({ ...t, tokens: withFontSet(t.tokens, own, team) })) };
}

/** The data of someone who only reads a deck (GLOSSARY: Font Set, Share): drawn as `inFontSet` draws it, and without
 * the team default's key, so that no pick is named to them (rule 3). */
export function inFontSetAlone<D extends { themes: Theme[]; teamFontSet?: string }>(data: D, own: string | null | undefined): D {
  const { teamFontSet, ...rest } = data;
  return inFontSet(rest as D, own, teamFontSet);
}

/** The names of a Theme's headline and text fonts, each once, as the picker says what "From the Theme" is. */
export function themeFontNames(tokens: Pick<ThemeTokens, "fontHeading" | "fontBody">): string {
  return [...new Set([tokens.fontHeading, tokens.fontBody].map((f) => (fontOf(f) ?? FONTS.inter).label))].join(" and ");
}
