// Numbers that accept future periods (GLOSSARY: Forecast; spec 0131, ticket #3507): how far ahead a value may be given.
// Pure, so forms in the browser and every way in on the server offer and refuse the same periods.
import { shiftPeriod, type Span } from "./periods";

/** How many periods ahead of the running one a Metric that accepts future periods takes a value for. */
export const FORECAST_PERIODS = 8;

/** The latest period (its first day) a Metric takes a value for: the running one, unless it accepts future periods. */
export function latestPeriodTaken(metric: { period: Span; accepts_future?: boolean }, current: string): string {
  return metric.accepts_future ? shiftPeriod(current, metric.period, FORECAST_PERIODS) : current;
}

/** Whether a stored value is a forecast: it was given before its period began (`given_ahead`). It stays one, never an
 * actual, also once the period is over, until a real value replaces it. The same rule as the database's loaders. */
export function isForecastValue(row: { given_ahead?: unknown }): boolean {
  return row.given_ahead === true;
}

/** Whether a forecast goes into the point of the period starting at `period`: its own forecast, or, for a Derived Metric
 * over a longer period than its inputs, one of an input's period inside it. */
export function holdsForecast(period: string, span: Span, forecastPeriods: readonly string[]): boolean {
  const next = shiftPeriod(period, span, 1);
  return forecastPeriods.some((p) => p >= period && p < next);
}
