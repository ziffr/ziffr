// Firing Alerts (GLOSSARY: Alert, Delivery, Import, Due Date; spec 0032, ticket #374): after a value counts, or on the
// day after a Due Date, each Alert on the Metric is checked, and one that has become true sends one message through its
// person's Delivery Preference. The rules are alert-rules.ts; this reads the Metric as its page does, keeps each
// Alert's state, and sends. Never on a read, never for an Import, never to someone who cannot see the Metric.
// Security: an Alert message holds only its own Metric's name, period, value, target and change, and a link to the
// Metric's page; the person's sight of the Metric is checked when the Alert is looked at and again at the moment the
// Delivery is made (AGENTS.md rule 3), and a person without it is paused with no message at all. The state change is
// claimed in the database first, so two values at once send one message, and the daily limits are claimed there too.
import { format, parseISO } from "date-fns";
import { visibleMetricIds } from "./access";
import { claimAlertMessage } from "./alert-message-claim";
import { alertHolds, alertStep, isPerPeriod, latestAndPrevious, valueCounts, validCondition, waitsForFinal, type AlertCondition, type AlertKind } from "./alert-rules";
import type { AlertDelivery } from "./alerts";
import type { OfferedMetric } from "./offered-metrics";
import { offersAreOn } from "./accepts-offers";
import { stopOfferedAlert } from "./offered-alert-stop";
import { anyHeld, newServedCache, readServedOffer, type ServedCache } from "./offered-served";
import { attainment, attainmentText, targetFor } from "./compare";
import { batchRead } from "./batch-reads";
import { db } from "./db";
import { isFinalState } from "./value-state";
import { deliverAlert } from "./deliveries";
import { queueAlertFiredToPersonal } from "./webhook-events";
import { changePct } from "./exact";
import { formatChange, formatValue } from "./format";
import { formulaInputs } from "./formula";
import { openRows } from "./sealed-columns";
import { mayPeekWaitingValue } from "./personal-webhook-hearing";
import { openWorkflowRow } from "./workflow-rows";
import { periodLabel, shiftPeriod, type YearStart } from "./periods";
import { yearStartFor } from "./fiscal-year";
import { DEMO_WORKSPACE_ID } from "./team";
import { attainmentMethodOf, numberStyleOf } from "./workspace-settings";
import { allRows, getMetrics, getSeriesOf, getSeriesValues, withInputs } from "./workspace-data";
import { restsOnTotal } from "./totals";
import { restsOfMessage } from "./total-parts";
import type { AttainmentMethod } from "./attainment-method";
import type { NumberStyle } from "./number-style";
import type { Metric, Point } from "./types";

/** The one last message of a person's day, once they have had their limit. */
export const ALERT_LIMIT_NOTE = "More Alerts fired today. Open Ziffr to see them.";

/** An Alert as the check reads it, its level opened. */
type Row = { id: number; person_id: string; metric_id: number; kind: AlertKind; level: string | null; delivery: AlertDelivery; include_unapproved: boolean; paused: "no_access" | null; state: "armed" | "fired"; fired_period: string | null; webhook_ids: string[] };
const COLUMNS = "id, person_id, metric_id, kind, level, delivery, include_unapproved, paused, state, fired_period, webhook_ids";

/** What every Alert on one Metric is checked against: the Metric's latest period as its page shows it. */
export type View = {
  /** The period the check is about. */
  period: string;
  value: string | null;
  previous: string | null;
  /** Whether the value waits for Approval or was sent back. */
  pending: boolean;
  /** Whether the value waits for Approval or was sent back (spec 0107): only who may peek at such a value is told it. */
  waiting?: boolean;
  /** Whether it is a running total that is not final yet (spec 0077); `pending` is then false. */
  soFar?: boolean;
  /** Whether the Workflow still checks or approves that running total: until it is final, a message carries it only to
   * someone who may have a value that waits for Approval. */
  held?: boolean;
  target: { min: number | null; max: number | null; value: number | null };
  due?: string;
  today?: string;
};

/** What is shared by every check of one call. */
export type Ctx = { ws: string; metrics: Metric[]; style: NumberStyle; method: AttainmentMethod; seeing: Map<string, Set<number>> };

/** A number as plain decimal text ("12", "-0.5"), never an exponent: what the rules compare. */
function plain(n: number): string | null {
  if (!Number.isFinite(n)) return null;
  const t = String(n);
  return /e/i.test(t) ? n.toFixed(12).replace(/\.?0+$/, "") : t;
}

/** The Metrics a changed value reaches: the Metric itself and every Derived Metric computed from it, also through
 * another Derived Metric. */
