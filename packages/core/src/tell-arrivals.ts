// The two Tell conditions that wait for nothing but the value itself (GLOSSARY: Tell; issue #3510): "a value arrives"
// (once per period for each Metric of the Workflow) and "all values are in" (once per period for the Workflow). Once per
// period is held by unique indexes on tell_claims, not by reading first; an Import claims without telling, and the
// database seeds claims for periods that counted before the step or the Metric's place in the Workflow existed.
// Security (AGENTS.md rule 3): only published or approved values count (a running total as early as for the other Tell
// conditions). A message is about the numbers listed in tell_message_rows, and its words are written from those its
// recipient may see, when it is made and again as it leaves: it names, counts and links nothing else, and a person who
// sees none of them gets nothing. What a quoted Total counted is kept with the words, so the Outbox judges them again.
import { visibleMetricIds } from "./access";
import { alertContext, viewAt, ALERT_LIMIT_NOTE, type Ctx, type View } from "./alert-firing";
import { claimAlertMessage } from "./alert-message-claim";
import { db } from "./db";
import { deliverAlert, plainBody } from "./deliveries";
import { formatValue } from "./format";
import { periodLabel } from "./periods";
import { yearStartFor } from "./fiscal-year";
import { sealedPatch } from "./sealed-columns";
import { mayPeekWaitingValue } from "./personal-webhook-hearing";
import { restsOfMessage } from "./total-parts";
import { mayReadMessage, type Rests } from "./total-views";
import { queueAlertFired } from "./webhook-events";
import { getMetrics } from "./workspace-data";
import { arrivalKind, dueDate } from "./workflow-rules";
import { allMayHearEarly, tellRecipients, type TellStep } from "./tell-firing";
import type { Metric, WorkflowStep } from "./types";

/** How long a new message waits before it may leave, so that values submitted one after another go out in one. */
const GATHER_MS = 60_000;
/** The most numbers one message writes out; the rest are counted. */
const LINES = 20;

/** Checks the arrival steps of a Workflow after a value of `m` for `period` was written. */
export async function checkArrivals(ctx: Ctx, m: Metric, workflowId: number, config: { steps?: WorkflowStep[] }, steps: TellStep[], period: string, imported: boolean): Promise<void> {
  const arrivals = steps.filter((s) => arrivalKind(s) && typeof s.id === "string");
  if (!arrivals.length) return;
  const view = await viewAt(ctx, m, period);
  if (!view) return;
  for (const step of arrivals) {
    if (arrivalKind(step) === "value_arrives") await valueArrived(ctx, m, workflowId, step, view, imported);
    else await allValuesIn(ctx, m, workflowId, config, step, view, imported);
  }
}

/** True for the one call that claims; a second is refused by the unique index. */
async function claim(row: { workflow_id: number; step_id: string; metric_id?: number; span?: string; period_start: string; workspace_id: string }): Promise<boolean> {
  const { error } = await db().from("tell_claims").insert(row);
  if (error && error.code !== "23505") throw new Error("What was told could not be kept.", { cause: error });
  return !error;
}

async function valueArrived(ctx: Ctx, m: Metric, workflowId: number, step: TellStep, view: View, imported: boolean): Promise<void> {
  const row = { workflow_id: workflowId, step_id: step.id, metric_id: m.id, period_start: view.period, workspace_id: ctx.ws };
  // Never for an Import, and no later replacement of what it brought either.
  if (imported) return void (await claim(row));
  // Waiting for Approval, or a running total that not all reached may have yet: told when that changes.
  if (view.pending || (view.held && !(await allMayHearEarly(ctx, m, workflowId, step, view.period)))) return;
  if (!(await claim(row))) return;
  if (step.webhooks?.length) await queueAlertFired(ctx.ws, step.webhooks, { workflowId, stepId: step.id, metricId: m.id, period: view.period });
  for (const person of await tellRecipients(ctx.ws, workflowId, step)) {
    if (!(await visibleMetricIds(ctx.ws, person, ctx.metrics)).has(m.id)) continue;
    if (view.held && !(await mayPeekWaitingValue(ctx.ws, person, m, view.period))) continue;
    await tellPerson(ctx, person, workflowId, "arrives", [{ metric_id: m.id, period_start: view.period }]);
  }
}

