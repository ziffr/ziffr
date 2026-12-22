// A Rating's check-ins as recorded (GLOSSARY: Rating, Check-in; spec 0122), for the Overview: one value per period, Not applicable (-1) among them. The series leave -1 out
// through the one reader (rating-reader.ts), so the Rating's blocks and its timeline take their values from here. Server only.
import { getLastValues } from "@/lib/data";

/** The last twelve periods' check-ins, oldest first, the latest of a period winning; null where none are wanted (not a Rating, or not the Overview). */
export async function ratingCheckIns(metricId: number, rating: boolean, tab: string): Promise<{ period: string; value: number }[] | null> {
  if (!rating || tab !== "overview") return null;
  // A forecast (spec 0131) is no check-in yet.
  const rows = (await getLastValues(metricId, 12)).filter((r) => !r.forecast);
  return [...new Map(rows.map((o) => [o.period_start, { period: o.period_start, value: o.value }])).values()];
}

/** True when nothing is there to draw: a Rating's check-ins when it has them, else the series' points. */
export function nothingToDraw(checkIns: readonly unknown[] | null, points: readonly unknown[]): boolean {
  return (checkIns ?? points).length === 0;
}
