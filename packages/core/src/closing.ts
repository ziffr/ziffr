// When a period of a dashboard is closed (GLOSSARY: Closing Snapshot, Interim Snapshot, Lock; spec 0139): everything on the
// dashboard is in (a Metric with a Workflow is Locked, one without has its values, a calculated one has its inputs in), or
// the dashboard's closing day has passed (the days it waits after a period ends, 5 unless its owner set another, whether or
// not it takes Snapshots by itself). From then on a Snapshot taken by hand is the Closing one.
import { addDays, parseISO } from "date-fns";
import { db } from "./db";
import { formulaInputs } from "./formula";
import { yearStartOf } from "./fiscal-year";
import type { YearStart } from "./periods";
import { metricPeriodsIn, type SnapshotPeriod } from "./snapshot-periods";
import { totalParts } from "./total-parts";
import type { Metric } from "./types";
import { isFinalState } from "./value-state";
import { allRows, getOrdinaryMetrics } from "./workspace-data";
import { isoDay } from "./iso-day";

/** The days a dashboard waits after a period ends when its owner set none. */
export const DEFAULT_WAIT_DAYS = 5;

type Asked = Metric & { workflow_id?: number | null };

/** Which of these Snapshot periods have everything in for the Metrics `ids` (those of a dashboard). A Metric is ready
 * for a period when each of its own periods inside it is Locked or, without a Workflow, has a value that counts (not
 * waiting for approval or sent back). A Derived Metric or a Total is ready when all it is calculated from is, on the
 * dashboard or not. An Archived Metric never blocks; numbers offered by another Workspace are never ready here. A
 * dashboard without Metrics is never complete this way; it waits. Only yes or no comes out, never a value, so the
 * inputs are read whoever asks. A fixed number of reads, whatever the number of Metrics. */
export async function periodsAllIn(ws: string, ids: readonly number[], periods: readonly SnapshotPeriod[], yearStart: YearStart): Promise<Set<string>> {
  const out = new Set<string>();
  if (!ids.length || !periods.length) return out;
  const all = (await getOrdinaryMetrics(ws, { ids })) as Asked[];
  const byId = new Map(all.map((m) => [m.id, m]));
  const bySlug = new Map(all.map((m) => [m.slug, m]));
  const asked = ids.flatMap((id) => byId.get(id) ?? []).filter((m) => !m.archived_at);
  if (!asked.length) return out;
  const { parts } = await totalParts(ws, all, { sees: () => false });
  // Everything the asked Metrics rest on that has values of its own.
  const leaves = new Set<number>();
  const seen = new Set<number>();
  const walk = (m: Asked) => {
    if (seen.has(m.id) || m.archived_at) return;
    seen.add(m.id);
    if (!m.formula) return void leaves.add(m.id);
    const inputs = m.total ? (parts[m.id] ?? []).map((x) => byId.get(x.part)) : formulaInputs(m.formula).map((s) => bySlug.get(s));
    for (const i of inputs) if (i) walk(i);
  };
  asked.forEach(walk);
  const from = periods.map((p) => p.start).sort()[0];
  const to = periods.map((p) => p.end).sort().at(-1)!;
  const leafIds = [...leaves];
  const plain = leafIds.filter((id) => !byId.get(id)!.workflow_id);
  // A year of daily Metrics may hold more rows than one request returns, so read them page by page.
  const [states, values] = await Promise.all([
    leafIds.length ? allRows<{ metric_id: number; period_start: string; state: string; rejected: boolean | null; unapproved: boolean | null }>((a, b) => db().from("period_states").select("metric_id, period_start, state, rejected, unapproved").eq("workspace_id", ws).in("metric_id", leafIds).gte("period_start", from).lte("period_start", to).order("metric_id").order("period_start").range(a, b)) : [],
    plain.length ? allRows<{ metric_id: number; period_start: string }>((a, b) => db().from("observations").select("metric_id, period_start").eq("workspace_id", ws).in("metric_id", plain).gte("period_start", from).lte("period_start", to).order("id").range(a, b)) : [],
  ]);
  const locked = new Set<string>();
  const open = new Set<string>();
  for (const r of states) {
    if (r.state === "locked") locked.add(`${r.metric_id}:${r.period_start}`);
    else if (!isFinalState(r.state) || r.rejected || r.unapproved) open.add(`${r.metric_id}:${r.period_start}`);
  }
  const valued = new Set(values.map((r) => `${r.metric_id}:${r.period_start}`).filter((k) => !open.has(k)));

  for (const p of periods) {
    // `first` and `last` narrow a Total's part to the periods it counts in.
    const ready = (m: Asked, first: string, last: string, path: Set<number>): boolean => {
      if (m.archived_at) return true;
      if (path.has(m.id)) return false;
      if (!m.formula) {
        const inside = metricPeriodsIn(m.period, p, yearStart);
        return inside.length > 0 && inside.filter((s) => s >= first && s <= last).every((s) => locked.has(`${m.id}:${s}`) || valued.has(`${m.id}:${s}`));
      }
      const below = new Set(path).add(m.id);
      if (m.total) {
        const list = parts[m.id] ?? [];
        return list.length > 0 && list.every((x) => {
          const part = byId.get(x.part);
          return x.first > p.end || (x.last !== null && x.last < p.start) || (part !== undefined && ready(part, x.first > first ? x.first : first, x.last !== null && x.last < last ? x.last : last, below));
        });
      }
      const slugs = formulaInputs(m.formula);
      return slugs.length > 0 && slugs.every((s) => {
        const input = bySlug.get(s);
        return input !== undefined && ready(input, first, last, below);
      });
    };
    if (asked.every((m) => ready(m, "0000-01-01", "9999-12-31", new Set()))) out.add(`${p.kind}:${p.start}`);
  }
  return out;
}

/** Which of these periods of a dashboard are closed on `today`, as "kind:start". Its Metrics are given by id. */
export async function closesOn(ws: string, dashboardId: number, metricIds: number[], periods: readonly SnapshotPeriod[], today: string): Promise<Set<string>> {
  const { data: d } = await db().from("dashboards").select("snapshot_wait_days").eq("id", dashboardId).eq("workspace_id", ws).maybeSingle();
  const wait = Number(d?.snapshot_wait_days ?? DEFAULT_WAIT_DAYS);
  const passed = (p: SnapshotPeriod) => today >= isoDay(addDays(parseISO(p.end), wait));
  const out = new Set(periods.filter(passed).map((p) => `${p.kind}:${p.start}`));
  const early = periods.filter((p) => p.end < today && !passed(p));
  if (!early.length || !metricIds.length) return out;
  for (const key of await periodsAllIn(ws, metricIds, early, await yearStartOf(ws))) out.add(key);
  return out;
}
