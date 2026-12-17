// A Rating on a widget made before Ratings were kept out of widgets (GLOSSARY: Rating, Widget; spec 0122): it is not drawn as
// numbers on an axis, because its values are Steps. It names the Metric and, when cheap, its latest Step; the Goal tile replaces it.
import type { CanvasData, Metric } from "@ziffr/core/types";

/** The latest Step's label of a Rating Metric from the series the page holds, or null when it has no value (or the Scale cannot be read). Text only. */
export function latestStepLabel(m: Pick<Metric, "slug" | "scale">, series: CanvasData["series"]): string | null {
  // Read here, not through the core's rating-scale module, which reaches the database and may not be imported by a client component.
  const scale = Array.isArray(m.scale) ? (m.scale as { label?: unknown; value?: unknown }[]) : null;
  const points = series[m.slug] ?? [];
  if (!scale || !points.length) return null;
  const last = points.reduce((a, b) => (b.period > a.period ? b : a));
  const step = scale.find((s) => s.value === last.value);
  return typeof step?.label === "string" ? step.label : null;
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
