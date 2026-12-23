// One message per Approver per run, answered by reply (spec 0080 ticket 16; GLOSSARY: Approval, Delivery, Approver). A run lists
// the values that wait for each Approver in one message, by email, Slack or Telegram. The message is a Delivery of kind
// `approvals`; `delivery_approvals` keeps which Approval task and which value each numbered line was written about.
// A reply decides only those lines, only for the person it went to, and never a line whose value changed since: every decision
// goes through `approve` and `sendBack`, which check the person and the state again. Nothing here is a new way in: the reply
// comes through a Connector that proved who wrote it (email only when the provider vouched, see inbound-email.ts).
import { approvalQuestionForWeb } from "./approval-question";
import { readApprovalsReply, type LineDecision } from "./approval-reply";
import type { Actor, WorkspaceRoleName } from "./actor";
import type { ConnectorId } from "./connectors/index";
import { connectorFor, insertDelivery, plainBody } from "./deliveries";
import { db } from "./db";
import { waitingForecast } from "./forecast-values";
import { awayAmong } from "./away-counts";
import { yearStartFor } from "./fiscal-year";
import { periodLabel } from "./periods";
import { initialDeliveryState, sendQueuedNow } from "./outbound";
import { isPracticeWorkspace } from "./practice";
import { openNames, openOne, openRows } from "./sealed-columns";
import { canSee } from "./sharing";
import { DEMO_WORKSPACE_ID } from "./team";
import type { Period } from "./types";
import { personBlockedIn } from "./user-block";
import type { ChangeSource } from "./webhook-events";
import { workspaceToday } from "./workspace-clock";
import { approve, getState, sendBack } from "./workflow-engine";
import type { ReplyChannel, RepliedDelivery, RouteOutcome } from "./reply-routing";

/** How many values one message lists: more wait in Ziffr, and the message says so. */
export const MAX_LISTED = 30;
/** One message per Approver in this many hours, however many runs there are. */
const HOURS_BETWEEN = 20;
/** The ways this message goes by: no new channels, and Teams and tickets keep the one message for each value. */
const WAYS: readonly ConnectorId[] = ["email", "slack", "telegram"];

/** One value that waits for an Approver, as the message lists it. */
type Item = { actionId: number; observationId: number | null; forecastId: string | null; metricId: number; line: string; label: string; submitterFirst: string | null };

/** The latest value of a period: its id and who sent and entered it. */
async function latestObservation(ws: string, metricId: number, period: string) {
  const { data } = await db().from("observations").select("id, submitter_id, entered_by").eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", period).order("created_at", { ascending: false }).limit(1);
  return data?.[0] ? { id: Number(data[0].id), submitterId: (data[0].submitter_id as string | null) ?? null, enteredBy: (data[0].entered_by as string | null) ?? null } : null;
}

/** The person as an Actor in the Workspace, or null when they are no longer a Member or are a Guest: a Guest signs in to approve. */
async function memberActor(ws: string, personId: string): Promise<Actor | null> {
  const { data: m } = await db().from("memberships").select("role").eq("workspace_id", ws).eq("user_id", personId).maybeSingle();
  if (!m || m.role === "guest") return null;
  return { personId, workspaceId: ws, role: m.role as WorkspaceRoleName };
}

/** The values that wait for this Approver right now, each only if the Approver still sees its Metric, the value still waits at this
 * very task, and it is not their own or one they entered. Newest rules of `approve` apply again when they decide. */
