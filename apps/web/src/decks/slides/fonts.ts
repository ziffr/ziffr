// The fonts a deck's slides are drawn with on screen (spec 0069; GLOSSARY: Slide, Theme): each deck font as the browser
// asks for it, and the stylesheets that load it. The drawing broke its lines by these fonts' widths, so they come first:
// Arimo and Gelasio, which have the widths of Arial and Georgia, stand in front of them for the devices that lack both.
// A font Ziffr serves is loaded from Ziffr, whose files the widths were measured from.
import { DECK_FONT_FAMILIES, type DeckFont, type DeckFonts } from "@ziffr/core/deck-drawing/fonts";
import { FONTS } from "@ziffr/core/themes";

const webFamily = (font: DeckFont) => (font === "arial" ? "Arimo" : font === "georgia" ? "Gelasio" : DECK_FONT_FAMILIES[font].family);

/** The `font-family` of a deck font. */
export function slideFontStack(font: DeckFont): string {
  const { family, serif, mono } = DECK_FONT_FAMILIES[font];
  const named = [...new Set([webFamily(font), family])].map((name) => `"${name}"`);
  return [...named, mono ? "monospace" : serif ? "serif" : "sans-serif"].join(", ");
}

/** The stylesheets that load a deck's two fonts, regular and bold: Ziffr's own for a font it serves, one from Google
 * Fonts for the others. */
export function slideFontsHrefs(fonts: DeckFonts): string[] {
  const used = [...new Set([fonts.head, fonts.body])];
  const served = (font: DeckFont) => (FONTS[font].href?.startsWith("/") ? FONTS[font].href : undefined);
  const families = [...new Set(used.filter((f) => !served(f)).map(webFamily))].map((name) => `family=${name.replaceAll(" ", "+")}:wght@400;700`);
  const google = families.length ? [`https://fonts.googleapis.com/css2?${families.join("&")}&display=swap`] : [];
  return [...google, ...used.flatMap((f) => served(f) ?? [])];
}
