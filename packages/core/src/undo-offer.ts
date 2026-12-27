/**
 * Where Undo (GLOSSARY: Undo) is offered: the actor's own latest values of one Metric that `undoValue` would take back
 * now. The same checks as the database makes (undo_value), read without holding anything, so that no button is shown
 * that only refuses. The database decides again when the person presses.
 */
import { visibleMetricIds } from "./access";
import type { Actor } from "./actor";
import { db } from "./db";
import { formatValue } from "./format";
import { latestForecast } from "./forecast-values";
import { combinesValues } from "./metric-choices";
import { JANUARY, periodLabel, type YearStart } from "./periods";
import { openRows } from "./sealed-columns";
import { DEMO_WORKSPACE_ID } from "./team";
import type { Metric } from "./types";
import { yearStartOf } from "./fiscal-year";
import { getMetrics } from "./workspace-data";
import { numberStyleOf } from "./workspace-settings";

/** One value the actor may undo, with only what the button and its question need. */
export type UndoOffer = {
  /** The Metric's slug, as `undoValue` takes it. */
  metric: string;
  period: string;
  periodLabel: string;
  /** The value the person is shown, so that two presses never undo two values. */
  recording: number;
  /** The value as the Workspace writes it; null for an addition, whose total says more than the person sent. */
  value: string | null;
  /** Until when it may be undone. */
  until: string;
  /** When it was recorded (the recording's created_at): values recorded seconds apart by one upload are shown as one. */
  recordedAt: string;
};

/** What a Metric's page shows: the offers, newest period first, and how many more values were recorded than are offered. */
export type UndoList = { offers: UndoOffer[]; more: number; moreAtLeast: boolean };

const WINDOW_MS = 24 * 3600_000;
/** The most periods offered at once: each costs a few queries. Beyond it the page says "and N more", truthfully. */
export const MOST_OFFERS = 50;
/** The most recordings read to count the periods. */
const MOST_READ = 500;

type Row = Record<string, unknown>;

/** The rows of a read, or an error: an offer is never made from half an answer. */
function rows({ data, error }: { data: unknown; error: unknown }): Row[] {
  if (error) throw new Error("What may be undone could not be read.", { cause: error });
  return (data ?? []) as Row[];
}

/** The forecast of one period that the person may undo now, or null: the same checks as `undoValue` makes for one. */
async function forecastOffer(ws: string, person: string, metric: Metric, period: string, now: Date): Promise<{ recording: number; value: number; until: string; recordedAt: string } | null> {
  const f = await latestForecast(ws, metric.id, period);
  if (!f || f.submitterId !== person || (f.enteredBy && f.enteredBy !== person) || f.approvedBy) return null;
  const until = Date.parse(f.createdAt) + WINDOW_MS;
  if (until <= now.getTime()) return null;
  const [state, corrections] = await Promise.all([
    db().from("period_states").select("state").eq("workspace_id", ws).eq("metric_id", metric.id).eq("period_start", period).then(rows),
    db().from("thread_messages").select("id, actions!inner(metric_id, period_start)").eq("workspace_id", ws).eq("correction_status", "accepted").eq("actions.metric_id", metric.id).eq("actions.period_start", period).limit(1).then(rows),
  ]);
  if (state[0]?.state === "locked" || corrections.length) return null;
  return { recording: f.seq, value: f.value, until: new Date(until).toISOString(), recordedAt: new Date(f.createdAt).toISOString() };
}

/** The value of one period that the person may undo now, or null. */
async function offerFor(ws: string, person: string, metric: Metric, period: string, now: Date): Promise<{ recording: number; value: number | null; until: string; recordedAt: string } | null> {
  const [r] = rows(await db().from("value_recordings")
    .select("id, observation_id, op, sender_id, refusal, history_mark, value_count, value_created_at, approved_at, created_at, undone_at, raw_condensed, raw_write_id")
    .eq("workspace_id", ws).eq("metric_id", metric.id).eq("period_start", period).order("id", { ascending: false }).limit(1));
  // Nothing recorded: what may stand there is a forecast (spec 0131).
  if (!r) return forecastOffer(ws, person, metric, period, now);
  if (r.sender_id !== person || r.undone_at || r.refusal || r.approved_at) return null;
  // The same two refusals as undo_value: the Raw Records this write replaced were condensed by a Lock (#2849), or were folded / made the fold.
  if (r.raw_condensed) return null;
  if (r.raw_write_id !== null && r.raw_write_id !== undefined) {
    const write = r.raw_write_id as number;
    const [folded, own] = await Promise.all([
      db().from("raw_records").select("id").eq("metric_id", metric.id).eq("period_start", period).eq("fold_write_id", write).limit(1).then(rows),
      db().from("raw_records").select("id").eq("metric_id", metric.id).eq("period_start", period).eq("write_id", write).limit(1).then(rows),
    ]);
    if (folded.length || !own.length) return null;
  }
  const until = Date.parse(String(r.created_at)) + WINDOW_MS;
  if (until <= now.getTime()) return null;

  const [stateRows, actionRows, valueRows] = await Promise.all([
    db().from("period_states").select("state, approval_step, approval_action_id").eq("workspace_id", ws).eq("metric_id", metric.id).eq("period_start", period).then(rows),
    db().from("actions").select("id, status").eq("workspace_id", ws).eq("metric_id", metric.id).eq("period_start", period).then(rows),
    db().from("observations").select("id, value, value_sealed, original_value, original_value_sealed, entered_by, created_at")
      .eq("workspace_id", ws).eq("metric_id", metric.id).eq("period_start", period).order("created_at", { ascending: false }).order("id", { ascending: false }).then(rows),
  ]);
  const state = stateRows[0];
  if (state?.state === "locked") return null;
  if (state?.state === "approval") {
    if (Number(state.approval_step ?? 0) > 0) return null;
    if (actionRows.some((a) => Number(a.id) === Number(state.approval_action_id) && a.status === "closed")) return null;
  }
  const latest = valueRows[0];
  if (!latest || Number(latest.id) !== Number(r.observation_id) || valueRows.length !== Number(r.value_count) || latest.created_at !== r.value_created_at) return null;
  if (latest.original_value !== null || latest.original_value_sealed !== null || latest.entered_by) return null;

  const ids = actionRows.map((a) => Number(a.id));
  const [corrections, history, breakdown] = await Promise.all([
    ids.length ? db().from("thread_messages").select("id").eq("workspace_id", ws).in("action_id", ids).eq("correction_status", "accepted").limit(1).then(rows) : [],
    db().from("observation_history").select("id").eq("observation_id", Number(latest.id)).order("id", { ascending: false }).limit(1).then(rows),
    db().from("breakdown_rows").select("observation_id").eq("observation_id", Number(latest.id)).limit(1).then(rows),
  ]);
  if (corrections.length || breakdown.length || Number(history[0]?.id ?? 0) !== Number(r.history_mark)) return null;

  const [opened] = await openRows("observations", ws, [latest], "display");
  if (typeof opened?.value !== "number") return null;
  return { recording: Number(r.id), value: r.op === "add" || combinesValues(metric) ? null : opened.value, until: new Date(until).toISOString(), recordedAt: new Date(String(r.created_at)).toISOString() };
}

