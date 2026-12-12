// Rolling up a period's Raw Records (GLOSSARY: Raw Record, Period Figure, Lock; spec 0110, ticket 4): at the Lock every Raw Record of the
// period goes and the figure stays; a period that is never locked is rolled into its summary N days after it ends (a Metric's own N, else
// the Workspace's, else 35), and a Lock whose roll-up did not run is caught up. The daily job (`rollUpJob`) does the last two in small
// steps; each step is one database transaction, so a run that stops leaves a period whole, and the next run does it again. It acts for
// no person (the route is the job secret's), reads sealed values only to make the summary, and answers in counts.
import { db } from "./db";
import { openRow } from "./sealed-columns";
import { periodEnd, type Span } from "./periods";
import { summaryOf } from "./raw-fold";
import { rawSettings } from "./raw-settings";
import { sealedFold } from "./record-value";
import { workspaceCipher } from "./workspace-keys";
import { workspaceToday } from "./workspace-clock";
import { DEMO_WORKSPACE_ID } from "./team";

/** After a period locked: its Raw Records go and the figure stays. Quiet when the period is not locked (the database checks under the period's lock); a failure is logged and left to the nightly job. */
export async function rollUpAtLock(metricId: number, period: string): Promise<number> {
  const { data, error } = await db().rpc("roll_up_locked_period", { p_metric: metricId, p_period: period });
  if (error) {
    console.error("Roll-up at the Lock did not run; the nightly job does it:", error.message);
    return 0;
  }
  return Number(data) || 0;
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
        const { rollUpDays } = await rawSettings(m.workspace, c.metric_id);
        if (addDays(periodEnd(c.period_start, m.period), rollUpDays) > todays.get(m.workspace)!) { out.waiting++; continue; }
        if (await foldWhole(m.workspace, c.metric_id, c.period_start)) out.folded++;
      } catch (e) {
        out.failed++;
        console.error(`Roll-up job: period ${c.period_start} of metric ${c.metric_id} was left for tomorrow (${e instanceof Error ? e.message : "unknown reason"}).`);
      }
    }
    if (page.length < PAGE) return out;
  }
}

/** Folds every live value of one open period, and its old summary, into one summary, if the period still holds more than the summary alone. False when there was nothing to fold or the period changed meanwhile. */
export async function foldWhole(workspaceId: string, metricId: number, period: string): Promise<boolean> {
  const cipher = await workspaceCipher(workspaceId);
  const { data } = await db().from("raw_records").select("id, value, value_sealed, summary_part").eq("workspace_id", workspaceId).eq("metric_id", metricId).eq("period_start", period).eq("state", "live").order("id");
  const rows = ((data ?? []) as { id: number; summary_part: string | null }[]).map((r) => ({ id: Number(r.id), part: r.summary_part, value: openRow(cipher, "raw_records", r as Record<string, unknown>).value }));
  const values = rows.filter((r) => r.part === null);
  if (!values.length) return false;
  const summary = summaryOf(rows.filter((r) => r.part !== null));
  // A summary that is not whole, or a value that does not open, is left as it is: nothing is guessed at.
  if (summary === undefined || !rows.every((r) => typeof r.value === "number")) return false;
  const fold = await sealedFold(cipher, rows.map((r) => r.id), summary, values.map((r) => r.value as number));
  const { data: done, error } = await db().rpc("roll_up_period", { p_metric: metricId, p_period: period, p_expect_live: rows.length, p_expect_max: rows[rows.length - 1].id, p_fold: fold });
  if (error) throw new Error("The period could not be rolled up.", { cause: error });
  return done === true;
}
