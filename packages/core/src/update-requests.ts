// Update Requests (GLOSSARY: Update Request; spec 0149): one person's request for the running period's numbers of a
// dashboard or of one Metric. Preview and send share one plan, so what is shown is what is asked. Only Metrics the
// requester may see are planned, and no name is shown that they may not see.
import { visibleToActor } from "./access";
import { audit } from "./audit-log";
import type { Actor } from "./actor";
import { Forbidden, Refused } from "./actor";
import { startAsking, stepOf } from "./asking-run";
import { assertCanEditDashboard } from "./dashboards";
import { db } from "./db";
import { DEMO_WORKSPACE_ID } from "./team";
import { deliverPrompt } from "./deliveries";
import { yearStartFor } from "./fiscal-year";
import { formulaInputs } from "./formula";
import { lockedKitThings } from "./kit-lock";
import { dashboardWidgets } from "./page-data";
import { periodLabel, periodStart } from "./periods";
import { openNames } from "./sealed-columns";
import type { Metric, Period } from "./types";
import { widgetMetricIds } from "./widget-metrics";
import { canStartFeed, startFeed } from "./feed-run";
import { workspaceToday } from "./workspace-clock";
import { addWorkingDays } from "./workflow-rules";
import { whoToAsk } from "./workflow-engine";
import { getOrdinaryMetrics } from "./workspace-data";

/** What is asked for: every Metric of a dashboard, or one Metric. */
export type UpdateTarget = { dashboardId: number } | { metricId: number } | { slug: string };
/** One Metric in the preview, with the reason or the names that belong to its group. */
export type UpdateRow = { metricId: number; name: string; detail: string };
/** The preview: what happens to each Metric when the request is sent. */
export type UpdatePlan = { fresh: UpdateRow[]; ask: UpdateRow[]; feed: UpdateRow[]; derived: UpdateRow[]; cannot: UpdateRow[] };

const NOTE_LIMIT = 200;

/** Who may send one: a dashboard's owner and Editors, or the Metric's owner and the Workspace's Owners and Admins.
 * Guests and the demo never. */
async function targetMetrics(actor: Actor, target: UpdateTarget): Promise<{ metrics: Metric[]; visible: Metric[] }> {
  if (actor.workspaceId === DEMO_WORKSPACE_ID || actor.role === "guest") throw new Forbidden();
  const all = await getOrdinaryMetrics(actor.workspaceId);
  // A key is served only what a program may (spec 0104 decision 4): no calculation over offered numbers without Beyond members.
  const sees = await visibleToActor(actor, all);
  const visible = all.filter((m) => sees.has(m.id));
  if (!("dashboardId" in target)) {
    const metric = visible.find((m) => ("slug" in target ? m.slug === target.slug : m.id === target.metricId));
    if (!metric || (metric.owner_id !== actor.personId && actor.role !== "owner" && actor.role !== "admin")) throw new Forbidden();
    return { metrics: [metric], visible };
  }
  await assertCanEditDashboard(actor, target.dashboardId);
  const widgets = await dashboardWidgets(actor, target.dashboardId);
  const placed = new Set(widgets.flatMap((w) => widgetMetricIds(w.metric_ids ?? [], w.settings)));
  return { metrics: visible.filter((m) => placed.has(m.id)), visible };
}

// The live Feeds that send this Metric.
async function feedsOfMetric(ws: string, metricId: number): Promise<{ id: string; name: string }[]> {
  const { data: tokens } = await db().from("tokens").select("submitter_id").eq("metric_id", metricId).is("stands_in_for", null);
  const ids = (tokens ?? []).map((t) => String(t.submitter_id));
  if (!ids.length) return [];
  const { data } = await db().from("feeds").select("person_id, name").eq("workspace_id", ws).in("person_id", ids).is("deleted_at", null);
  return (data ?? []).map((f) => ({ id: String(f.person_id), name: String(f.name) }));
}

async function namesOf(ws: string, ids: string[]): Promise<string> {
  const { data } = await db().from("profiles").select("id, name").in("id", ids);
  return (await openNames(ws, data ?? [])).map((p) => String(p.name)).join(", ");
}

type Planned = UpdatePlan & { asks: { metric: Metric; period: string; people: { ask: string; submitter: string }[]; feeds: string[] }[] };