/** What the actor may undo of a Metric now, for one `period` or for all (see {@link undoOfferList}). */
export async function undoOffers(actor: Actor, metricId: number, period?: string, now: Date = new Date()): Promise<UndoOffer[]> {
  return (await undoOfferList(actor, metricId, period, now)).offers;
}

/**
 * How many recorded periods are not offered: `more` counts periods the person recorded that are cut off here (not
 * necessarily undoable), `moreAtLeast` when even the count was cut at `limit` recordings read.
 */
export function moreThanOffered(periods: number, read: number, limit: number = MOST_READ): { more: number; moreAtLeast: boolean } {
  return { more: Math.max(0, periods - MOST_OFFERS), moreAtLeast: read >= limit };
}

/**
 * What the actor may undo of a Metric now, newest period first, and how many more they recorded. Empty for a Metric
 * they do not see, for whoever holds no Token of their own for it, for an Access Key and in a demo.
 */
export async function undoOfferList(actor: Actor, metricId: number, period?: string, now: Date = new Date()): Promise<UndoList> {
  const none: UndoList = { offers: [], more: 0, moreAtLeast: false };
  const ws = actor.workspaceId, person = actor.personId;
  if (actor.key || !person || ws === DEMO_WORKSPACE_ID) return none;
  if (period !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(String(period))) return none;
  const metrics = await getMetrics(ws);
  const metric = metrics.find((m) => m.id === metricId);
  if (!metric || metric.archived_at || !(await visibleMetricIds(ws, person, metrics)).has(metric.id)) return none;

  const since = new Date(now.getTime() - WINDOW_MS).toISOString();
  const recent = db().from("value_recordings").select("id, period_start").eq("workspace_id", ws).eq("metric_id", metric.id).eq("sender_id", person)
    .is("undone_at", null).is("refusal", null).gt("created_at", since);
  const mine = rows(await (period === undefined ? recent : recent.eq("period_start", period)).order("id", { ascending: false }).limit(MOST_READ));
  const ahead = db().from("forecasts").select("period_start").eq("workspace_id", ws).eq("metric_id", metric.id).eq("submitter_id", person).gt("created_at", since);
  mine.push(...rows(await (period === undefined ? ahead : ahead.eq("period_start", period)).limit(MOST_READ)));
  // Newest period first, so a bulk upload reads in the page's own order whatever order it was sent in.
  const all = [...new Set(mine.map((r) => String(r.period_start)))].sort().reverse();
  const periods = all.slice(0, MOST_OFFERS);
  if (!periods.length) return none;
  const tokens = rows(await db().from("tokens").select("metric_id").eq("workspace_id", ws).eq("metric_id", metric.id).eq("submitter_id", person).is("stands_in_for", null).limit(1));
  if (!tokens.length) return none;

  const yearStart: YearStart = metric.period === "quarter" || metric.period === "year" ? await yearStartOf(ws) : JANUARY;
  const style = await numberStyleOf(ws);
  const offers = await Promise.all(periods.map(async (start): Promise<UndoOffer[]> => {
    const found = await offerFor(ws, person, metric, start, now);
    if (!found) return [];
    return [{ metric: metric.slug, period: start, periodLabel: periodLabel(start, metric.period, yearStart), recording: found.recording, value: found.value === null ? null : formatValue(metric, found.value, style), until: found.until, recordedAt: found.recordedAt }];
  }));
  return { offers: offers.flat(), ...moreThanOffered(all.length, mine.length) };
}
