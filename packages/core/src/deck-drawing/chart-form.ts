// How a chart of a slide is drawn where the person has not said (spec 0069; GLOSSARY: Slide, Metric, Aggregation): the
// rule is read from the Metric's own settings and from how long its history is. Visibility: nothing else is read. Pure.
import type { SlideChartForm } from "@ziffr/pack/deck-description";
import type { Metric } from "../types";

/** More periods than this are a long history: that many columns are thin slivers, so a line draws them. */
export const LONG_HISTORY = 16;

/**
 * The form of a Metric's chart: the one asked for, else Ziffr's choice. Columns are for amounts that add up over
 * periods (sales, sign-ups). A line is for everything read as a level: a percentage, a Rating, a Metric whose values
 * are averaged, taken from the last period or not combined at all (satisfaction, uptime, headcount), and any long history.
 */
export function chartFormFor(metric: Pick<Metric, "unit" | "aggregation" | "kind">, periods: number, asked?: unknown): Extract<SlideChartForm, "columns" | "line"> {
  const chosen = asked === "columns" || asked === "line" ? asked : undefined;
  if (chosen) return chosen;
  const amount = metric.aggregation === "sum" && metric.unit !== "%" && metric.kind !== "rating";
  return amount && periods <= LONG_HISTORY ? "columns" : "line";
}

/** What `canBeTable` and `canBeChart` read of a slide. */
type Switched = { type: string; options: object; metrics: readonly unknown[]; answers?: readonly unknown[] };

/** The options that make a slide more than plain charts or a plain table: the other Slide Type cannot hold them. */
const has = (slide: Switched, keys: string[]) => keys.some((key) => (slide.options as Record<string, unknown>)[key] !== undefined);

/** Whether a chart slide can be shown as a table with the same Metrics: a chart each, with no filled part, reference
 * line, figure cards or bridge, and no question, which a plain table would not show. */
export const canBeTable = (slide: Switched): boolean => slide.type === "chart" && !slide.answers?.length && !has(slide, ["part", "reference", "side", "lead", "rest", "ask", "reads", "leadLast", "bridge"]);

/** Whether a table slide can be shown as charts: a plain table of as many Metrics as a chart slide holds. */
export const canBeChart = (slide: Switched): boolean => slide.type === "table" && slide.metrics.length <= 2 && !slide.answers?.length && !has(slide, ["cards", "repeat", "ask"]);
