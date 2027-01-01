// Which Analysis questions a View Design or a Widget asks when it is drawn (GLOSSARY: Analysis, View Design; spec 0116): a mark that
// shows a forecast, a correlation, what a Metric moves with or a matrix is that question, with or without an `analysis` block. Pure,
// read by the gates of the core (design added, widget saved) and by the browser views (draw), so both answer the same.
import { planIncludesAnalysis } from "./analyses-list";
import { BUILT_IN_DESIGNS, isDesignedView } from "./built-in-designs";
import type { PinnedRecipe } from "./pinned-analysis";
import type { WidgetSettings } from "./types";
import type { Flag, Part, ViewDesign } from "./view-design";

/** Every value a design's marks show, with the switches (`when`) each one hangs on. */
export function marksOfDesign(d: ViewDesign): { show: string; when?: Flag[] }[] {
  const marks: { show: string; when?: Flag[] }[] = [];
  const walk = (parts: Part[]) =>
    parts.forEach((p) => {
      if (p.mark === "group") walk(p.parts);
      else if (p.mark === "plot") p.marks.forEach((k) => marks.push({ show: k.show, when: [...(p.when ?? []), ...(k.when ?? [])] }));
      else if (p.mark === "text") p.content.forEach((c) => typeof c !== "string" && marks.push({ show: c.show, when: p.when }));
      else marks.push({ show: p.show });
    });
  walk(d.parts);
  return marks;
}

/** The questions a design asks with these settings, as entry ids of the Method picker. "Show forecast" switched off asks no forecast. */
export function questionsOfDesign(d: ViewDesign, settings: Pick<WidgetSettings, "showForecast"> | null | undefined = {}): string[] {
  const showForecast = settings?.showForecast ?? d.options?.showForecast?.default ?? false;
  const marks = marksOfDesign(d);
  const has = (...names: string[]) => marks.some((m) => names.some((n) => m.show === n || m.show.startsWith(`${n}.`)));
  const out: string[] = [];
  // A mark behind a switch other than "Show forecast" (a forecast that is there, a Target that is shown) may be drawn, so it counts.
  if (marks.some((m) => (m.show === "forecast" || m.show.startsWith("forecast.")) && (showForecast || !(m.when ?? []).includes("showForecast")))) out.push("forecast");
  if (has("pairs", "correlation")) out.push("correlation");
  if (has("drivers", "correlations")) out.push("moves");
  if (has("matrix")) out.push("matrix");
  return out;
}

/** The questions a Widget of this template asks when drawn: its own View Design's, else the built-in one's. A pinned analysis is judged
 * by its recipe, not here. */
export function questionsOfWidget(template: string, settings: WidgetSettings | null | undefined): string[] {
  const design = template === "design" ? settings?.design?.body : isDesignedView(template) ? BUILT_IN_DESIGNS[template] : undefined;
  return design ? questionsOfDesign(design, settings) : [];
}

/** The first of these questions the plan does not include, or undefined. No plan known (a screen that was given none) means all. */
export const missingQuestion = (questions: readonly string[], plan: { analysesPaid: boolean; analysesBasic?: boolean } | undefined): string | undefined =>
  plan ? questions.find((q) => !planIncludesAnalysis(q, plan)) : undefined;

/** The recipe under which a Forecast or Correlation widget keeps its result, as a pin does; null for any other widget. */
export function templateRecipe(template: string, metricIds: readonly number[]): PinnedRecipe | null {
  const [a, b] = metricIds;
  if (template === "forecast" && a !== undefined) return { entry: "forecast", slots: { metric: [a] }, settings: {} };
  if (template === "correlation" && a !== undefined && b !== undefined) return { entry: "correlation", slots: { first: [a], second: [b] }, settings: {} };
  return null;
}

/** Whether a stored recipe is the one this widget's template and Metrics name now, so its kept result still belongs to it. */
export function isRecipeOf(stored: Pick<PinnedRecipe, "entry" | "slots"> | null, template: string, metricIds: readonly number[]): boolean {
  const now = templateRecipe(template, metricIds);
  return !!stored && !!now && stored.entry === now.entry && JSON.stringify(Object.values(stored.slots)) === JSON.stringify(Object.values(now.slots));
}
