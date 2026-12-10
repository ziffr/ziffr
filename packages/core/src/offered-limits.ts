// What a Widget may do with Offered Metrics (GLOSSARY: Offered Metric, Widget, View; spec 0100 decisions 4 and 6): which Views can
// draw one and how many one Widget, Dashboard or Deck may hold. Plain data and words, no reads: the core checks it when a Widget is
// placed, and every read applies it again (what is stored is never trusted to be within the limits).
import type { TemplateId } from "./types";

/** Most distinct Offered Metrics on one Dashboard (spec 0100 decision 6). */
export const MAX_OFFERED_PER_DASHBOARD = 60;
/** Most distinct Offered Metrics in one Deck. */
export const MAX_OFFERED_PER_DECK = 20;
/** Most series (Offered Metrics) one Widget draws. */
export const MAX_OFFERED_PER_WIDGET = 12;
/** Points kept per offered series: the window a View shows, never the whole history. */
export const OFFERED_WINDOW = 120;

/** The Views that need only what an Offer carries (name, unit, format, period, polarity, Target, final values, Breakdown): these
 * draw an Offered Metric. The Comparison (QoQ, YoY) of a View is computed on the read from the final values and stored nowhere.
 * Forecast and what-if keep assumptions, Findings of a Breakdown read more than an Offer carries, and a Workspace's own View
 * Design may read anything: all of them refuse an offered id. */
export const OFFERED_VIEWS: readonly TemplateId[] = ["number", "line", "bars", "gauge", "table", "progress", "slope", "heatmap", "pareto", "scoreboard", "story"];

/** Whether this View may draw an Offered Metric. */
export const drawsOffered = (template: string): boolean => (OFFERED_VIEWS as readonly string[]).includes(template);

/** The words said at the refusal or on the tile; none names a Metric, a Workspace or an id. */
export const OFFERED_WORDS = {
  view: "This view cannot show a Metric another Workspace offers. Pick another view, or one of your own Metrics.",
  perWidget: `Too many offered Metrics in this widget. Pick at most ${MAX_OFFERED_PER_WIDGET}.`,
  perDashboard: "Too many offered Metrics on this Dashboard",
  perDeck: "Too many offered Metrics in this Deck",
} as const;
