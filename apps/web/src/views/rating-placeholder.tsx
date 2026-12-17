// A Rating on a widget made before Ratings were kept out of widgets (GLOSSARY: Rating, Widget; spec 0122): it is not drawn as
// numbers on an axis, because its values are Steps. It names the Metric and, when cheap, its latest Step; the Goal tile replaces it.
import { scaleOf, stepLabel } from "@ziffr/core/rating-scale";
import type { CanvasData, Metric } from "@ziffr/core/types";

/** The latest Step's label of a Rating Metric from the series the page holds, or null when it has no value (or the Scale cannot be read). Text only. */
export function latestStepLabel(m: Pick<Metric, "slug" | "scale">, series: CanvasData["series"]): string | null {
  const scale = scaleOf(m.scale);
  const points = series[m.slug] ?? [];
  if (!scale || !points.length) return null;
  const last = points.reduce((a, b) => (b.period > a.period ? b : a));
  return stepLabel(scale, last.value);
}

/** What a widget that holds Ratings says in place of a chart. */
export function RatingPlaceholder({ metrics, series }: { metrics: Pick<Metric, "name" | "slug" | "scale">[]; series: CanvasData["series"] }) {
  const m = metrics[0];
  const step = metrics.length === 1 ? latestStepLabel(m, series) : null;
  return (
    <div className="flex h-full flex-col items-center justify-center gap-1 p-4 text-center text-xs text-muted-foreground" data-testid="rating-placeholder">
      <span className="font-semibold text-foreground">{metrics.length === 1 ? m.name : `${metrics.length} Ratings`}</span>
      {step && <span>{step}</span>}
      <span>Rating - shown on its own page</span>
    </div>
  );
}
