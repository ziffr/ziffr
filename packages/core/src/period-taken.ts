// Whether a Metric takes a value for a period (GLOSSARY: Forecast, Period; spec 0131), for the ways in that name a period
// themselves: a question about it and a Correction proposed or accepted for it.
import { db } from "./db";
import { yearStartFor } from "./fiscal-year";
import { FORECAST_PERIODS, latestPeriodTaken } from "./forecasts";
import { periodStart, type Span } from "./periods";
import { workspaceToday } from "./workspace-clock";

/** The Metric's row and the first day of the period that holds `period`: a caller may name any day of a period, and every
 * later rule reads and writes the first one. Null where the Metric is not found. */
async function readPeriod(ws: string, metricId: number, period: string) {
  const { data: m, error } = await db().from("metrics").select("period, accepts_future").eq("id", metricId).eq("workspace_id", ws).maybeSingle();
  // Unread is no permission: the rule cannot be checked, so the period is not taken.
  if (error) throw new Error("The period could not be checked. Try again in a moment.");
  if (!m) return null;
  const span = m.period as Span;
  const yearStart = await yearStartFor(ws, span);
  return { span, yearStart, accepts: m.accepts_future === true, start: periodStart(period, span, yearStart) };
}

/** The first day of the Metric's period that holds `period`, without refusing any. */
export async function periodStartOf(ws: string, metricId: number, period: string): Promise<string> {
  return (await readPeriod(ws, metricId, period))?.start ?? period;
}

/** Refuses a period later than the Metric takes values for: after the running one, or for a Metric that accepts future
 * periods more than 8 ahead. Returns the period's first day, which the caller stores and writes to. Callers have checked
 * that the person may see the Metric; the words carry nothing of it. */
export async function assertPeriodTaken(ws: string, metricId: number, period: string): Promise<string> {
  const at = await readPeriod(ws, metricId, period);
  if (!at) return period;
  const current = periodStart(await workspaceToday(ws), at.span, at.yearStart);
  if (at.start <= latestPeriodTaken({ period: at.span, accepts_future: at.accepts }, current)) return at.start;
  throw new Error(at.accepts ? `A value can be given at most ${FORECAST_PERIODS} ${at.span}s ahead.` : "This period has not begun yet.");
}
