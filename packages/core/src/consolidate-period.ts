// Consolidating a period by hand (GLOSSARY: Raw Record, Period Figure, In-period Aggregation, Lock; spec 0110, ticket 5): the
// readings a period still holds as Raw Records become one summary, the figure stays. First a preview that writes nothing and says in
// numbers what goes and what stays; then a confirmation that names the preview it was given, so a reading that arrived meanwhile
// is never folded unseen. The fold itself is the roll-up's (`foldWhole`): the same database step as the Lock's and the nightly job.
// Security: who may do this is who may set the Metric's Retention (an Owner, an Admin or the Metric's owner; never a Guest, a key or
// the demo). The preview shows the figure and the summary of a Metric the person sees and may change, and nothing of a period
// waiting for Approval or rejected (a number nobody has vouched for). Ids and the period come from a browser: shapes are checked here.
import { visibleMetricIds } from "./access";
import { Forbidden, type Actor } from "./actor";
import { ARCHIVED_REFUSAL } from "./archived-metrics";
import { audit } from "./audit-log";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { yearStartOf } from "./fiscal-year";
import { figureOfWithSummary, type InPeriodAggregation } from "./period-aggregation";
import { periodEnd, periodStart } from "./periods";
import { foldInto, foldKeepsFigure, type Summary } from "./raw-fold";
import { foldWhole, liveRawOf } from "./raw-roll-up";
import { aggregationOf } from "./record-value";
import { workspaceToday } from "./workspace-clock";
import { getMetrics } from "./workspace-data";
import type { Metric } from "./types";

/** What a preview says: how many readings become one figure, the figure, and what stays readable. */
export type ConsolidationPreview = {
  ok: true;
  metricId: number;
  period: string;
  /** The readings that are folded now, and the readings an earlier fold already holds. */
  readings: number;
  alreadyFolded: number;
  /** How the Metric makes a period's figure (its In-period Aggregation). */
  kind: InPeriodAggregation;
  /** The Period Figure after, which is the figure now (a fold that would change it is not offered). */
  figure: number;
  /** What stays readable of the readings after the fold. */
  stays: Pick<Summary, "first" | "last" | "min" | "max" | "count" | "sum">;
  /** True while the period is not over: later readings start counting again from the figure. */
  open: boolean;
  /** Names the Raw Records the person was shown; the confirmation must give it back. */
  token: string;
};

/** Why nothing is offered, in words for the person. */
export type ConsolidationRefusal = { ok: false; why: string };

const TOKEN = /^\d{1,9}:\d{1,15}$/;
const PERIOD = /^\d{4}-\d{2}-\d{2}$/;
const NOTHING = "This period has no readings to consolidate.";

/** The Metric, when the actor sees it and may change it: Owners, Admins and the Metric's own owner; never a Guest, a key or the demo. A hidden, a foreign and a missing Metric are refused alike. */
async function changeableMetric(actor: Actor, metricId: number): Promise<Metric> {
  refuseInDemo(actor);
  if (actor.key || !Number.isInteger(metricId)) throw new Forbidden();
  const metrics = await getMetrics(actor.workspaceId);
  const m = metrics.find((x) => x.id === metricId);
  if (!m || !(await visibleMetricIds(actor.workspaceId, actor.personId, metrics)).has(m.id)) throw new Forbidden();
  if (!(actor.role === "owner" || actor.role === "admin" || (actor.role !== "guest" && m.owner_id === actor.personId))) throw new Forbidden("Only Owners, Admins and the Metric's owner consolidate readings.");
  return m;
}

/** Whether the actor may consolidate this Metric's readings, for showing the button; the core checks again. */
export async function canConsolidate(actor: Actor, metricId: number): Promise<boolean> {
  return changeableMetric(actor, metricId).then(() => true, () => false);
}

