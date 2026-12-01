// The fonts of a deck's slides (spec 0069; GLOSSARY: Theme): a Theme names a heading and a text font; a slide is drawn
// in them from a table of their widths, so words break the same way in the browser, in tests and in a file. A file for
// PowerPoint or Keynote uses Arial and Georgia, which any computer has. Pure.
import { currentFont } from "../themes";
import type { FontId, ThemeTokens } from "../types";
import { FONT_WIDTHS } from "./font-widths.generated";

/** A font Ziffr has the widths of. */
export type DeckFont = keyof typeof FONT_WIDTHS;

/** The two fonts a deck is drawn in. */
export type DeckFonts = { head: DeckFont; body: DeckFont };

/** Which fonts a drawing is made in: the ones its tokens name; the closest ones Google Slides can be expected to have;
 * or the ones any computer has (not the Font Set "office"). */
export type DrawingFonts = "theme" | "google" | "office";

/** Each font's family name as a file writes it, and whether it has serifs. */
export const DECK_FONT_FAMILIES: Record<DeckFont, { family: string; serif?: boolean; mono?: boolean }> = {
  arial: { family: "Arial" },
  georgia: { family: "Georgia", serif: true },
  inter: { family: "Inter" },
  "ibm-plex-sans": { family: "IBM Plex Sans" },
  "libre-franklin": { family: "Libre Franklin" },
  "source-serif": { family: "Source Serif 4", serif: true },
  playfair: { family: "Playfair Display", serif: true },
  "geist-mono": { family: "Geist Mono", mono: true },
  "ibm-plex-mono": { family: "IBM Plex Mono", mono: true },
  geologica: { family: "Geologica" },
  "geologica-sharp": { family: "Geologica Sharp" },
  "bricolage-grotesque": { family: "Bricolage Grotesque" },
  "bricolage-condensed": { family: "Bricolage Grotesque Condensed" },
  newsreader: { family: "Newsreader", serif: true },
};

const hasTable = (id: FontId): id is FontId & DeckFont => Object.hasOwn(FONT_WIDTHS, id);

/** Cuts Ziffr makes and serves itself, which Google Slides does not know by name: there the font they are cut from. */
const GOOGLE_CUTS: Partial<Record<DeckFont, DeckFont>> = { "geologica-sharp": "geologica", "bricolage-condensed": "bricolage-grotesque" };

/** Fonts with serifs among the Theme fonts: in an office drawing they become Georgia, all others Arial. */
const SERIFS: FontId[] = ["georgia", "playfair", "source-serif", "newsreader"];

/** The fonts a Theme's slides are drawn in. A font without a width table would be drawn in Arial. */
export function deckFonts(tokens: Pick<ThemeTokens, "fontHeading" | "fontBody">, drawing: DrawingFonts = "theme"): DeckFonts {
  const pick = (id: FontId): DeckFont => {
    if (drawing === "office") return SERIFS.includes(id) ? "georgia" : "arial";
    const font = hasTable(id) ? id : "arial";
    return drawing === "google" ? (GOOGLE_CUTS[font] ?? font) : font;
  };
  return { head: pick(currentFont(tokens.fontHeading)), body: pick(currentFont(tokens.fontBody)) };
}
