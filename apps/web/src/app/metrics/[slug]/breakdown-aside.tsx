// The Breakdown card of a Metric's Overview (GLOSSARY: Breakdown, Metric). It reads its own rows, so the page can show the
// headline first and let this card stream in after it. Only the Metric's rows go out, to someone who sees the Metric.
import { getBreakdowns } from "@/lib/data";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { Metric, YearStart } from "@ziffr/core/types";
import { BreakdownCard, breakdownShown } from "./overview-aside";

/** Reads the Breakdown rows of one Metric and draws the card; the page has already checked that this person sees it. */
export async function BreakdownAside({ metric, metricId, bp, all, href, yearStart, numberStyle }: {
  metric: Metric;
  metricId: number;
  /** The period asked for in the address, if any. */
  bp: string | undefined;
  all: { period: string; value: number }[];
  href: (period: string) => string;
  yearStart: YearStart;
  numberStyle: NumberStyle;
}) {
  const byPeriod = (await getBreakdowns([metricId]))[metricId] ?? {};
  return <BreakdownCard metric={metric} breakdown={{ ...breakdownShown(byPeriod, bp, all), href }} yearStart={yearStart} numberStyle={numberStyle} />;
}
