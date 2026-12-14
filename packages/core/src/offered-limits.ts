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
 * "analysis" is a pinned analysis (spec 0100 ticket 7b): its result is worked out again from the same series, never stored. Forecast
 * and what-if as Views of their own keep assumptions, Findings of a Breakdown read more than an Offer carries, and a Workspace's own
 * View Design may read anything: all of them refuse an offered id. */
export const OFFERED_VIEWS: readonly TemplateId[] = ["number", "line", "bars", "gauge", "table", "progress", "stacked", "slope", "bump", "heatmap", "ranked", "share", "pictogram", "pareto", "scoreboard", "story", "analysis"];

/** Whether this View may draw an Offered Metric. */
export const drawsOffered = (template: string): boolean => (OFFERED_VIEWS as readonly string[]).includes(template);

/** The words under a result that read Offered Metrics for their latest OFFERED_WINDOW values only; names nothing. Pure, so a browser draws the same. */
export const windowNote = (cut: number): string => `${cut === 1 ? "An offered Metric is" : "Offered Metrics are"} read for the latest ${OFFERED_WINDOW} values only, so this answer does not look at older history.`;

/** The words said at the refusal or on the tile; none names a Metric, a Workspace or an id. */
export const OFFERED_WORDS = {
  perWidget: `Too many offered Metrics in this widget. Pick at most ${MAX_OFFERED_PER_WIDGET}.`,
  perDashboard: "Too many offered Metrics on this Dashboard",
  perDeck: "Too many offered Metrics in this Deck",
} as const;

/** The words for an offered Metric where a slide of a Deck Template cannot take it (spec 0100 decision 4); they name nothing. Here, not
 * with the Deck rules, because the picker in the browser shows the same words. */
export const DECK_OFFERED_REFUSED = "A Metric offered by another Workspace cannot be used here: a slide of this template needs more than an offer carries.";

/** Why a View cannot take an Offered Metric, in plain words for the picker (spec 0100 decision 4); null when it can. A View that
 * keeps assumptions of its own (forecast, what-if) says so; any other says what an Offer lacks. Saved Widgets are not touched by
 * this: it only decides what the picker offers. */
export function offeredViewRefusal(template: string): string | null {
  if (drawsOffered(template)) return null;
  if (template === "forecast" || template === "whatif") return "Offered Metrics cannot be used here: this view keeps assumptions of its own, and an offer does not carry them.";
  return "Offered Metrics cannot be used in this view: it needs more than an offer carries.";
}

/** The Views that draw several series on one scale, where an offered Metric must share the unit and period of what is already picked. */
const SAME_SCALE_VIEWS: readonly string[] = ["line", "bars", "slope", "heatmap"];

/** Whether an Offered Metric fits a Slot of this View that already holds `chosen` (the first of them sets the unit and period).
 * `null` when it fits, else the words. Views that draw a series alone, or beside others without a shared scale, always fit. */
export function offeredFitRefusal(template: string, chosen: { unit: string; period: string }[], candidate: { unit: string; period: string }): string | null {
  if (!SAME_SCALE_VIEWS.includes(template) || !chosen.length) return null;
  const first = chosen[0];
  if (first.unit === candidate.unit && first.period === candidate.period) return null;
  return "Does not fit: this view needs the same unit and period as the Metrics already picked.";
}

/** Said in the picker when a limit is reached. */
export const OFFERED_PICK_WORDS = {
  dashboardFull: `This Dashboard already shows ${MAX_OFFERED_PER_DASHBOARD} offered Metrics, the most it can.`,
  widgetFull: `A widget shows at most ${MAX_OFFERED_PER_WIDGET} offered Metrics.`,
  deckFull: `A Deck shows at most ${MAX_OFFERED_PER_DECK} offered Metrics.`,
} as const;
