// The plain download of a deck Ziffr makes (spec 0069; GLOSSARY: Deck, Theme, Deck Design, Slide): what makes a file
// ready for a person's own template. It has the same slides and words, but none of the Theme's logo, footer words,
// fonts or colours: its theme part is Office's neutral one with Arial, and every colour on a slide names a place of
// that theme, so another template or theme restyles it. Visibility: this only takes away from what the other downloads
// are made from; it reads nothing. Pure.
import type { DeckDrawingInput, SlideDrawing } from "@ziffr/core/deck-drawing/draw-deck";
import type { Paint, Role, Slots } from "@ziffr/core/deck-drawing/theme";

/** The Theme a plain file is drawn in: no logo, no footer words, and Arial. Its colours are not used: see `plainPaint`. */
export const plainTheme = ({ tokens, slides }: DeckDrawingInput["theme"]): DeckDrawingInput["theme"] => ({
  tokens: { ...tokens, fontHeading: "arial", fontBody: "arial" },
  slides: { ...slides, logo: null, footer: "" },
});

/** Office's standard colours, which the plain file's theme part holds. */
export const PLAIN_SLOTS: Slots = {
  dk1: "#000000",
  lt1: "#FFFFFF",
  dk2: "#0E2841",
  lt2: "#E8E8E8",
  accent1: "#156082",
  accent2: "#E97132",
  accent3: "#196B24",
  accent4: "#0F9ED5",
  accent5: "#A02B93",
  accent6: "#4EA72E",
};

/** Office's colours of a link, followed or not. */
export const PLAIN_LINKS = { hlink: "#467886", folHlink: "#96607D" };

/** A theme place, changed or let through. */
export type PlainPaint = Paint & { alpha?: number };

// A program may ignore PowerPoint's colour changes, so every place has to read without them: words and marks are only
// made darker or lighter, and greys start from the second background (never black made pale, which would turn solid).
// Good and bad are accents 6 and 2, which Office's own theme has green and orange. Panels are the second background.
const PAINTS: Record<Role, PlainPaint> = {
  ink: { slot: "dk1" },
  surface: { slot: "lt1" },
  cover: { slot: "lt2" },
  canvas: { slot: "lt2" },
  panel: { slot: "lt2" },
  paneltext: { slot: "dk1" },
  panelmark: { slot: "accent1" },
  accent: { slot: "accent1" },
  coveraccent: { slot: "accent1" },
  onaccent: { slot: "lt1" },
  covertext: { slot: "dk1" },
  good: { slot: "accent6", lumMod: 0.75 },
  bad: { slot: "accent2", lumMod: 0.75 },
  muted: { slot: "dk1", lumMod: 0.65, lumOff: 0.35 },
  rule: { slot: "lt2", lumMod: 0.9 },
  neutral: { slot: "lt2", lumMod: 0.8 },
  neutral2: { slot: "lt2" },
  badsoft: { slot: "lt2" },
  // Drawn behind shapes only, where every program lets through; table cells are not always let through.
  accentsoft: { slot: "accent1", alpha: 0.12 },
  accentmid: { slot: "accent1", alpha: 0.42 },
  past: { slot: "accent1", alpha: 0.38 },
};

/** The theme place a role stands for in a plain file, whatever the Theme and the deck's emphasis. */
export const plainPaint = (role: Role): PlainPaint => PAINTS[role];

/** A plain file's layout of a slide, called what PowerPoint's layouts are, so that a template maps it to its own. A
 * content slide has a headline, source line and page number only; a design's second form keeps a name of its own. */
export function plainLayout(slide: SlideDrawing, design: string): { name: string; type: "title" | "titleOnly" } {
  if (slide.form === "cover") return { name: "Title Slide", type: "title" };
  const second = design === "band" || design === "editorial" || design === "open" || slide.form !== "full" ? "" : design === "takeaway-bar" ? ", bottom bar" : design === "compact" ? ", so-what below" : ", side column";
  return { name: `Title Only${second}`, type: "titleOnly" };
}
