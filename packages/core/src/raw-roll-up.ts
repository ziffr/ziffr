// Rolling up a period's Raw Records (GLOSSARY: Raw Record, Period Figure, Lock; spec 0110, ticket 4): at the Lock every Raw Record of the
// period is folded into its one summary and the rest goes, the figure stays; a period that is never locked is rolled into its summary N days after it ends (a Metric's own N, else
// the Workspace's, else 35), and a Lock whose roll-up did not run is caught up. The daily job (`rollUpJob`) does the last two in small
// steps; each step is one database transaction, so a run that stops leaves a period whole, and the next run does it again. It acts for
// no person (the route is the job secret's), reads sealed values only to make the summary, and answers in counts.
import { db } from "./db";
import { openRow } from "./sealed-columns";
import { periodEnd, type Span } from "./periods";
import { foldKeepsFigure, summaryOf, type Summary } from "./raw-fold";
import { rawSettings } from "./raw-settings";
import { aggregationOf, sealedFold } from "./record-value";
import { workspaceCipher } from "./workspace-keys";
import { workspaceToday } from "./workspace-clock";
import { mustRead } from "./workspace-data";
import { DEMO_WORKSPACE_ID } from "./team";

/** After a period locked: its values are folded into the period's one summary (so a value after an unlock still gives the exact figure) and the Raw Records that are no longer live go; the figure stays. Quiet when the period is not locked (the database checks under the period's lock); a failure is logged and left to the nightly job. Returns what it folded or removed. */
export async function rollUpAtLock(metricId: number, period: string): Promise<number> {
  try {
    const { data: m } = await db().from("metrics").select("workspace_id").eq("id", metricId).maybeSingle();
    const folded = m ? await foldWhole(m.workspace_id as string, metricId, period, true) : false;
    const { data, error } = await db().rpc("roll_up_locked_period", { p_metric: metricId, p_period: period });
    if (error) throw new Error("The period's Raw Records could not be rolled up.", { cause: error });
    return (Number(data) || 0) + (folded ? 1 : 0);
  } catch (e) {
    console.error("Roll-up at the Lock did not run; the nightly job does it:", e instanceof Error ? e.message : "unknown reason");
    return 0;
  }
}

/** What one job run did, in counts. */
export type RollUpResult = { lockedRolledUp: number; folded: number; waiting: number; failed: number };

const PAGE = 200;
const MAX_CALL_MS = 8 * 60_000;
const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** The daily job: periods that are locked and still hold Raw Records are rolled up; periods that ended N days ago and were never locked are folded into their summary. Resumes by itself: whatever is left is found again tomorrow. */
export async function rollUpJob(now = new Date()): Promise<RollUpResult> {
  const out: RollUpResult = { lockedRolledUp: 0, folded: 0, waiting: 0, failed: 0 };
  const started = Date.now();
  const metrics = new Map<number, { workspace: string; period: Span } | null>();
  const todays = new Map<string, string>();
  const settings = new Map<number, Awaited<ReturnType<typeof rawSettings>>>();
  let after: { metric: number; period: string } = { metric: 0, period: "0001-01-01" };
  for (;;) {
    if (Date.now() - started > MAX_CALL_MS) return out;
    const { data, error } = await db().rpc("rollup_candidates", { p_after_metric: after.metric, p_after_period: after.period, p_limit: PAGE });
    if (error) throw new Error("The roll-up job could not read the periods.", { cause: error });
    const page = (data ?? []) as { metric_id: number; period_start: string; locked: boolean }[];
    for (const c of page) {
      after = { metric: c.metric_id, period: c.period_start };
      try {
        if (c.locked) {
          if ((await rollUpAtLock(c.metric_id, c.period_start)) > 0) out.lockedRolledUp++;
          continue;
        }
        if (!metrics.has(c.metric_id)) {
          const { data: m } = await db().from("metrics").select("workspace_id, period").eq("id", c.metric_id).maybeSingle();
          metrics.set(c.metric_id, m ? { workspace: m.workspace_id as string, period: m.period as Span } : null);
        }
        const m = metrics.get(c.metric_id);
        // The demo's rows are the visitors' to change and are never rolled up.
        if (!m || m.workspace === DEMO_WORKSPACE_ID) continue;
        if (!todays.has(m.workspace)) todays.set(m.workspace, await workspaceToday(m.workspace, now));
        if (!settings.has(c.metric_id)) settings.set(c.metric_id, await rawSettings(m.workspace, c.metric_id));
        const { rollUpDays } = settings.get(c.metric_id)!;
        if (addDays(periodEnd(c.period_start, m.period), rollUpDays) > todays.get(m.workspace)!) { out.waiting++; continue; }
        if (await foldWhole(m.workspace, c.metric_id, c.period_start, false)) out.folded++;
      } catch (e) {
        out.failed++;
        console.error(`Roll-up job: period ${c.period_start} of metric ${c.metric_id} was left for tomorrow (${e instanceof Error ? e.message : "unknown reason"}).`);
      }
    }
    if (page.length < PAGE) return out;
  }
}