async function waitingFor(ws: string, approverId: string, limit: number): Promise<Item[]> {
  const actor = await memberActor(ws, approverId);
  if (!actor) return [];
  const { data: tasks } = await db().from("actions").select("*").eq("workspace_id", ws).eq("assignee_id", approverId).eq("purpose", "approval").eq("status", "open").not("metric_id", "is", null).order("id").limit(200);
  const items: Item[] = [];
  for (const sealed of tasks ?? []) {
    if (items.length >= limit) break;
    const metricId = Number(sealed.metric_id);
    const period = String(sealed.period_start);
    const [state, value] = await Promise.all([getState(metricId, period), latestObservation(ws, metricId, period)]);
    const atValue = value && state?.state === "approval" && state.approval_action_id === Number(sealed.id);
    // A forecast's Approval has no period state behind it (spec 0131).
    const ahead = atValue ? null : await waitingForecast(ws, Number(sealed.id));
    if (!atValue && !ahead) continue;
    const from = (atValue ? state.approval_for ?? value.submitterId : ahead!.submitterId) ?? String(sealed.asker_id);
    const enteredBy = atValue ? value.enteredBy : ahead!.enteredBy;
    if (from === approverId || enteredBy === approverId || !(await canSee(actor, "metric", metricId))) continue;
    const [[a], metric] = await Promise.all([
      openRows("actions", ws, [sealed]),
      db().from("metrics").select("id, name, period, archived_at").eq("id", metricId).eq("workspace_id", ws).maybeSingle().then((r) => openOne("metrics", ws, r.data)),
    ]);
    if (!a || a.question === null || !metric || metric.archived_at) continue;
    // Who sent it is named only where the task itself was asked by them: a round that withholds the value from the sender names nobody.
    let submitterFirst: string | null = null;
    if (String(sealed.asker_id) === from) {
      const { data: people } = await db().from("profiles").select("id, name").eq("id", from);
      submitterFirst = String((await openNames(ws, people))[0]?.name ?? "").split(/\s+/)[0] || null;
    }
    const label = `${metric.name}, ${periodLabel(period, metric.period as Period, await yearStartFor(ws, metric.period as Period))}`;
    items.push({ actionId: Number(sealed.id), observationId: ahead ? null : value!.id, forecastId: ahead?.id ?? null, metricId, label, submitterFirst, line: `${approvalQuestionForWeb(String(a.question))}${submitterFirst ? ` From ${submitterFirst}.` : ""}` });
  }
  return items;
}

/** Whether the person is Away today, by their Workspace's day: a Stand-in has taken over, so the message waits for them. */
async function isAway(ws: string, personId: string): Promise<boolean> {
  return (await awayAmong(ws, [personId], await workspaceToday(ws))).has(personId);
}

/** Sends each Approver of the Workspace one message listing what waits for them, as a run's own part (GLOSSARY: Approval). Nobody
 * gets one in the demo or a Practice Workspace, while Away or Blocked, by a way that cannot be answered, or twice in a day. Returns
 * what was sent, in words. A failure for one person never stops the rest. */
export async function sendApprovalDigests(ws: string, { queue = false }: { queue?: boolean } = {}): Promise<string[]> {
  if (ws === DEMO_WORKSPACE_ID || (await isPracticeWorkspace(ws))) return [];
  const { data: open } = await db().from("actions").select("assignee_id").eq("workspace_id", ws).eq("purpose", "approval").eq("status", "open").not("metric_id", "is", null).limit(1000);
  const log: string[] = [];
  for (const approver of new Set((open ?? []).map((a) => String(a.assignee_id)))) {
    try {
      if ((await personBlockedIn(approver, ws)) || (await isAway(ws, approver))) continue;
      const via = await connectorFor(ws, approver, "reply", null);
      if (!WAYS.includes(via)) continue;
      const since = new Date(Date.now() - HOURS_BETWEEN * 3_600_000).toISOString();
      const { data: recent } = await db().from("deliveries").select("id").eq("workspace_id", ws).eq("recipient_id", approver).eq("kind", "approvals").gte("created_at", since).limit(1);
      if (recent?.length) continue;
      const items = await waitingFor(ws, approver, MAX_LISTED);
      if (!items.length) continue;
      const total = (await db().from("actions").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("assignee_id", approver).eq("purpose", "approval").eq("status", "open")).count ?? items.length;
      await deliverApprovals(ws, approver, via, items, Math.max(0, total - items.length), queue);
      log.push(`approvals: ${items.length} listed for ${approver}`);
    } catch (e) {
      console.error("An approvals message could not be made:", e instanceof Error ? e.message : e);
    }
  }
  return log;
}

