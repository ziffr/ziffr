// When a period of a dashboard is closed (GLOSSARY: Closing Snapshot, Interim Snapshot, Lock; spec 0139): everything on the
// dashboard is Locked, or the dashboard's closing day has passed (the days it waits after a period ends, 5 unless its
// owner set another, whether or not it takes Snapshots by itself). From then on a Snapshot taken by hand is the Closing one.
import { addDays, parseISO } from "date-fns";
import { db } from "./db";
import { yearStartOf } from "./fiscal-year";
import type { YearStart } from "./periods";
import { metricPeriodsIn, type SnapshotPeriod } from "./snapshot-periods";
import type { Period } from "./types";
import { allRows } from "./workspace-data";
import { isoDay } from "./iso-day";

/** The days a dashboard waits after a period ends when its owner set none. */
export const DEFAULT_WAIT_DAYS = 5;

/** Whether every Metric on the dashboard is Locked for every one of its periods inside the Snapshot period: for a
 * year of monthly Metrics all twelve months, of daily ones every day. A dashboard without Metrics is never complete
 * this way; it waits. */
export async function allLocked(ws: string, metrics: { id: number; period: Period }[], p: SnapshotPeriod, yearStart: YearStart): Promise<boolean> {
  if (!metrics.length) return false;
  // A year of daily Metrics may hold more Locks than one request returns, so read them page by page.
  const rows = await allRows<{ metric_id: number; period_start: string }>((from, to) => db().from("period_states").select("metric_id, period_start").eq("workspace_id", ws).eq("state", "locked").in("metric_id", metrics.map((m) => m.id)).gte("period_start", p.start).lte("period_start", p.end).order("metric_id").order("period_start").range(from, to));
  const locked = new Set(rows.map((r) => `${r.metric_id}:${r.period_start}`));
  return metrics.every((m) => {
    const inside = metricPeriodsIn(m.period, p, yearStart);
    return inside.length > 0 && inside.every((s) => locked.has(`${m.id}:${s}`));
  });
}

/** Which of these periods of a dashboard are closed on `today`, as "kind:start". Its Metrics are given by id. */
export async function closesOn(ws: string, dashboardId: number, metricIds: number[], periods: readonly SnapshotPeriod[], today: string): Promise<Set<string>> {
  const { data: d } = await db().from("dashboards").select("snapshot_wait_days").eq("id", dashboardId).eq("workspace_id", ws).maybeSingle();
  const wait = Number(d?.snapshot_wait_days ?? DEFAULT_WAIT_DAYS);
  const passed = (p: SnapshotPeriod) => today >= isoDay(addDays(parseISO(p.end), wait));
  const out = new Set(periods.filter(passed).map((p) => `${p.kind}:${p.start}`));
  const early = periods.filter((p) => p.end < today && !passed(p));
  if (!early.length || !metricIds.length) return out;
  const [{ data: metrics }, yearStart] = await Promise.all([db().from("metrics").select("id, period").eq("workspace_id", ws).in("id", metricIds), yearStartOf(ws)]);
  for (const p of early) if (await allLocked(ws, (metrics ?? []) as { id: number; period: Period }[], p, yearStart)) out.add(`${p.kind}:${p.start}`);
  return out;
}