/** The live Raw Records of one period as the fold sees them: the loose values (oldest first), the one summary they would join and the newest id; `whole` is false when a summary is not whole or a value does not open (nothing is then guessed at). Reads sealed values to count and compute only; the caller decides who may be told what. */
export async function liveRawOf(workspaceId: string, metricId: number, period: string): Promise<{ rows: { id: number; part: string | null; value: unknown }[]; values: number[]; summary: Summary | null; whole: boolean; withSet: boolean }> {
  const cipher = await workspaceCipher(workspaceId);
  // Read in pages: one answer is capped by the API's row limit (1,000 on a self-hosted Installation), and a part of a period must never pass for all of it. Each page starts after the last id (not at an offset): an Undo between two pages then cannot make a row slip through.
  const data: Record<string, unknown>[] = [];
  for (let after = 0; ; after = Number(data[data.length - 1].id)) {
    const { data: rowsRead } = await mustRead(db().from("raw_records").select("id, value, value_sealed, summary_part, feed_id").eq("workspace_id", workspaceId).eq("metric_id", metricId).eq("period_start", period).eq("state", "live").gt("id", after).order("id").limit(1000), "The period's readings could not be read. Try again in a moment.");
    const page = (rowsRead ?? []) as Record<string, unknown>[];
    if (!page.length) break;
    data.push(...page);
  }
  // A Feed's State set is a summary of its own: a period that holds one is not folded (the set would be taken for the period's old summary and counted twice when the Feed sent it again), so nothing is offered to fold.
  if (data.some((r) => (r as { feed_id: string | null }).feed_id !== null)) return { rows: [], values: [], summary: null, whole: false, withSet: true };
  const rows = data.map((r) => ({ id: Number(r.id), part: r.summary_part as string | null, value: openRow(cipher, "raw_records", r).value }));
  const summary = summaryOf(rows.filter((r) => r.part !== null));
  const whole = summary !== undefined && rows.every((r) => typeof r.value === "number");
  return { rows, values: rows.filter((r) => r.part === null).map((r) => r.value as number), summary: summary ?? null, whole, withSet: false };
}

/** Folds every live value of one period (an open one, or a locked one when `locked`), and its old summary, into one summary, if the period still holds more than the summary alone. False when there was nothing to fold, the fold would not keep the figure exactly (the Raw Records then stay as they are), the period changed meanwhile or, when `expect` is given, no longer holds the Raw Records the person was shown (same count, same newest id). */
export async function foldWhole(workspaceId: string, metricId: number, period: string, locked: boolean, expect?: { live: number; max: number }): Promise<boolean> {
  const cipher = await workspaceCipher(workspaceId);
  const { rows, values: all, summary, whole } = await liveRawOf(workspaceId, metricId, period);
  if (!all.length || !whole) return false;
  if (expect && (rows.length !== expect.live || rows[rows.length - 1].id !== expect.max)) return false;
  const kind = await aggregationOf(metricId);
  // The summary keeps the exact total as two doubles: a fold that would not give the same figure to the last digit is not made.
  if (!kind || !foldKeepsFigure(kind, summary, all, [])) return false;
  const fold = await sealedFold(cipher, rows.map((r) => r.id), summary, all);
  const { data: done, error } = await db().rpc("roll_up_period", { p_metric: metricId, p_period: period, p_expect_live: rows.length, p_expect_max: rows[rows.length - 1].id, p_fold: fold, p_locked: locked });
  if (error) throw new Error("The period could not be rolled up.", { cause: error });
  return done === true;
}