/** Makes the one message, with its lines kept, and sends it unless the run queues it. */
async function deliverApprovals(ws: string, approverId: string, via: ConnectorId, items: Item[], more: number, queue: boolean): Promise<void> {
  const { data: p } = await db().from("profiles").select("id, name").eq("id", approverId);
  const first = String((await openNames(ws, p))[0]?.name ?? "").split(/\s+/)[0] || "there";
  const lines = items.map((it, i) => `${i + 1}. ${it.line}`).join("\n");
  const text = `Hi ${first}, ${items.length === 1 ? "this value waits" : "these values wait"} for you:\n${lines}${more > 0 ? `\n…and ${more} more, which you open in Ziffr.` : ""}\nReply “approve all”, or one line for each, such as “1 approve” or “${items.length > 1 ? 2 : 1} send back: please check the refund”.`;
  const subject = `${items.length} ${items.length === 1 ? "value" : "values"} to approve`;
  const mail_state = await initialDeliveryState(via, ws, approverId);
  const d = await insertDelivery(ws, { connector: via, recipient_id: approverId, sender_id: null, kind: "approvals", subject, body: plainBody(via, text, "/"), mail_state }, "approvals");
  if (!d.id) throw new Error("The message could not be made.");
  // Claim for the day: two runs at the same time may both have found no message, so the earliest in the window wins and the
  // later one withdraws its own (no unique index fits: the window is a time span).
  const since = new Date(Date.now() - HOURS_BETWEEN * 3_600_000).toISOString();
  const { data: earlier } = await db().from("deliveries").select("id").eq("workspace_id", ws).eq("recipient_id", approverId).eq("kind", "approvals").gte("created_at", since).lt("id", d.id).limit(1);
  if (earlier?.length) {
    await db().from("deliveries").delete().eq("id", d.id);
    return;
  }
  const { error } = await db().from("delivery_approvals").insert(items.map((it, i) => ({ delivery_id: d.id, workspace_id: ws, position: i + 1, action_id: it.actionId, observation_id: it.observationId, forecast_id: it.forecastId })));
  if (error) {
    // A message whose lines were not kept could be answered by nobody: it is not sent.
    await db().from("deliveries").delete().eq("id", d.id);
    throw new Error("The lines of the message could not be kept.");
  }
  if (!queue && !d.held) await sendQueuedNow(d.id, mail_state, via);
}

/** The lines of a message, read back with whether each still stands for this person: its task is open and theirs, its value is
 * the one listed, and they still see the Metric. */
async function standing(ws: string, deliveryId: number, recipientId: string) {
  const { data: rows } = await db().from("delivery_approvals").select("position, action_id, observation_id, forecast_id").eq("delivery_id", deliveryId).eq("workspace_id", ws).order("position");
  const actor = await memberActor(ws, recipientId);
  const lines: { position: number; actionId: number; state: "stands" | "changed" | "gone" }[] = [];
  for (const r of rows ?? []) {
    const { data: a } = await db().from("actions").select("metric_id, period_start, assignee_id, status, purpose").eq("id", r.action_id).eq("workspace_id", ws).maybeSingle();
    const base = { position: Number(r.position), actionId: Number(r.action_id) };
    if (!a || !actor || a.purpose !== "approval" || a.status !== "open" || a.assignee_id !== recipientId || a.metric_id === null || !(await canSee(actor, "metric", Number(a.metric_id)))) { lines.push({ ...base, state: "gone" }); continue; }
    const stands = r.forecast_id
      ? (await waitingForecast(ws, base.actionId))?.id === r.forecast_id
      : (await latestObservation(ws, Number(a.metric_id), String(a.period_start)))?.id === Number(r.observation_id);
    lines.push({ ...base, state: stands ? "stands" : "changed" });
  }
  return lines;
}

/** Whether every line of a message still stands, asked again as the message leaves (rule 3): one that lists what its person may no
 * longer see or decide is not sent, and the next run makes a new one. */