async function allValuesIn(ctx: Ctx, m: Metric, workflowId: number, config: { steps?: WorkflowStep[] }, step: TellStep, view: View, imported: boolean): Promise<void> {
  if (view.pending || view.soFar) return;
  const period = view.period;
  // What the Workflow asks for in this period: its Metrics with periods of this length that are entered, not worked out.
  const asked: Metric[] = [];
  const { data: members, error } = await db().from("metrics").select("id").eq("workspace_id", ctx.ws).eq("workflow_id", workflowId);
  if (error) throw new Error("The Workflow's Metrics could not be read.", { cause: error });
  const ofWorkflow = new Set((members ?? []).map((r) => Number(r.id)));
  for (const x of ctx.metrics.filter((x) => ofWorkflow.has(x.id) && !x.archived_at && !x.formula && x.period === m.period)) {
    const v = x.id === m.id ? view : await viewAt(ctx, x, period);
    if (v) {
      if (v.pending || v.soFar) return;
      asked.push(x);
      continue;
    }
    // A Metric added after this period was over is not asked for it, and holds nothing back.
    const { dueBeforeFollowing, timeZoneOf } = await import("./workflow-engine");
    if (!(await dueBeforeFollowing(x, period, dueDate(period, x.period, config as never), await timeZoneOf(ctx.ws)))) return;
  }
  if (!asked.length || !(await claim({ workflow_id: workflowId, step_id: step.id, span: m.period, period_start: period, workspace_id: ctx.ws })) || imported) return;
  if (step.webhooks?.length) for (const x of asked) await queueAlertFired(ctx.ws, step.webhooks, { workflowId, stepId: step.id, metricId: x.id, period });
  for (const person of await tellRecipients(ctx.ws, workflowId, step)) {
    const sight = await visibleMetricIds(ctx.ws, person, ctx.metrics);
    const mine = asked.filter((x) => sight.has(x.id)).map((x) => ({ metric_id: x.id, period_start: period }));
    if (mine.length) await tellPerson(ctx, person, workflowId, "all_in", mine);
  }
}

type Item = { metric_id: number; period_start: string };
type Arrivals = "arrives" | "all_in";

/** Adds to the person's waiting message, or makes one within the day's message limits. */
async function tellPerson(ctx: Ctx, person: string, workflowId: number, kind: Arrivals, items: Item[]): Promise<void> {
  if (kind === "arrives" && (await addToWaiting(ctx, person, workflowId, items[0]))) return;
  const words = await wordsFor(ctx, person, kind, items.map((i) => ({ ...i, workflow_id: workflowId })));
  if (!words) return;
  const room = await claimAlertMessage(ctx.ws, person);
  if (room === "note") return void (await deliverAlert(ctx.ws, { recipientId: person, subject: "More Alerts fired today", text: ALERT_LIMIT_NOTE, link: "/settings/alerts", metricId: null, alertId: null }));
  if (room !== "send") return;
  let id: number | null;
  try {
    id = await deliverAlert(ctx.ws, { recipientId: person, subject: words.subject, text: words.text, link: words.link, tellNamed: words.named, totalRests: words.rests, metricId: null, alertId: null, tellWorkflowId: workflowId, tellArrivals: kind, notBefore: new Date(Date.now() + GATHER_MS) });
  } catch (e) {
    // Another value made the person's waiting message a moment ago (one open per person): add to that one.
    if (kind === "arrives" && (await addToWaiting(ctx, person, workflowId, items[0]))) return;
    throw e;
  }
  if (!id) return;
  const { error } = await db().from("tell_message_rows").upsert(items.map((i) => ({ ...i, delivery_id: id, workflow_id: workflowId, workspace_id: ctx.ws })), { onConflict: "delivery_id,metric_id,period_start", ignoreDuplicates: true });
  if (error) throw new Error("A message's numbers could not be recorded.", { cause: error });
}

