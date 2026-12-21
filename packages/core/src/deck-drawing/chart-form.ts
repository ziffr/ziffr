// How a chart of a slide is drawn where the person has not said (spec 0069; GLOSSARY: Slide, Metric, Aggregation): the
// rule is read from the Metric's own settings and from how long its history is. Visibility: nothing else is read. Pure.
import { SLIDE_CHART_FORMS, type SlideChartForm } from "@ziffr/pack/deck-description";
import type { Metric } from "../types";

/** More periods than this are a long history: that many columns are thin slivers, so a line draws them. */
export const LONG_HISTORY = 16;

/**
 * The form of a Metric's chart: the one asked for, else Ziffr's choice. Columns are for amounts that add up over
 * periods (sales, sign-ups). A line is for everything read as a level: a percentage, a Rating, a Metric whose values
 * are averaged, taken from the last period or not combined at all (satisfaction, uptime, headcount), and any long history.
 */
export function chartFormFor(metric: Pick<Metric, "unit" | "aggregation" | "kind">, periods: number, asked?: unknown): SlideChartForm {
  const chosen = SLIDE_CHART_FORMS.find((form) => form === asked);
  if (chosen) return chosen;
  const amount = metric.aggregation === "sum" && metric.unit !== "%" && metric.kind !== "rating";
  return amount && periods <= LONG_HISTORY ? "columns" : "line";
}