function reached(metrics: readonly Metric[], id: number): Metric[] {
  const out = new Set<number>([id]);
  for (let grew = true; grew;) {
    grew = false;
    const slugs = new Set(metrics.filter((m) => out.has(m.id)).map((m) => m.slug));
    for (const m of metrics) if (m.formula && !out.has(m.id) && formulaInputs(m.formula).some((s) => slugs.has(s))) { out.add(m.id); grew = true; }
  }
  return metrics.filter((m) => out.has(m.id));
}

/** Checks the Alerts of a Metric (and of the Derived Metrics computed from it) after a value counted: recorded, approved,
 * corrected, or recomputed. Called once, from the core's one submit and approval path (workflow-engine.ts), whatever
 * the Source. `imported` is an Import: nothing fires, the Alerts are only brought up to date. `only` limits it to some
 * Alerts, for ones whose sight just came back. `period` is the period whose value counted, which the kinds that wait
 * for a final total look at while a later total is still running. Never throws: a failing check must not fail the
 * value that caused it. */
export async function checkAlerts(metricId: number, opts: { imported?: boolean; only?: number[]; period?: string } = {}): Promise<void> {
  try {
    const row = await batchRead(`metric-ws:${metricId}`, async () => (await db().from("metrics").select("workspace_id").eq("id", metricId).maybeSingle()).data);
    // Nothing is sent from the demo (spec 0032).
    if (!row || row.workspace_id === DEMO_WORKSPACE_ID) return;
    const ws = String(row.workspace_id);
    // Alerts of other Workspaces on this Metric as an Offered Metric (spec 0088 ticket 8): their own check, never throws.
    await checkOfferedAlerts(ws, metricId, { imported: !!opts.imported, only: opts.only });
    // The common case first, cheaply: a Workspace without Alerts has nothing to check.
    if (!(await batchRead(`alerts:${ws}`, async () => (await db().from("alerts").select("id").eq("workspace_id", ws).limit(1)).data))?.length) return;
    const metrics = await getMetrics(ws);
    const ctx: Ctx = { ws, metrics, style: await numberStyleOf(ws), method: await attainmentMethodOf(ws), seeing: new Map() };
    // A calculation over offered numbers has no Alerts in version 1 (spec 0104 decision 5): an Alert it already holds does not fire.
    const hit = reached(metrics, metricId).filter((m) => !m.archived_at && !m.uses_offered_inputs);
    if (!hit.length) return;
    let q = db().from("alerts").select(COLUMNS).eq("workspace_id", ws).in("metric_id", hit.map((m) => m.id)).eq("paused_by_person", false).neq("kind", "missing_after_due").or("paused.is.null,paused.eq.no_access");
    if (opts.only) q = q.in("id", opts.only);
    const { data } = await q;
    if (!data?.length) return;
    const alerts = (await openRows("alerts", ws, data)) as unknown as Row[];
    for (const m of hit) {
      const mine = alerts.filter((a) => a.metric_id === m.id);
      if (!mine.length) continue;
      // A Total is worked out for each Alert's own person; any other Metric once.
      const shared = restsOnTotal(m) ? null : await latestView(ctx, m);
      for (const a of mine) {
        const latest = shared ?? (restsOnTotal(m) ? await latestView(ctx, m, a.person_id) : null);
        let view = latest?.soFar && waitsForFinal(a.kind) ? await finalView(ctx, m, opts.period) : latest;
        // A person who may not have the latest running total yet hears of the period that is final now instead.
        if (view?.held && !(await mayHaveEarly(ctx.ws, a, m, view.period))) view = (await countedView(ctx, m, opts.period)) ?? view;
        if (view) await handle(ctx, m, a, view, !!opts.imported);
      }
    }
  } catch (e) {
    console.error("Alerts could not be checked:", e instanceof Error ? e.message : e);
  }
}

/** The daily check of "not in by its Due Date" for one Metric's working period, which has no value: fires once per
 * period on the day after its Due Date (called from the Workflow run, which knows the period and the Due Date).
 * `today` and `due` are YYYY-MM-DD. Never throws. */
export async function checkMissingAlerts(ws: string, metricId: number, period: string, due: string, today: string): Promise<void> {
  try {
    if (ws === DEMO_WORKSPACE_ID || today <= due) return;
    // Alerts of other Workspaces on this Metric as an Offered Metric: their own check, never throws.
    await checkOfferedMissing(ws, metricId, period, due, today);
    const { data } = await db().from("alerts").select(COLUMNS).eq("workspace_id", ws).eq("metric_id", metricId).eq("kind", "missing_after_due").eq("paused_by_person", false).or("paused.is.null,paused.eq.no_access");
    if (!data?.length) return;
    const metrics = await getMetrics(ws);
    const m = metrics.find((x) => x.id === metricId);
    if (!m || m.archived_at || m.formula) return;
    const ctx: Ctx = { ws, metrics, style: await numberStyleOf(ws), method: await attainmentMethodOf(ws), seeing: new Map() };
    const view: View = { period, value: null, previous: null, pending: false, target: { min: null, max: null, value: null }, due, today };
    for (const a of (await openRows("alerts", ws, data)) as unknown as Row[]) await handle(ctx, m, a, view, false);
  } catch (e) {
    console.error("Alerts could not be checked:", e instanceof Error ? e.message : e);
  }
}