async function plan(actor: Actor, target: UpdateTarget, freshDays: number): Promise<Planned> {
  const ws = actor.workspaceId;
  const { metrics, visible } = await targetMetrics(actor, target);
  const today = await workspaceToday(ws);
  const days = Number.isInteger(freshDays) ? Math.min(Math.max(freshDays, 1), 31) : 1;
  const since = new Date(Date.parse(today) - (days - 1) * 86400000).toISOString().slice(0, 10);
  const out: Planned = { fresh: [], ask: [], feed: [], derived: [], cannot: [], asks: [] };
  const locked = (await lockedKitThings(ws)).metric;
  const queue = [...metrics];
  const seen = new Set<number>();
  for (let i = 0; i < queue.length; i++) {
    const m = queue[i];
    if (seen.has(m.id)) continue;
    seen.add(m.id);
    const row = (detail: string): UpdateRow => ({ metricId: m.id, name: m.name, detail });
    if (m.archived_at) { out.cannot.push(row("Archived.")); continue; }
    // A locked Starter Kit takes no value and shows none.
    if (locked.has(m.id)) { out.cannot.push(row("Locked by its Starter Kit.")); continue; }
    if (m.formula) {
      // Its inputs join the request, those the requester may see.
      const slugs = new Set(formulaInputs(m.formula));
      queue.push(...visible.filter((x) => slugs.has(x.slug)));
      out.derived.push(row("Worked out from other numbers."));
      continue;
    }
    const period = periodStart(today, m.period as Period, await yearStartFor(ws, m.period as Period));
    const [{ data: values }, { data: early }, { data: asked }] = await Promise.all([
      db().from("observations").select("created_at").eq("workspace_id", ws).eq("metric_id", m.id).eq("period_start", period).order("created_at", { ascending: false }).limit(1),
      db().from("provisional_values").select("as_of").eq("workspace_id", ws).eq("metric_id", m.id).eq("period_start", period).order("created_at", { ascending: false }).limit(1),
      db().from("update_request_metrics").select("request_id").eq("workspace_id", ws).eq("metric_id", m.id).eq("asked_on", today).limit(1),
    ]);
    const valueDay = values?.[0] ? await workspaceToday(ws, new Date(String(values[0].created_at))) : "";
    if (valueDay >= since || String(early?.[0]?.as_of ?? "") >= since) { out.fresh.push(row("Already in.")); continue; }
    if (asked?.length) { out.cannot.push(row("Already asked for today.")); continue; }
    const people = await whoToAsk(m.id, today);
    // Its Feeds that can be run from here (spec 0149); whoever may ask for the Metric may run them this way.
    const feeds = await feedsOfMetric(ws, m.id);
    const runnable: typeof feeds = [];
    for (const f of feeds) if (await canStartFeed(ws, f.id)) runnable.push(f);
    if (!people.length) {
      if (!runnable.length) {
        out.cannot.push(row(feeds.length ? "A Feed sends it, and Ziffr has no address to run it." : "Nobody is set to send it."));
        continue;
      }
      out.feed.push(row(`${runnable.map((f) => f.name).join(", ")} is run.`));
      out.asks.push({ metric: m, period, people: [], feeds: runnable.map((f) => f.id) });
      continue;
    }
    const names = await namesOf(ws, people.map((p) => p.ask));
    // A period that has a value takes only ordinary ones (updateAskAnswered), so say so before anything is sent.
    out.ask.push(row(values?.[0] ? `${names}. This period has a value already, so a reply is handled the ordinary way.` : names));
    out.asks.push({ metric: m, period, people: people.map((p) => ({ ask: p.ask, submitter: p.submitter })), feeds: runnable.map((f) => f.id) });
  }
  return out;
}

/** Whether to offer the person the button: they may send a request for this target. */
export async function maySendUpdateRequest(actor: Actor, target: UpdateTarget): Promise<boolean> {
  try {
    const { metrics } = await targetMetrics(actor, target);
    return metrics.length > 0;
  } catch (e) {
    if (e instanceof Forbidden) return false;
    throw e;
  }
}

/** What sending would do, without doing it. */
export async function previewUpdateRequest(actor: Actor, target: UpdateTarget, freshDays = 1): Promise<UpdatePlan> {
  const { fresh, ask, feed, derived, cannot } = await plan(actor, target, freshDays);
  return { fresh, ask, feed, derived, cannot };
}

/** Sends the request: one message per person with all their Metrics (GLOSSARY: Combined Prompt). No reminder and no
 * Escalation follows, and the ordinary asking of the period is not touched. A Metric is asked for once a day. */
