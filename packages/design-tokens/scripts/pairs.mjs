// Which colours of the design tokens meet which, and how far apart they must stay (spec 0079). The tests hold every mode to
// these lists, and the generator writes the brand guide's contrast checks from the same ones, so the two cannot drift.

/** The least contrast of text on its ground, and of a graphic (an edge, a focus mark, a data colour) on its own. */
export const LEAST = /** @type {const} */ ({ text: 4.5, graphic: 3 });

/** Every ground, with the colours that are written on it as text. @type {Record<string, string[]>} */
export const TEXT_ON = {
  background: ["foreground", "muted-foreground", "destructive", "good", "bad", "warn", "ring"],
  card: ["card-foreground", "foreground", "muted-foreground", "destructive", "good", "bad", "warn", "ring"],
  popover: ["popover-foreground", "muted-foreground", "destructive", "good", "bad", "warn", "ring"],
  primary: ["primary-foreground"],
  secondary: ["secondary-foreground", "muted-foreground"],
  muted: ["foreground", "muted-foreground"],
  accent: ["accent-foreground", "muted-foreground"],
  destructive: ["destructive-foreground"],
  sidebar: ["sidebar-foreground", "sidebar-primary"],
  "sidebar-primary": ["sidebar-primary-foreground"],
  "sidebar-accent": ["sidebar-accent-foreground", "sidebar-foreground", "sidebar-primary"],
  "good-ground": ["good", "foreground"],
  "bad-ground": ["bad", "foreground"],
  "warn-ground": ["warn", "foreground"],
  "target-band": ["foreground"],
  "slide-soft": ["foreground"],
};

/** Edges and focus marks that must be seen against their ground (WCAG 1.4.11). @type {Record<string, string[]>} */
export const MARKS_ON = { background: ["input", "ring"], card: ["input", "ring"], popover: ["input", "ring"], sidebar: ["sidebar-ring"] };

/** The data colours of charts, in the order series take them. Each must be seen on a card. */
export const DATA = ["chart-1", "chart-2", "chart-3", "chart-4", "chart-5"];

/** The least difference in CIELAB lightness between Good and Bad. The light values are the spec's, which sit close in
 * lightness for normal sight (about 2) and further apart for red-green colour blindness; the dark set is drawn further apart. */
export const LIGHTNESS_APART = /** @type {const} */ ({ light: 2, dark: 15 });

/** The least CIE76 difference of Good and Bad without working green (deutan) or red (protan) cones, the bars of the
 * Standard Theme checks in @ziffr/core. */
export const COLOUR_APART = /** @type {const} */ ({ deuteranopia: 20, protanopia: 10 });

/** A table of grounds as [colour, ground] pairs. @param {Record<string, string[]>} table @returns {[string, string][]} */
export const pairs = (table) => Object.entries(table).flatMap(([ground, on]) => on.map((c) => /** @type {[string, string]} */ ([c, ground])));