/** What one call shares: the Workspace's Metrics, number style and Attainment method, and who sees what (read lazily). */
export async function alertContext(ws: string): Promise<Ctx> {
  const metrics = await getMetrics(ws);
  return { ws, metrics, style: await numberStyleOf(ws), method: await attainmentMethodOf(ws), seeing: new Map() };
}

/** The Metric's latest period with a value, as an Alert sees it; null without a value. Only the Metric's own periods:
 * a Display Period changes how a chart groups, never what an Alert looks at. */
export async function latestView(ctx: Ctx, m: Metric, person?: string): Promise<View | null> {
  const { series, aims } = await seriesAsRead(ctx, m, person);
  const found = latestAndPrevious(series.map((p) => ({ period: p.period, value: plain(p.value) })));
  if (!found) return null;
  const { latest } = found;
  // Only the period right before counts as "the period before" (the Unusual Value check reads it so).
  const before = shiftPeriod(latest.period, m.period, -1);
  return finishView(ctx, m, latest, found.previous?.period === before ? found.previous.value : null, aims);
}

// A Metric's series as a message about it may use it. SECURITY (AGENTS.md rule 3, spec 0107): this read includes a period waiting for
// approval, because an Alert that includes values not approved yet fires on it (spec 0107 "unchanged firing"); who is told is
// decided below by `include_unapproved` and `mayPeekWaitingValue`, never by this read. A number that rests on a Total is worked out for the one person it
// goes to, and for no one where none is named; `aims` are then the targets added up for them.
async function seriesAsRead(ctx: Ctx, m: Metric, person: string | undefined) {
  const sight = restsOnTotal(m) && person !== undefined ? await seen(ctx, person) : null;
  const aims: Record<number, Point[]> = {};
  const series = await getSeriesOf(ctx.ws, ctx.metrics, [m.id], {}, sight ? { sees: (id) => sight.has(id), aims } : undefined, { withHeld: true });
  return { series: series[m.slug] ?? [], aims };
}

/** The Metric's value for one given period as an Alert sees it, or null when that period has no value any more. Used to
 * build a Webhook's message when it is sent, so what it says is the value as it counts then (a value sent back since is
 * not told); the period is the one a Tell step fired for, not the latest. */
export async function viewAt(ctx: Ctx, m: Metric, period: string, person?: string): Promise<View | null> {
  const { series, aims } = await seriesAsRead(ctx, m, person);
  const points = series.map((p) => ({ period: p.period, value: plain(p.value) }));
  const at = points.find((p) => p.period === period);
  if (!at || at.value === null) return null;
  const before = shiftPeriod(period, m.period, -1);
  return finishView(ctx, m, at, points.find((p) => p.period === before)?.value ?? null, aims);
}

/** While a Metric's latest total is still running, what the kinds that wait for a final one look at (spec 0077): the
 * period that just counted, if it is the latest one whose total no longer runs. Null otherwise. */
export async function finalView(ctx: Ctx, m: Metric, period: string | undefined): Promise<View | null> {
  if (!period) return null;
  const [{ series }, { data, error }] = await Promise.all([
    seriesAsRead(ctx, m, undefined),
    db().from("period_states").select("period_start").eq("metric_id", m.id).eq("so_far", true).eq("state", "submitted"),
  ]);
  if (error) throw new Error("The running totals could not be read.", { cause: error });
  const running = new Set((data ?? []).map((r) => String(r.period_start)));
  const last = series.map((p) => p.period).filter((p) => !running.has(p)).sort().at(-1);
  return last === period ? viewAt(ctx, m, period) : null;
}

/** The period that just counted as finalView gives it, only where its value is final: not one that waits for Approval
 * or was sent back. What takes the place of a later running total for those who may not have that one yet. */
export async function countedView(ctx: Ctx, m: Metric, period: string | undefined): Promise<View | null> {
  const view = await finalView(ctx, m, period);
  return view && !view.pending ? view : null;
}

// SECURITY (AGENTS.md rule 3): whether an Alert's person may have a running total the Workflow still checks or approves:
// they asked for values not approved yet, or may see a waiting one.
async function mayHaveEarly(ws: string, a: Row, m: Metric, period: string): Promise<boolean> {
  return (a.include_unapproved && !restsOnTotal(m)) || mayPeekWaitingValue(ws, a.person_id, m, period);
}

