// A period word for a Metric of a Workspace (spec 0077, ticket #1558; GLOSSARY: Period): the day it means is worked out
// here, from the Workspace's day and year start, never from the caller's or the server's clock. Every operation that
// takes the period of a value from a program uses this, after it has checked who may use the Metric.
import { yearStartFor } from "./fiscal-year";
import { resolvePeriodWord, type PeriodWord } from "./period-words";
import type { Period } from "./types";
import { workspaceToday } from "./workspace-clock";

// How one period of a Metric's Period is called in a refusal.
const ONE: Record<Period, string> = { day: "a day", week: "a week", month: "a month", quarter: "a quarter", year: "a year" };

/** The first day of the period a word means for this Metric, or the words that refuse a word of another unit.
 * Visibility: they say only how often the Metric takes a value, to someone who sends to it or reads it; the Metric is
 * named only when `reads`, for a key that may read Metrics. */
export async function wordedPeriod(workspaceId: string, metric: { name: string; period: Period }, word: PeriodWord, reads: boolean): Promise<{ ok: true; period: string } | { ok: false; detail: string }> {
  const [today, yearStart] = await Promise.all([workspaceToday(workspaceId), yearStartFor(workspaceId, metric.period)]);
  const r = resolvePeriodWord(word, metric.period, today, yearStart);
  if (r.ok) return r;
  return { ok: false, detail: `"${word}" names ${ONE[r.unit]}, but ${reads ? metric.name : "this Metric"} takes one value ${ONE[metric.period]}. Ask which ${metric.period} is meant, then send "current", "last" or the first day of that ${metric.period} (YYYY-MM-DD).` };
}