/** The preview of consolidating one period of one Metric, or why it is not offered. Writes nothing. Throws Forbidden for who may not. */
export async function consolidationPreview(actor: Actor, metricId: number, period: string): Promise<ConsolidationPreview | ConsolidationRefusal> {
  const m = await changeableMetric(actor, metricId);
  if (typeof period !== "string" || !PERIOD.test(period) || Number.isNaN(Date.parse(`${period}T00:00:00Z`))) return { ok: false, why: "That is not a period of this Metric." };
  if (periodStart(period, m.period, await yearStartOf(actor.workspaceId)) !== period) return { ok: false, why: "That is not a period of this Metric." };
  if (m.archived_at) return { ok: false, why: ARCHIVED_REFUSAL };
  const ws = actor.workspaceId;
  const { data: state, error } = await db().from("period_states").select("state, rejected, unapproved").eq("workspace_id", ws).eq("metric_id", m.id).eq("period_start", period).maybeSingle();
  if (error) throw new Error("The period could not be read. Try again in a moment.");
  // A number nobody has vouched for is not shown, not even to the person who changes the Metric: the held periods of `heldPeriods`.
  if (state?.state === "approval") return { ok: false, why: "This period is waiting for Approval. Consolidate its readings once it is decided." };
  if (state?.unapproved) return { ok: false, why: "This period is waiting for Approval. Consolidate its readings once it is decided." };
  if (state?.rejected) return { ok: false, why: "This period's value was rejected. Consolidate its readings once a new value is in." };
  const { rows, values, summary, whole, withSet } = await liveRawOf(ws, m.id, period);
  if (withSet) return { ok: false, why: "A Feed sends this period as a whole set, so its readings are not consolidated." };
  if (!values.length) return { ok: false, why: NOTHING };
  if (!whole) return { ok: false, why: "These readings cannot be consolidated safely, so they stay as they are." };
  const kind = await aggregationOf(m.id);
  // A fold that would change the figure, even in its last digit, is never made.
  if (!kind || !foldKeepsFigure(kind, summary, values, [])) return { ok: false, why: "Consolidating these readings would change the figure, so they stay as they are." };
  const figure = figureOfWithSummary(kind, summary, values);
  if (figure === null) return { ok: false, why: NOTHING };
  const after = foldInto(summary, values);
  const today = await workspaceToday(ws);
  return {
    ok: true, metricId: m.id, period, kind, readings: values.length, alreadyFolded: summary?.count ?? 0, figure,
    stays: { first: after.first, last: after.last, min: after.min, max: after.max, count: after.count, sum: after.sum },
    open: state?.state !== "locked" && today <= periodEnd(period, m.period),
    token: `${rows.length}:${rows[rows.length - 1].id}`,
  };
}

/** What a consolidation did: the readings that became one figure. */
export type Consolidated = { ok: true; readings: number; figure: number } | ConsolidationRefusal;

/** Consolidates one period's readings, if they are still the ones the preview with this `token` showed. Audited; sends nothing. A locked period is allowed (its readings are normally gone at the Lock already). Throws Forbidden for who may not. */
export async function consolidatePeriod(actor: Actor, metricId: number, period: string, token: string): Promise<Consolidated> {
  const m = await changeableMetric(actor, metricId);
  if (typeof token !== "string" || !TOKEN.test(token)) return { ok: false, why: "The preview is out of date. Look at it again." };
  const preview = await consolidationPreview(actor, metricId, period);
  if (!preview.ok) return preview;
  const [live, max] = token.split(":").map(Number);
  const { data: state } = await db().from("period_states").select("state").eq("workspace_id", actor.workspaceId).eq("metric_id", m.id).eq("period_start", period).maybeSingle();
  if (preview.token !== token) return { ok: false, why: "Readings arrived or changed since the preview. Look at it again." };
  const done = await foldWhole(actor.workspaceId, m.id, period, state?.state === "locked", { live, max });
  if (!done) return { ok: false, why: "The period changed while you were deciding. Nothing was consolidated. Look at it again." };
  await audit(actor, { kind: "metric.readings_consolidated", object: { type: "metric", id: m.id, name: m.name }, details: { period, readings: preview.readings } });
  return { ok: true, readings: preview.readings, figure: preview.figure };
}