/** What a view needs besides the value itself: whether it waits for Approval, and the target for its period. */
async function finishView(ctx: Ctx, m: Metric, latest: { period: string; value: string | null }, previous: string | null, aims: Record<number, Point[]>): Promise<View> {
  // What it is worked out from, a Total's parts too.
  const inputs = withInputs(ctx.metrics, [m.id]);
  const [{ data: states, error: statesError }, { targets }] = await Promise.all([
    db().from("period_states").select("state, so_far, rejected").in("metric_id", inputs).eq("period_start", latest.period),
    getSeriesValues(ctx.ws, [m.id]),
  ]);
  // Fail closed: a state that cannot be read must not make a waiting value look approved.
  if (statesError) throw new Error("The period states could not be read.", { cause: statesError });
  // Waiting for Approval, or sent back: the value is not approved yet. No state at all (a Metric without a Workflow) counts.
  const open = (states ?? []).filter((s) => !isFinalState(s.state));
  // A running total of the Metric itself is "so far"; what is worked out from one is not approved yet.
  const soFar = !m.formula && inputs.length === 1 && open.length > 0 && open.every((s) => s.state === "submitted" && s.so_far);
  const pending = !soFar && open.length > 0;
  const waiting = (states ?? []).some((s) => s.state === "approval" || s.rejected === true);
  const held = soFar && (await checksOrApproves(ctx.ws, m));
  const t = targetFor(m, latest.period, m.total?.targets === "parts" ? aims[m.id] ?? [] : targets[m.id]);
  return { period: latest.period, value: latest.value, previous, pending, ...(waiting ? { waiting } : {}), ...(soFar ? { soFar, held } : {}), target: { min: t.min === null ? null : Number(t.min), max: t.max === null ? null : Number(t.max), value: t.value === null ? null : Number(t.value) } };
}

/** Whether the Metric's Workflow has a Check or Approve step still to come for a running total. A Workflow that cannot
 * be read counts as one that does, so nothing is sent too widely. */
async function checksOrApproves(ws: string, m: Metric): Promise<boolean> {
  const id = (m as Metric & { workflow_id?: number | null }).workflow_id;
  if (!id) return true;
  const wf = await openWorkflowRow(ws, (await db().from("workflows").select("id, config").eq("id", id).eq("workspace_id", ws).maybeSingle()).data);
  const steps = (wf?.config as { steps?: { type: string }[] } | null)?.steps;
  return !steps || steps.some((s) => s.type === "check" || s.type === "approve");
}

/** The set of Metrics a person sees now, read once per call and person. */
async function seen(ctx: Ctx, person: string): Promise<Set<number>> {
  if (!ctx.seeing.has(person)) ctx.seeing.set(person, await visibleMetricIds(ctx.ws, person, ctx.metrics));
  return ctx.seeing.get(person)!;
}

