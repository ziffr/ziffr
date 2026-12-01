// GLOSSARY: Metric. How much of a Metric's history its chart opens on (spec 0079): the recent stretch first, all of
// it one click away. It only chooses among values the page already holds for this person.
import { shiftPeriod } from "@ziffr/core/periods";
import type { Period, Point } from "@ziffr/core/types";

// The recent stretch by the Metric's period. A quarterly or yearly Metric has few values and shows them all.
const WINDOW: Partial<Record<Period, { periods: number; label: string; short: string }>> = {
  day: { periods: 90, label: "Last 90 days", short: "90 days" },
  week: { periods: 52, label: "Last 12 months", short: "12 months" },
  month: { periods: 12, label: "Last 12 months", short: "12 months" },
};

/** The values the chart draws, its heading and, where there are older ones, the short name of the recent stretch. */
export function chartRange(points: Point[], period: Period, all: boolean): { points: Point[]; title: string; recent: string | null } {
  const window = WINDOW[period];
  const last = points.at(-1);
  // Counted in periods back from the latest value, not in values, so a gap does not stretch the window further back.
  const first = window && last ? shiftPeriod(last.period, period, 1 - window.periods) : null;
  const recent = first ? points.filter((p) => p.period >= first) : points;
  if (!window || recent.length === points.length) return { points, title: "All values", recent: null };
  return { points: all ? points : recent, title: all ? "All values" : window.label, recent: window.short };
}