async function addToWaiting(ctx: Ctx, person: string, workflowId: number, item: Item): Promise<boolean> {
  const { data: open } = await db().from("deliveries").select("id").eq("workspace_id", ctx.ws).eq("recipient_id", person).eq("tell_arrivals", "arrives").eq("mail_state", "queued").eq("attempts", 0).is("tell_composed_at", null).maybeSingle();
  if (!open) return false;
  const id = Number(open.id);
  const { data: added, error } = await db().rpc("attach_tell_row", { p_ws: ctx.ws, p_delivery: id, p_workflow: workflowId, p_metric: item.metric_id, p_period: item.period_start });
  if (error) throw new Error("A message's numbers could not be recorded.", { cause: error });
  if (added !== true) return false;
  // The Outbox shows it as it now is; the sender writes it once more.
  await rewrite(ctx, ctx.ws, id, person, "arrives");
  return true;
}

/** The message's subject and body as its recipient may read them now, or null when none of its numbers is left. */
async function wordsFor(ctx: Ctx, person: string, kind: Arrivals, rows: (Item & { workflow_id: number })[]): Promise<{ subject: string; text: string; link: string; /** The Metrics these words name or count. */ named: number[]; /** What the Totals they quote counted (mayReadMessage). */ rests?: Rests } | null> {
  const [{ data: stops }, sight] = await Promise.all([
    db().from("tell_stops").select("workflow_id").eq("workspace_id", ctx.ws).eq("person_id", person),
    visibleMetricIds(ctx.ws, person, ctx.metrics),
  ]);
  const stopped = new Set((stops ?? []).map((s) => Number(s.workflow_id)));
  const found: { metric: Metric; period: string; line: string }[] = [];
  const rests: Rests = {};
  // A value that counted when the message was made and no longer does; a row only hidden from this person is not one.
  let lapsed = false;
  for (const row of rows) {
    const m = ctx.metrics.find((x) => x.id === row.metric_id);
    if (!m || m.archived_at || !sight.has(m.id) || stopped.has(row.workflow_id)) continue;
    // Read for this person; a value sent back or withdrawn since is not told.
    const v = await viewAt(ctx, m, row.period_start, person);
    if (!v || v.value === null || v.pending || (kind === "all_in" && v.soFar)) { lapsed = true; continue; }
    if (v.held && !(await mayPeekWaitingValue(ctx.ws, person, m, v.period))) continue;
    const quoted = await restsOfMessage(ctx.ws, ctx.metrics, m, [v.period]);
    if (quoted) rests[m.id] = { ...rests[m.id], ...quoted[m.id] };
    const label = periodLabel(v.period, m.period, await yearStartFor(ctx.ws, m.period));
    found.push({ metric: m, period: label, line: `${m.name} for ${label}: ${formatValue(m, Number(v.value), ctx.style)}${v.soFar ? " so far" : ""}` });
  }
  if (!found.length) return null;
  const shown = found.slice(0, LINES).map((f) => f.line);
  if (found.length > LINES) shown.push(`and ${found.length - LINES} more`);
  const periods = [...new Set(found.map((f) => f.period))];
  const all = kind === "all_in" && !lapsed;
  const subject = all ? `All values are in for ${periods.join(", ")}` : found.length === 1 ? `Update: ${found[0].metric.name}` : `${found.length} values are in`;
  const head = all ? `${subject}.\n` : found.length === 1 ? "" : "These values are in.\n";
  return {
    named: [...new Set(found.map((f) => f.metric.id))],
    rests: Object.keys(rests).length ? rests : undefined,
    subject,
    text: `${head}${shown.join("\n")}\nYou are told by a Workflow; stop these in Your settings.`,
    link: found.length === 1 ? `/metrics/${encodeURIComponent(found[0].metric.slug)}` : "/",
  };
}