/** Pauses an Alert whose person cannot see its Metric, with no message: it is only a bookkeeping state. */
async function pauseNoAccess(ws: string, a: Row) {
  if (a.paused === "no_access") return;
  await db().from("alerts").update({ paused: "no_access", no_access_since: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", a.id).eq("workspace_id", ws);
}

/** One Alert against one view: sight first, then the rules, then the claim and the message. */
async function handle(ctx: Ctx, m: Metric, a: Row, view: View, imported: boolean): Promise<void> {
  if (!validCondition(alertConditionOf(a))) return;
  // Without sight of the Metric the Alert says and sends nothing.
  if (!(await seen(ctx, a.person_id)).has(m.id)) return pauseNoAccess(ctx.ws, a);
  let silent = imported;
  if (a.paused === "no_access") {
    // Sight came back: the Alert resumes by being brought up to date silently, as after an Import.
    await db().from("alerts").update({ paused: null, no_access_since: null, updated_at: new Date().toISOString() }).eq("id", a.id).eq("workspace_id", ctx.ws);
    silent = true;
  }
  // A value that waits for Approval is not seen unless the person asked for it: nothing changes until it is approved.
  // A Total is read only once every Metric counted is final, whatever the Alert asks (spec 0058).
  if (view.value !== null && !valueCounts(view.pending ? "pending" : "published", a.include_unapproved && !restsOnTotal(m))) return;
  // SECURITY (AGENTS.md rule 3, spec 0107): a value waiting for Approval or sent back is told only to who may peek at it
  // (the Metric's Owner, its Approvers, whoever submitted it), as a Personal Webhook is. For anyone else the Alert acts as
  // if the value were not there: the switch "include values not approved yet" alone is not enough.
  // A Derived Metric is never told a waiting value of what it is worked out from: its owner does not own the input (as for a Webhook).
  if (view.value !== null && view.waiting && (m.formula || !(await mayPeekWaitingValue(ctx.ws, a.person_id, m, view.period)))) return;
  // The same for the period before: its number is not printed ("Changed from X") to someone who may not peek at it.
  if (view.previous !== null) {
    const before = shiftPeriod(view.period, m.period, -1);
    // Every Metric it is worked out from counts, not only the Metric itself (a Derived Metric's previous rests on its inputs).
    const { data: priors, error } = await db().from("period_states").select("state, rejected").eq("workspace_id", ctx.ws).in("metric_id", withInputs(ctx.metrics, [m.id])).eq("period_start", before);
    if (error) throw new Error("The period before could not be read.", { cause: error });
    const heldBefore = (priors ?? []).some((r) => r.state === "approval" || r.rejected === true);
    if (heldBefore && (m.formula || !(await mayPeekWaitingValue(ctx.ws, a.person_id, m, before)))) view = { ...view, previous: null };
  }
  const c = alertConditionOf(a)!;
  const holds = alertHolds(c, { metric: m, workspaceMethod: ctx.method, value: view.value, previous: view.previous, target: view.target, today: view.today, dueDate: view.due });
  const was = { state: a.state, firedPeriod: a.fired_period };
  const step = alertStep(a.kind, was, holds, view.period, silent);
  // SECURITY (AGENTS.md rule 3): a running total the Workflow still checks or approves goes at once only to a person
  // who may have it early. For anyone else nothing about the Alert's state changes, also not silently (after an Import,
  // or when sight comes back): it neither sends, fires nor arms again, so it is judged when the total is final.
  if (view.held && !(await mayHaveEarly(ctx.ws, a, m, view.period))) return;
  await settleAlert(ctx.ws, a, view.period, step, was, () => send(ctx, m, a, c, view));
}

/** Applies one Alert's step: a fire is claimed first (only the call that changed the row sends), otherwise a change of state is stored. */
async function settleAlert(ws: string, a: Row, period: string, step: ReturnType<typeof alertStep>, was: { state: Row["state"]; firedPeriod: string | null }, send: () => Promise<void>): Promise<void> {
  if (step.fire) {
    const { data: claimed } = await db().rpc("claim_alert_fire", { p_id: a.id, p_ws: ws, p_period: period, p_per_period: isPerPeriod(a.kind) });
    if (claimed === true) await send();
  } else if (step.next.state !== was.state || step.next.firedPeriod !== was.firedPeriod) {
    await db().from("alerts").update({ state: step.next.state, fired_period: step.next.firedPeriod, updated_at: new Date().toISOString() }).eq("id", a.id).eq("workspace_id", ws).eq("state", was.state);
  }
}

/** The condition an Alert row holds, or null when it does not open. */
export function alertConditionOf(a: { kind: AlertKind; level: string | null }): AlertCondition | null {
  const c = a.kind === "at_or_above" || a.kind === "below" ? { kind: a.kind, value: a.level } : a.kind === "share_of_target" || a.kind === "changed_more" ? { kind: a.kind, share: a.level } : { kind: a.kind };
  return validCondition(c) ? c : null;
}

/** Sends the message of a fired Alert, if the person may still see the Metric and the day's limits allow. An Alert
 * over a limit has fired all the same: it shows as fired in the list, without a Delivery. */
async function send(ctx: Ctx, m: Metric, a: Row, c: AlertCondition, view: View): Promise<void> {
  // The moment of sending (AGENTS.md rule 3): sight is asked again, not taken from the earlier check, so a message
  // that leaves is always one the person could have opened.
  const sees = (await visibleMetricIds(ctx.ws, a.person_id, ctx.metrics)).has(m.id);
  if (!sees) return pauseNoAccess(ctx.ws, a);
  // The person's own Personal Webhooks named on the Alert hear the crossing too (spec 0037): their own count and caps, so
  // the day's Alert messages do not stand in their way. The send judges the Alert and the person's sight again.
  if (a.webhook_ids?.length && c.kind !== "missing_after_due") await queueAlertFiredToPersonal(ctx.ws, { id: a.id, personId: a.person_id, webhookIds: a.webhook_ids, metricId: m.id, period: view.period });
  const claim = await claimAlertMessage(ctx.ws, a.person_id);
  if (claim !== "send" && claim !== "note") return;
  const yearStart = await yearStartFor(ctx.ws, m.period);
  const text = claim === "note" ? ALERT_LIMIT_NOTE : alertText(m, c, view, ctx, yearStart);
  // The daily note names no Metric and is not checked for sight when it is sent, so it links to the list only.
  const link = claim === "note" ? "/settings/alerts" : `/metrics/${encodeURIComponent(m.slug)}`;
  // A message that quotes a Total keeps what the periods it quotes counted, so it is judged again when it leaves.
  const quoted = view.previous === null ? [view.period] : [view.period, shiftPeriod(view.period, m.period, -1)];
  const totalRests = claim === "note" ? undefined : await restsOfMessage(ctx.ws, ctx.metrics, m, quoted);
  await deliverAlert(ctx.ws, { recipientId: a.person_id, subject: claim === "note" ? "More Alerts fired today" : `Alert: ${m.name}`, text, link, via: a.delivery === "usual" ? undefined : a.delivery, metricId: claim === "note" ? null : m.id, alertId: claim === "note" ? null : a.id, totalRests });
}

/** "week of 9 Nov 2026" inside a sentence. */
const mid = (label: string) => label.replace(/^Week of/, "week of");

/** What an Alert's message says (spec 0032, "What an Alert message says"): the Metric's name, period, value, target and
 * change as its page shows them, in the Workspace's number style, nothing of any other Metric. Pure. */
export function alertText(m: Pick<Metric, "name" | "period" | "format" | "decimals" | "unit" | "unit_position" | "polarity" | "attainment_method">, c: AlertCondition, v: Pick<View, "period" | "value" | "previous" | "pending" | "soFar" | "target" | "due">, ctx: { style: NumberStyle; method: AttainmentMethod }, yearStart: YearStart): string {
  const at = (n: number | string | null) => formatValue(m, n === null ? null : Number(n), ctx.style);
  const when = mid(periodLabel(v.period, m.period, yearStart));
  const unapproved = v.soFar ? " So far." : v.pending ? " Not approved yet." : "";
  switch (c.kind) {
    case "missing_after_due":
      return `No value yet for ${m.name}, ${when}. ${v.due ? `It was due on ${format(parseISO(v.due), "d MMMM")}.` : "Its Due Date has passed."}`;
    case "share_of_target": {
      const pct = attainment(m as Metric, Number(v.value), v.target, ctx.method);
      return `${m.name} reached ${pct === null ? c.share + " %" : attainmentText(pct, ctx.style)} of its target: ${at(v.value)}${v.target.value === null ? "" : ` of ${at(v.target.value)}`} for ${when}.${unapproved}`;
    }
    case "at_or_above": return `${m.name} reached ${at(c.value)}: ${at(v.value)} for ${when}.${unapproved}`;
    case "below": return `${m.name} fell below ${at(c.value)}: ${at(v.value)} for ${when}.${unapproved}`;
    case "changed_more": {
      const before = mid(periodLabel(shiftPeriod(v.period, m.period, -1), m.period, yearStart));
      const pct = v.previous === null || v.value === null ? null : changePct(Number(v.value), Number(v.previous));
      const how = pct === null || !Number.isFinite(pct) ? `changed from ${at(v.previous)} to ${at(v.value)}` : `${pct >= 0 ? "up" : "down"} ${formatChange(Math.abs(pct), ctx.style, { signed: false })}`;
      return `${m.name} changed more than ${formatChange(Number(c.share), ctx.style, { signed: false })}: ${how} on ${before}.${unapproved}`;
    }
  }
}

// ---- Alerts on an Offered Metric (spec 0088 ticket 8, #1997; GLOSSARY: Alert, Offer, Offered Metric) ----
// The Alert lives in the TARGET Workspace (alerts.workspace_id) and names the source's Metric (metric_id) with
// source_workspace_id. It is fired from the source Metric's own value path (checkAlerts above) and goes through the same state
// and claim as an own Alert (claim_alert_fire: once per value or period) and the same limits and Delivery Preference of the
// target. SECURITY (AGENTS.md rule 3): the values come ONLY from readOfferedMetrics for the Alert's person (audience `member`),
// asked again at the fire and again at the send; any refusal there sends nothing. A message carries the offered Metric's name,
// period and value (and the person's own level), never the source's description, owner, formula, inputs or Workspace name.

type OfferedRow = Row & { workspace_id: string };
type OfferedCtx = Ctx & { served: ServedCache };

/** The most Alerts on offered Metrics one value handles inline. The core has no queue to hand the rest to, so this bounds how
 * long the person recording a value waits for other Workspaces' Alerts; the rest are logged and not fired for this value. */
export const OFFERED_INLINE_CAP = 500;

/** Fires the Alerts other Workspaces hold on this source Metric (and on the Derived Metrics computed from it) as Offered
 * Metrics. Cheap when there are none. Never throws: a failing check must not fail the value that caused it. Only the Alerts
 * on the Metrics this value reaches are read (paged, so no row limit drops one), and each offered Metric is read once per
 * target Workspace, not once per Alert. */
async function checkOfferedAlerts(source: string, metricId: number, opts: { imported: boolean; only?: number[] }): Promise<void> {
  try {
    if (!(await batchRead("offers-on", offersAreOn))) return;
    // The common case first, cheaply: nobody holds an Alert on anything of this Workspace.
    if (!(await batchRead(`offered-alerts:${source}`, async () => (await db().from("alerts").select("id").eq("source_workspace_id", source).limit(1)).data))?.length) return;
    const reachedIds = reached(await getMetrics(source), metricId).filter((m) => !m.archived_at && !m.uses_offered_inputs).map((m) => m.id);
    if (!reachedIds.length) return;
    const data = await allRows<Record<string, unknown>>((from, to) => {
      let q = db().from("alerts").select(`${COLUMNS}, workspace_id`).eq("source_workspace_id", source).in("metric_id", reachedIds).eq("paused_by_person", false).is("paused", null).neq("kind", "missing_after_due").order("id");
      if (opts.only) q = q.in("id", opts.only);
      return q.range(from, to);
    });
    if (data.length > OFFERED_INLINE_CAP) console.error(`Alerts on offered Metrics: ${data.length - OFFERED_INLINE_CAP} not checked for this value (cap ${OFFERED_INLINE_CAP}).`);
    const rows = data.slice(0, OFFERED_INLINE_CAP);
    for (const target of [...new Set(rows.map((r) => String(r.workspace_id)))]) {
      const opened = (await openRows("alerts", target, rows.filter((r) => String(r.workspace_id) === target))) as unknown as OfferedRow[];
      const ctx: OfferedCtx = { ws: target, metrics: [], style: await numberStyleOf(target), method: await attainmentMethodOf(target), seeing: new Map(), served: newServedCache() };
      for (const a of opened) {
        try { await handleOffered(ctx, a, opts.imported); } catch (e) { console.error("An Alert on an offered Metric could not be checked:", e instanceof Error ? e.message : e); }
      }
    }
  } catch (e) {
    console.error("Alerts on offered Metrics could not be checked:", e instanceof Error ? e.message : e);
  }
}

/** The "not in by its Due Date" Alerts other Workspaces hold on this source Metric as an Offered Metric. Called only for a
 * period the source has no value at all for, so a value that still waits for Approval sends nothing. Writes nothing to the
 * source. The source's Due Date is not part of an Offer, so the message does not name it. A target that is closed or still
 * being imported is skipped. Never throws. */
async function checkOfferedMissing(source: string, metricId: number, period: string, due: string, today: string): Promise<void> {
  try {
    if (!(await batchRead("offers-on", offersAreOn))) return;
    const data = await allRows<Record<string, unknown>>((from, to) => db().from("alerts").select(`${COLUMNS}, workspace_id`).eq("source_workspace_id", source).eq("metric_id", metricId).eq("kind", "missing_after_due").eq("paused_by_person", false).is("paused", null).order("id").range(from, to));
    if (!data.length) return;
    const m = (await getMetrics(source)).find((x) => x.id === metricId);
    if (!m || m.archived_at || m.formula || m.uses_offered_inputs) return;
    if (data.length > OFFERED_INLINE_CAP) console.error(`Alerts on offered Metrics: ${data.length - OFFERED_INLINE_CAP} not checked for a missing value (cap ${OFFERED_INLINE_CAP}).`);
    const rows = data.slice(0, OFFERED_INLINE_CAP);
    for (const target of [...new Set(rows.map((r) => String(r.workspace_id)))]) {
      if (await anyHeld([target])) continue;
      const opened = (await openRows("alerts", target, rows.filter((r) => String(r.workspace_id) === target))) as unknown as OfferedRow[];
      const ctx: OfferedCtx = { ws: target, metrics: [], style: await numberStyleOf(target), method: await attainmentMethodOf(target), seeing: new Map(), served: newServedCache() };
      for (const a of opened) {
        try {
          const c = alertConditionOf(a);
          const o = c?.kind === "missing_after_due" ? await readForAlert(ctx, a) : null;
          if (!c || !o || o.series.some((p) => p.period === period)) continue;
          const view: View = { period, value: null, previous: null, pending: false, target: { min: null, max: null, value: null } };
          const holds = alertHolds(c, { metric: wordsOf(o) as Metric, workspaceMethod: ctx.method, value: null, previous: null, target: view.target, today, dueDate: due });
          const was = { state: a.state, firedPeriod: a.fired_period };
          await settleAlert(ctx.ws, a, period, alertStep(a.kind, was, holds, period, false), was, () => sendOffered(ctx, a, c, view));
        } catch (e) { console.error("An Alert on an offered Metric could not be checked:", e instanceof Error ? e.message : e); }
      }
    }
  } catch (e) {
    console.error("Alerts on offered Metrics could not be checked:", e instanceof Error ? e.message : e);
  }
}

/** The offered Metric as the Alert's person reads it now, or null (also: sent nothing, and the Alert stopped only when the
 * Offer ended for good). A Guest, someone who left, or a refusal that may pass is only skipped: nothing is sent, nothing stopped. */
async function readForAlert(ctx: OfferedCtx, a: Row): Promise<OfferedMetric | null> {
  const r = await readServedOffer(ctx.ws, a.person_id, a.metric_id, ctx.served);
  if (r.state === "ended") await stopOfferedAlert(ctx.ws, a);
  return r.state === "served" ? r.offered : null;
}

/** The view of the offered Metric's latest final value: nothing pending or running (the Offer carries final values only). */
/** The target of one period as for an own Metric: the carried Target Series, else the range. */
function offeredTarget(o: OfferedMetric, period: string): View["target"] {
  const t = targetFor(o, period, o.target_series);
  return { min: t.min === null ? null : Number(t.min), max: t.max === null ? null : Number(t.max), value: t.value === null ? null : Number(t.value) };
}

function offeredView(o: OfferedMetric): View | null {
  const found = latestAndPrevious(o.series.map((p) => ({ period: p.period, value: plain(p.value) })));
  if (!found) return null;
  const before = shiftPeriod(found.latest.period, o.period, -1);
  return { period: found.latest.period, value: found.latest.value, previous: found.previous?.period === before ? found.previous.value : null, pending: false, target: offeredTarget(o, found.latest.period) };
}

/** The view of the offered Metric at one given period (the one an Alert fired for), or null when that period has no final value now. */
export function offeredViewAt(o: OfferedMetric, period: string): View | null {
  const points = o.series.map((p) => ({ period: p.period, value: plain(p.value) }));
  const at = points.find((p) => p.period === period);
  if (!at || at.value === null) return null;
  const before = shiftPeriod(period, o.period, -1);
  return { period, value: at.value, previous: points.find((p) => p.period === before)?.value ?? null, pending: false, target: offeredTarget(o, period) };
}

/** What alertText needs of an offered Metric: its words and how to write its numbers, nothing else. */
export const wordsOf = (o: OfferedMetric) => ({ name: o.name, period: o.period, format: o.format, decimals: o.decimals, unit: o.unit, unit_position: o.unit_position, polarity: o.polarity, attainment_method: null }) as Pick<Metric, "name" | "period" | "format" | "decimals" | "unit" | "unit_position" | "polarity" | "attainment_method">;

/** One Alert on an Offered Metric against its Metric's latest final value, with the same rules and claim as handle(). */
async function handleOffered(ctx: OfferedCtx, a: OfferedRow, imported: boolean): Promise<void> {
  const c = alertConditionOf(a);
  if (!c || c.kind === "missing_after_due") return;
  const o = await readForAlert(ctx, a);
  if (!o) return;
  const view = offeredView(o);
  if (!view || view.value === null) return;
  const holds = alertHolds(c, { metric: wordsOf(o) as Metric, workspaceMethod: ctx.method, value: view.value, previous: view.previous, target: view.target });
  const was = { state: a.state, firedPeriod: a.fired_period };
  const step = alertStep(a.kind, was, holds, view.period, imported);
  await settleAlert(ctx.ws, a, view.period, step, was, () => sendOffered(ctx, a, c, view));
}

/** Sends the message of a fired Alert on an Offered Metric: the Offer is asked again at this moment, then the target's daily
 * limits, then the person's Delivery Preference (Quiet Hours included, as the Delivery holds it). The link opens the Alerts
 * list, never a Metric of the source. The Delivery is checked once more as it leaves (internal/delivery-send.ts). */
async function sendOffered(ctx: OfferedCtx, a: OfferedRow, c: AlertCondition, view: View): Promise<void> {
  const o = await readForAlert(ctx, a);
  if (!o) return;
  // The person's own Personal Webhooks named on the Alert (spec 0088 ticket 11): queued here, judged at the send, which asks the
  // Offer's beyond-members switch again and says in the Webhook's log when it is off. The row holds ids only.
  if (a.webhook_ids?.length) await queueAlertFiredToPersonal(ctx.ws, { id: a.id, personId: a.person_id, webhookIds: a.webhook_ids, metricId: o.id, period: view.period });
  const claim = await claimAlertMessage(ctx.ws, a.person_id);
  if (claim !== "send" && claim !== "note") return;
  const text = claim === "note" ? ALERT_LIMIT_NOTE : alertText(wordsOf(o), c, view, ctx, await yearStartFor(ctx.ws, o.period));
  await deliverAlert(ctx.ws, { recipientId: a.person_id, subject: claim === "note" ? "More Alerts fired today" : `Alert: ${o.name}`, text, link: "/settings/alerts", via: a.delivery === "usual" ? undefined : a.delivery, metricId: claim === "note" ? null : o.id, alertId: claim === "note" ? null : a.id });
}