export async function approvalsStand(ws: string, deliveryId: number, recipientId: string): Promise<boolean> {
  const lines = await standing(ws, deliveryId, recipientId);
  // Positions 1..n must all be there: a line whose task was deleted is gone from the rows, and a message with a hole is not sent.
  return lines.length > 0 && lines.every((l, i) => l.position === i + 1 && l.state === "stands");
}

const UNCLEAR = "I could not read that, so nothing was changed. Reply “approve all”, or one line for each, such as “1 approve” or “2 send back: please check the refund”.";

/** Takes one reply to a message of this kind from the person it went to (the Connector has proved who wrote). Decides only the
 * lines it names, or all of them for “approve all”; a line whose value changed since, or that is no longer theirs, is left alone
 * and said so. A reply that cannot be read decides nothing and says so. The words say which values, never ids. */
export async function takeApprovalsReply(d: Pick<RepliedDelivery, "id" | "workspace_id" | "recipient_id">, reply: string, via: Pick<ReplyChannel, "source" | "answer">): Promise<RouteOutcome> {
  const ws = d.workspace_id;
  const lines = await standing(ws, d.id, d.recipient_id);
  const refuse = async (text: string): Promise<RouteOutcome> => { await via.answer("Nothing changed", text, undefined, { bare: true }); return "refused"; };
  if (!lines.length) return refuse(UNCLEAR);
  // The highest position listed, not how many lines are left: a deleted line must not make a valid "3 approve" unclear.
  const reading = readApprovalsReply(reply, Math.max(...lines.map((l) => l.position)));
  if (reading.kind === "unclear") return refuse(reading.why === "long" ? "That reply is too long, so nothing was changed. Keep a note to 1,000 characters." : UNCLEAR);
  const decisions: LineDecision[] = reading.kind === "all" ? lines.map((l) => ({ position: l.position, decision: "approve" as const })) : reading.decisions;
  const source: ChangeSource = { type: via.source === "mail" ? "email" : via.source };
  const approved: string[] = [];
  const sentBack: string[] = [];
  const left: string[] = [];
  for (const decision of decisions) {
    const line = lines.find((l) => l.position === decision.position);
    if (!line) { left.push(`Line ${decision.position} (it no longer waits for you)`); continue; }
    const { data: a } = await db().from("actions").select("metric_id, period_start, asker_id").eq("id", line.actionId).eq("workspace_id", ws).maybeSingle();
    const label = a ? await labelOf(ws, Number(a.metric_id), String(a.period_start)) : `Line ${line.position}`;
    // The line's value is still the one listed, and the task still theirs: else it is left, and the person is told.
    if (!a || line.state === "gone") { left.push(`${label} (it no longer waits for you)`); continue; }
    if (line.state === "changed") { left.push(`${label} (the value changed since; open Ziffr to look at it)`); continue; }
    try {
      if (decision.decision === "approve") await approve(ws, line.actionId, d.recipient_id, source);
      else await sendBack(ws, line.actionId, d.recipient_id, decision.note, source);
      (decision.decision === "approve" ? approved : sentBack).push(label);
    } catch {
      // The operations refuse what is not theirs or is done (nobody approves their own value); only that it was left is said.
      left.push(`${label} (it could not be decided here; open Ziffr)`);
    }
  }
  const parts = [
    approved.length ? `Approved: ${approved.join("; ")}.` : "",
    sentBack.length ? `Sent back: ${sentBack.join("; ")}.` : "",
    left.length ? `Not decided: ${left.join("; ")}.` : "",
  ].filter(Boolean);
  await via.answer(approved.length || sentBack.length ? "Done" : "Nothing changed", parts.join(" ") || "Nothing was changed.", undefined, { bare: true });
  return approved.length || sentBack.length ? "recorded" : "refused";
}

/** "Revenue, November": a value as people read it. */
async function labelOf(ws: string, metricId: number, period: string): Promise<string> {
  const metric = await db().from("metrics").select("id, name, period").eq("id", metricId).eq("workspace_id", ws).maybeSingle().then((r) => openOne("metrics", ws, r.data));
  return metric ? `${metric.name}, ${periodLabel(period, metric.period as Period, await yearStartFor(ws, metric.period as Period))}` : "A value";
}

