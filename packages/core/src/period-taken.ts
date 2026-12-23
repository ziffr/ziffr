// Whether a Metric takes a value for a period (GLOSSARY: Forecast, Period; spec 0131), for the ways in that name a period
// themselves: a question about it and a Correction proposed or accepted for it.
import { db } from "./db";
import { yearStartFor } from "./fiscal-year";
import { FORECAST_PERIODS, latestPeriodTaken } from "./forecasts";
import { periodStart, type Span } from "./periods";
import { workspaceToday } from "./workspace-clock";

/** Refuses a period later than the Metric takes values for: after the running one, or for a Metric that accepts future
 * periods more than 8 ahead. Callers have checked that the person may see the Metric; the words carry nothing of it. */
export async function assertPeriodTaken(ws: string, metricId: number, period: string): Promise<void> {
  const { data: m, error } = await db().from("metrics").select("period, accepts_future").eq("id", metricId).eq("workspace_id", ws).maybeSingle();
  // Unread is no permission: the rule cannot be checked, so the period is not taken.
  if (error) throw new Error("The period could not be checked. Try again in a moment.");
  if (!m) return;
  const span = m.period as Span;
  const yearStart = await yearStartFor(ws, span);
  const current = periodStart(await workspaceToday(ws), span, yearStart);
  // A caller may name any day of a period: today belongs to the running one, though it is later than its first day.
  if (periodStart(period, span, yearStart) <= latestPeriodTaken({ period: span, accepts_future: m.accepts_future === true }, current)) return;
  throw new Error(m.accepts_future ? `A value can be given at most ${FORECAST_PERIODS} ${span}s ahead.` : "This period has not begun yet.");
}
