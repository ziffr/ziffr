// The colours of a chart (GLOSSARY: App Look, Theme, View Design). A chart never holds a colour of its own: it writes a variable,
// and the surface it is drawn on decides what the variable is.
//
//   - On Ziffr's own screens (lists, the Metric page, the Front page's quick looks) the variables are the App Look's:
//     --chart-1 to --chart-5 for series, --good and --bad for how a number stands, --target-band for a target, and
//     --foreground, --muted-foreground, --border and --card for text, axes, grid and gaps.
//   - Inside a dashboard, a deck, a Snapshot, an email or a View Link the same variables are the Theme of that context: the
//     chart sits in a ThemeScope (or LookScope), which sets them, so it needs no code of its own. A chart must not read the
//     viewer's Appearance there: a shared page keeps the look it was shared with.
//
// So a hex value, rgb(), oklch() or a palette class in a chart is a bug, and `pnpm precheck` (scripts/fixed-colours.mjs) fails
// on one. To mix a tint, use color-mix() of two variables. A new colour is a new variable in the token file, not a literal here.

/** How a number stands against its target, or "neutral" when there is none. */
export type Tone = "good" | "bad" | "neutral";

/** The variable that draws a series in its first colour: the colour of a plain line, bar or point. */
export const SERIES_COLOUR = "var(--chart-1)";

/** The variable for a tone: --bad, --good, or the first series colour when the number has no standing. */
export function toneColour(tone: Tone): string {
  return tone === "bad" ? "var(--bad)" : tone === "good" ? "var(--good)" : SERIES_COLOUR;
}