export async function sendUpdateRequest(actor: Actor, target: UpdateTarget, options: { freshDays?: number; skip?: number[]; note?: string } = {}): Promise<{ id: number; asked: number }> {
  const ws = actor.workspaceId;
  const note = String(options.note ?? "").replace(/\s+/g, " ").trim();
  if (note.length > NOTE_LIMIT) throw new Refused(`Keep the note under ${NOTE_LIMIT} characters.`);
  const skip = new Set(Array.isArray(options.skip) ? options.skip : []);
  const asks = (await plan(actor, target, options.freshDays ?? 1)).asks.filter((a) => !skip.has(a.metric.id));
  if (!asks.length) throw new Refused("There is nothing to ask for.");
  const today = await workspaceToday(ws);
  const { data: request, error } = await db().from("update_requests").insert({ workspace_id: ws, requested_by: actor.personId, dashboard_id: "dashboardId" in target ? target.dashboardId : null, expires_on: addWorkingDays(today, 1) }).select("id").single();
  if (error || !request) throw new Error("The request could not be sent.", { cause: error });
  const id = Number(request.id);
  const requester = await namesOf(ws, [actor.personId]);
  const run = startAsking(ws, today);
  const step = stepOf(run);
  let asked = 0;
  const toRun = new Map<string, number[]>();
  for (const a of asks) {
    // The database refuses a second ask for a Metric on one day, however many people press at once.
    const { error: taken } = await db().from("update_request_metrics").insert({ request_id: id, workspace_id: ws, metric_id: a.metric.id, period_start: a.period, asked_on: today });
    if (taken) continue;
    asked++;
    for (const f of a.feeds) toRun.set(f, [...(toRun.get(f) ?? []), a.metric.id]);
    const label = periodLabel(a.period, a.metric.period as Period, await yearStartFor(ws, a.metric.period as Period));
    const words = `Where does ${label} stand today? ${requester} asks.${note ? ` ${note}` : ""}`;
    for (const p of a.people) {
      await deliverPrompt({ into: step.into, metricId: a.metric.id, submitterId: p.ask, standingInFor: p.ask !== p.submitter ? p.submitter : undefined, senderId: actor.personId, period: a.period, queue: true, note: words, updateRequestId: id, requested: true });
    }
  }
  if (!asked) {
    await db().from("update_requests").delete().eq("id", id).eq("workspace_id", ws);
    throw new Refused("These were already asked for today.");
  }
  await run?.flush();
  // A Feed run less than 10 minutes ago rests; its values still answer this request. One that cannot be called is said on its row.
  for (const [f, authorised] of toRun) await startFeed(actor, f, authorised).catch((e) => console.error("A Feed could not be run for an Update Request", e));
  const object = "dashboardId" in target ? { type: "dashboard" as const, id: target.dashboardId } : { type: "metric" as const, id: asks[0].metric.id, name: asks[0].metric.name };
  await audit(actor, { kind: "update_request.sent", object, details: { metrics: asked } });
  return { id, asked };
}

/** Cancels the requester's own open request: its asks leave people's Tasks and nobody is told anything more. The Prompts
 * are closed, not deleted: a late reply to one is still known, and stays Provisional while the period runs. */
export async function cancelUpdateRequest(actor: Actor, id: number): Promise<void> {
  const { data } = await db().from("update_requests").update({ cancelled_at: new Date().toISOString() }).eq("id", id).eq("workspace_id", actor.workspaceId).eq("requested_by", actor.personId).is("cancelled_at", null).select("id");
  if (!data?.length) throw new Forbidden();
  await db().from("prompts").update({ answered_at: new Date().toISOString() }).eq("workspace_id", actor.workspaceId).eq("update_request_id", id).is("answered_at", null);
  await audit(actor, { kind: "update_request.cancelled" });
}

/** How an open request stands, for the status panel: "3 of 8 in" and who has not answered. */
export type UpdateProgress = { id: number; total: number; in: number; waiting: { name: string; asked: string }[]; mine: boolean };

/** The open requests of a target that this person may follow: whoever may send one. Metrics they may not see are
 * neither counted nor named. */
export async function updateProgress(actor: Actor, target: UpdateTarget): Promise<UpdateProgress[]> {
  const ws = actor.workspaceId;
  let metrics: Metric[], visible: Metric[];
  try {
    ({ metrics, visible } = await targetMetrics(actor, target));
  } catch (e) {
    if (e instanceof Forbidden) return [];
    throw e;
  }
  const query = db().from("update_requests").select("id, requested_by").eq("workspace_id", ws).is("cancelled_at", null).gte("expires_on", await workspaceToday(ws));
  const scoped = "dashboardId" in target ? query.eq("dashboard_id", target.dashboardId) : query;
  const { data: requests } = await scoped.order("id", { ascending: false }).limit(20);
  const out: UpdateProgress[] = [];
  for (const r of requests ?? []) {
    const { data: items } = await db().from("update_request_metrics").select("metric_id, answered_at").eq("request_id", r.id);
    const mineOf = (items ?? []).flatMap((i) => {
      const m = visible.find((x) => x.id === i.metric_id);
      return m && ("dashboardId" in target || m.id === metrics[0].id) ? [{ m, done: !!i.answered_at }] : [];
    });
    if (!mineOf.length || mineOf.every((i) => i.done)) continue;
    const waiting = [];
    for (const i of mineOf.filter((x) => !x.done)) {
      const { data: prompts } = await db().from("prompts").select("submitter_id").eq("workspace_id", ws).eq("update_request_id", r.id).eq("metric_id", i.m.id).is("answered_at", null);
      waiting.push({ name: i.m.name, asked: (await namesOf(ws, (prompts ?? []).map((p) => String(p.submitter_id)))) || "its Feed" });
    }
    out.push({ id: Number(r.id), total: mineOf.length, in: mineOf.filter((i) => i.done).length, waiting, mine: r.requested_by === actor.personId });
  }
  return out;
}
