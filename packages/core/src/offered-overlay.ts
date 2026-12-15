// The overlay of an Offered Metric (GLOSSARY: Offered Metric, Offer; spec 0100 decision 3): a read-only, Metric-shaped record with the
// reserved key `offered:<id>` (<id> is the Metric's id in its SOURCE), so a View, a slide or an Analysis can draw it like any Metric.
//
// Why a key and not a slug: a slug holds only letters, digits and dashes (metrics.ts `slugify`), so `offered:7` can never be the slug
// of a Metric of the target, while the old `offered-7` could (a Metric named "Offered 7"). Metric ids are global, so the source's id
// never equals the id of a Metric of the target either.
//
// The overlay is applied ONLY at the three places that draw or compute from it, on a COPY of the data scoped to what is drawn:
// the Widget body, the Deck draw and the Analysis input (the guard test names the files).
// It is never put into `data.metrics` or `data.series` that other code reads, so the Metric list, search, pickers, Alerts and every
// caller of `visibleMetricIds` see nothing offered. `offered-overlay.guard.test.ts` fails when any other file imports this one.
// Pure: no reads, no secrets; only what an Offer carries is in the record (the tile was cut on the server by `readOfferedMetrics`).
import { MAX_OFFERED_PER_WIDGET, OFFERED_WINDOW, OFFERED_WORDS } from "./offered-limits";
import { seriesLabels, type SeriesLabel } from "./offered-labels";
import type { OfferedMetric } from "./offered-metrics";
import type { CanvasData, Metric, Period } from "./types";

/** Starts the key of every overlay record; no slug can contain a colon. */
export const OFFERED_KEY_PREFIX = "offered:";

/** The reserved key of an Offered Metric, by its id in the source. */
export const offeredKey = (id: number): string => `${OFFERED_KEY_PREFIX}${id}`;

/** Whether a slug-like string is an overlay key. */
export const isOfferedKey = (key: string): boolean => key.startsWith(OFFERED_KEY_PREFIX);

/** An Offered Metric as a Metric to draw: the key as its slug, no formula, no owner, nothing of the source but what an Offer carries.
 * Its values are not part of it; they travel in `series` under the same key. */
export function overlayMetric(o: OfferedMetric): Metric {
  return {
    id: o.id, slug: offeredKey(o.id), owner_id: "", formula: null, from_catalog_id: null, created_at: "",
    name: o.name, description: o.description, aggregation: "none", unit: o.unit, unit_position: o.unit_position, format: o.format, decimals: o.decimals,
    period: o.period as Period, submission_rule: "overwrite", polarity: o.polarity, target_min: o.target_min, target_max: o.target_max, sources: [], attainment_method: null,
    // Read-only: carried only when the source Metric has a range, so a Metric without one draws exactly as before.
    ...(o.allowed_min !== undefined ? { allowed_min: o.allowed_min, allowed_max: o.allowed_max ?? null } : {}),
  };
}

/** What one Widget draws once its Offered Metrics are laid over the data. */
export type Overlaid = {
  /** A copy of the data with the served Offered Metrics added; the argument is never changed. */
  data: CanvasData;
  /** The served Metrics (key as slug), in the order the Widget names them. Where the Widget holds several, a Metric's `name` is its
   * label (the source's name when the names alike come from different sources), so a row or a legend of any View says whose it is. */
  shown: Metric[];
  /** The label, tooltip detail and colour of each shown Metric, in the same order (issue #2427). */
  labels: SeriesLabel[];
  /** How many of the Widget's Offered Metrics are not served: a count, never a name. */
  unavailable: number;
  /** The source Workspaces' names, once each, for "Offered by ...". */
  sources: string[];
  /** Set when the Widget reads none: too many Offered Metrics in it. */
  problem?: string;
};

/** The data a Widget draws, with the Offered Metrics it names (`ids`, as stored) laid over a copy; each series is cut to the last
 * OFFERED_WINDOW points. More than MAX_OFFERED_PER_WIDGET of them and none is read. Ids with no tile are not offered (an own Metric
 * the person may not see) and are left to the caller. */
export function overlayData(data: CanvasData, ids: number[]): Overlaid {
  const tiles = data.offered ?? {};
  const wanted = [...new Set(ids)].filter((id) => tiles[id]);
  if (wanted.length > MAX_OFFERED_PER_WIDGET) return { data, shown: [], labels: [], unavailable: wanted.length, sources: [], problem: OFFERED_WORDS.perWidget };
  const served = wanted.flatMap((id) => { const t = tiles[id]; return t.state === "available" ? [t.metric] : []; });
  const labels = seriesLabels(served);
  const shown = served.map((o, i) => (served.length > 1 ? { ...overlayMetric(o), name: labels[i].label } : overlayMetric(o)));
  return {
    data: {
      ...data,
      metrics: [...data.metrics, ...shown],
      series: { ...data.series, ...Object.fromEntries(served.map((o) => [offeredKey(o.id), o.series.slice(-OFFERED_WINDOW)])) },
      breakdowns: { ...data.breakdowns, ...Object.fromEntries(served.map((o) => [o.id, o.breakdowns])) },
      targets: { ...data.targets, ...Object.fromEntries(served.flatMap((o) => (o.target_series ? [[o.id, o.target_series]] : []))) },
    },
    shown, labels, unavailable: wanted.length - served.length, sources: [...new Set(served.map((o) => o.source_workspace_name))],
  };
}