/** Writes the stored message again from its rows; null when nothing in it may be said any more. */
async function rewrite(ctx: Ctx, ws: string, deliveryId: number, person: string, kind: Arrivals): Promise<{ subject: string; body: string } | null> {
  const [{ data: rows, error }, { data: d }] = await Promise.all([
    db().from("tell_message_rows").select("workflow_id, metric_id, period_start").eq("delivery_id", deliveryId).eq("workspace_id", ws).order("metric_id").order("period_start"),
    db().from("deliveries").select("connector").eq("id", deliveryId).eq("workspace_id", ws).maybeSingle(),
  ]);
  if (error) throw new Error("A message's numbers could not be read.", { cause: error });
  const words = d ? await wordsFor(ctx, person, kind, (rows ?? []).map((r) => ({ workflow_id: Number(r.workflow_id), metric_id: Number(r.metric_id), period_start: String(r.period_start) }))) : null;
  if (!words) return null;
  const written = { subject: words.subject, body: plainBody(d!.connector as never, words.text, words.link) };
  const { error: failed } = await db().from("deliveries").update({ ...(await sealedPatch("deliveries", ws, deliveryId, written)), tell_named: words.named, total_rests: words.rests ?? null }).eq("id", deliveryId).eq("workspace_id", ws);
  if (failed) throw new Error("A message's words could not be kept.", { cause: failed });
  return written;
}

/** The check before such a message is sent: closes it, then writes its words from what its recipient may see now. Returns
 * why it must not go, or null. */
export async function composeTellArrivals(d: { id: number; workspace_id: string; recipient_id?: string; tell_arrivals?: string | null; subject?: unknown; body?: unknown }): Promise<string | null> {
  const ws = d.workspace_id;
  const { error } = await db().from("deliveries").update({ tell_composed_at: new Date().toISOString() }).eq("id", d.id).eq("workspace_id", ws);
  if (error) throw new Error("A message could not be closed.", { cause: error });
  if (!d.recipient_id || !(await db().from("memberships").select("user_id").eq("workspace_id", ws).eq("user_id", d.recipient_id).maybeSingle()).data) return "Not sent.";
  const words = await rewrite(await alertContext(ws), ws, d.id, d.recipient_id, d.tell_arrivals === "all_in" ? "all_in" : "arrives");
  if (!words) return "Not sent.";
  if ("subject" in d) d.subject = words.subject;
  d.body = words.body;
  return null;
}

/** Of these messages, those the person may no longer read (so the Outbox leaves them out): one that may name a Metric
 * they no longer see, or quotes a Total they may no longer read. Decided by what was written with the words: a deleted
 * Metric, or no record at all, hides the message. */
export async function arrivalsNaming(ws: string, person: string, deliveryIds: number[]): Promise<Set<number>> {
  if (!deliveryIds.length) return new Set();
  const { data, error } = await db().from("deliveries").select("id, tell_named, total_rests").eq("workspace_id", ws).in("id", deliveryIds);
  if (error) throw new Error("A message's numbers could not be read.", { cause: error });
  const metrics = await getMetrics(ws);
  const sight = await visibleMetricIds(ws, person, metrics);
  const kept = new Map((data ?? []).map((d) => [Number(d.id), d]));
  const mayRead = (id: number) => {
    const d = kept.get(id);
    const named = (d?.tell_named as number[] | null | undefined) ?? [];
    return named.length > 0 && named.every((n) => {
      const m = metrics.find((x) => x.id === Number(n));
      return !!m && sight.has(m.id) && mayReadMessage(metrics, m, d!.total_rests, (x) => sight.has(x));
    });
  };
  return new Set(deliveryIds.filter((id) => !mayRead(id)));
}
