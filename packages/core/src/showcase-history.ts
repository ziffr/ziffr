// What happened in a Showcase Workspace before (GLOSSARY: Showcase), written as records only: Prompts asked and answered,
// reminders gone or skipped, Approvals decided or stuck, comment threads and To-dos. This is the ONE operation that writes
// history, and it is built so that nothing can leave:
//   1. it refuses any Workspace that is not a Showcase Workspace (`isShowcaseWorkspace`), any actor but its Owner, and
//      any Owner the Showcase Runner or an Installation Admin does not stand behind (history is not the Owner's to make up);
//   2. it never calls `deliver`, `deliverPrompt` or a sender: it writes rows, in their answered or decided state;
//   3. every Delivery row it writes is in the Outbox (`mail_state: "outbox"`), and the database holds that for a Showcase
//      Workspace too (`practice_holds_delivery` refuses "sending" and "sent", `practice_refuses` the tables that reach out).
// The input comes from a Showcase File the Runner compiled; sizes, ids, channels and dates are checked here regardless.
import type { Actor } from "./actor";
import { Forbidden } from "./actor";
import { db } from "./db";
import { yearStartOf } from "./fiscal-year";
import { assertInstallationAdmin, type InstallationActor } from "./installation-admins";
import { isPeriodStart, type Span } from "./periods";
import { PracticeRefused, SHOWCASE_REFUSED, isShowcaseWorkspace } from "./practice";
import { insertSealed } from "./sealed-columns";
import { assertMembersIn } from "./sharing";
import { isShowcaseRunnerActor } from "./showcase-runner-actor";
import { getMetrics } from "./workspace-data";

/** The most items of each kind one call writes (the file's own limit is the same). */
export const HISTORY_ITEMS_MAX = 200;
const TEXT_MAX = 500;
const ANSWER_SOURCES = new Set(["slack", "mail", "web_form", "api", "telegram", "teams", "whatsapp"]);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

/** One Prompt that was asked, with how it went: nothing was sent. */
export type HistoryPrompt = { metricId: number; personId: string; period: string; askedAt: string; answeredAt: string | null; source: string | null; reminders: { at: string; state: "sent" | "skipped" }[] };
/** One Approval that was asked, with how it went. */
export type HistoryApproval = { metricId: number; period: string; askerId: string; approverId: string; outcome: "approved" | "sent-back" | "waiting"; askedAt: string; decidedAt: string | null; comment: string | null };
/** One question about a value, or one To-do, with its replies. */
export type HistoryThread = { metricId: number; period: string; kind: "question" | "todo"; askerId: string; assigneeId: string; text: string; madeAt: string; dueOn: string | null; replies: { authorId: string; text: string; at: string }[]; done: boolean };
/** Everything to write. */
export type ShowcaseHistoryInput = { prompts: HistoryPrompt[]; approvals: HistoryApproval[]; threads: HistoryThread[] };

const bad = (what: string): never => { throw new Error(`The history has a mistake: ${what}.`); };
const day = (v: unknown, what: string) => (typeof v === "string" && DAY.test(v) ? v : bad(what));
const moment = (v: unknown, what: string) => (typeof v === "string" && MOMENT.test(v) && !Number.isNaN(Date.parse(v)) ? v : bad(what));
const words = (v: unknown, what: string) => (typeof v === "string" && v.trim() && v.length <= TEXT_MAX ? v : bad(what));

/** Writes the history of a Showcase Workspace as records. Its Owner only, with the Showcase Runner or an Installation Admin
 * (`by`) behind them; never anywhere but a Showcase Workspace; sends nothing. */
export async function writeShowcaseHistory(actor: Actor, input: ShowcaseHistoryInput, by: InstallationActor): Promise<{ prompts: number; approvals: number; threads: number }> {
  if (actor.role !== "owner" || actor.personId !== by.personId) throw new Forbidden();
  if (!isShowcaseRunnerActor(by)) await assertInstallationAdmin(by);
  if (!(await isShowcaseWorkspace(actor.workspaceId))) throw new PracticeRefused(SHOWCASE_REFUSED);
  const ws = actor.workspaceId;
  for (const list of [input.prompts, input.approvals, input.threads]) if (!Array.isArray(list) || list.length > HISTORY_ITEMS_MAX) bad(`more than ${HISTORY_ITEMS_MAX} items of one kind`);
  const metrics = new Map((await getMetrics(ws)).map((m) => [m.id, m]));
  const people = new Set<string>();
  for (const p of input.prompts) people.add(p.personId);
  for (const a of input.approvals) { people.add(a.askerId); people.add(a.approverId); }
  for (const t of input.threads) { people.add(t.askerId); people.add(t.assigneeId); for (const r of t.replies ?? []) people.add(r.authorId); }
  await assertMembersIn(actor, [...people]);
  const known = (id: number) => metrics.get(id) ?? bad("a Metric that is not in this Workspace");
  // A period is named by its first day in the Metric's own span: any other day would be a period nothing else shows.
  const yearStart = await yearStartOf(ws);
  const periodOf = (v: unknown, m: { period: string }, what: string) => (isPeriodStart(v, m.period as Span, yearStart) ? v : bad(what));
  for (const x of [...input.prompts, ...input.approvals, ...input.threads]) periodOf(x.period, known(x.metricId), "a period that is not the start of one of its Metric's periods");

  // The Delivery of a history item: in the Outbox, as it was never sent. `sent_at` says when it would have gone.
  const outbox = (row: Record<string, unknown>) => ({ connector: "email", sender_id: null, mail_state: "outbox", ...row });

  const days = new Map<string, { prompts: number; reminders: number }>();
  const tick = (at: string, what: "prompts" | "reminders") => { const d = at.slice(0, 10); const x = days.get(d) ?? { prompts: 0, reminders: 0 }; x[what]++; days.set(d, x); };

  for (const p of input.prompts) {
    const m = known(p.metricId);
    moment(p.askedAt, "when a Prompt was asked");
    if (p.answeredAt !== null) { moment(p.answeredAt, "when a Prompt was answered"); if (p.answeredAt < p.askedAt) bad("a Prompt answered before it was asked"); if (!ANSWER_SOURCES.has(String(p.source))) bad("the channel a Prompt was answered by"); }
    const question = `${m.name}: what is the value for ${p.period}?`;
    const [prompt] = await insertSealed("prompts", ws, [{ metric_id: m.id, submitter_id: p.personId, source: p.source ?? "web_form", text: question, period_start: p.period, sent_at: p.askedAt, answered_at: p.answeredAt, answered_source: p.answeredAt ? p.source : null }]) as { id: number }[];
    const answered = p.answeredAt !== null;
    // A Delivery names the channel it was answered by as its `answer_source`; the API is no Delivery's.
    await insertSealed("deliveries", ws, [outbox({ recipient_id: p.personId, kind: "prompt", prompt_id: prompt!.id, subject: `${m.name}: please fill in`, body: question, status: answered ? "answered" : "sent", answer_source: answered && p.source !== "api" ? p.source : null, created_at: p.askedAt, sent_at: p.askedAt })]);
    tick(p.askedAt, "prompts");
    for (const r of p.reminders ?? []) {
      moment(r.at, "when a reminder went");
      if (r.state !== "sent" && r.state !== "skipped") bad("a reminder's state");
      await insertSealed("deliveries", ws, [outbox({ recipient_id: p.personId, kind: "reminder", prompt_id: prompt!.id, subject: `${m.name}: a reminder`, body: question, status: r.state === "sent" ? "sent" : "closed", last_error: r.state === "skipped" ? "Skipped: not needed." : null, created_at: r.at, sent_at: r.state === "sent" ? r.at : null })]);
      if (r.state === "sent") tick(r.at, "reminders");
    }
  }

  for (const a of input.approvals) {
    const m = known(a.metricId);
    moment(a.askedAt, "when an Approval was asked");
    if (!["approved", "sent-back", "waiting"].includes(a.outcome)) bad("how an Approval went");
    if (a.outcome !== "waiting") { moment(a.decidedAt, "when an Approval was decided"); if ((a.decidedAt as string) < a.askedAt) bad("an Approval decided before it was asked"); }
    const comment = a.comment === null ? null : words(a.comment, "an Approval's comment");
    const { data: obs } = await db().from("observations").select("id").eq("metric_id", m.id).eq("period_start", a.period).eq("workspace_id", ws).order("created_at", { ascending: false }).limit(1);
    const question = `Approve ${m.name} for ${a.period}. Reply “approve”, or “send back:” with what to check.`;
    const decided = a.decidedAt ?? a.askedAt;
    const [action] = await insertSealed("actions", ws, [{ metric_id: m.id, period_start: a.period, observation_id: obs?.[0]?.id ?? null, asker_id: a.askerId, assignee_id: a.approverId, question, kind: "task", purpose: "approval", status: a.outcome === "waiting" ? "open" : "closed", created_at: a.askedAt, updated_at: decided }]) as { id: number }[];
    if (a.outcome !== "waiting") await insertSealed("thread_messages", ws, [{ action_id: action!.id, author_id: a.approverId, body: a.outcome === "approved" ? (comment ? `Approved. ${comment}` : "Approved.") : `Sent back: ${comment ?? "please check"}`, created_at: a.decidedAt }]);
    const [delivery] = await insertSealed("deliveries", ws, [outbox({ recipient_id: a.approverId, kind: "approvals", subject: "1 value to approve", body: question, status: a.outcome === "waiting" ? "sent" : "closed", created_at: a.askedAt, sent_at: a.askedAt })]) as { id: number }[];
    if (obs?.[0]?.id) await db().from("delivery_approvals").insert({ delivery_id: delivery!.id, workspace_id: ws, position: 1, action_id: action!.id, observation_id: obs[0].id }).throwOnError();
    // Where the period stands: stuck in Approval, published after it, or asked again after it was sent back.
    await db().from("period_states").upsert({ workspace_id: ws, metric_id: m.id, period_start: a.period, state: a.outcome === "waiting" ? "approval" : a.outcome === "approved" ? "published" : "asked", approval_step: a.outcome === "waiting" ? 0 : null, approval_action_id: a.outcome === "waiting" ? action!.id : null, approval_for: null, done_steps: [], note: null, updated_at: decided }, { onConflict: "metric_id,period_start" }).throwOnError();
    tick(a.askedAt, "prompts");
  }

  for (const t of input.threads) {
    const m = known(t.metricId);
    moment(t.madeAt, "when a thread was made");
    if (t.kind !== "question" && t.kind !== "todo") bad("a thread's kind");
    if (t.dueOn !== null) day(t.dueOn, "a To-do's Due Date");
    const text = words(t.text, "a thread's text");
    const { data: obs } = await db().from("observations").select("id").eq("metric_id", m.id).eq("period_start", t.period).eq("workspace_id", ws).order("created_at", { ascending: false }).limit(1);
    const replies = t.replies ?? [];
    if (replies.length > 20) bad("more than 20 replies");
    const last = replies.reduce((x, r) => (r.at > x ? r.at : x), t.madeAt);
    const [action] = await insertSealed("actions", ws, [{ metric_id: m.id, period_start: t.period, observation_id: obs?.[0]?.id ?? null, asker_id: t.askerId, assignee_id: t.assigneeId, question: text, kind: t.kind === "todo" ? "task" : "question", due_date: t.kind === "todo" ? t.dueOn : null, status: t.done ? "closed" : "open", created_at: t.madeAt, updated_at: last }]) as { id: number }[];
    for (const r of replies) await insertSealed("thread_messages", ws, [{ action_id: action!.id, author_id: r.authorId, body: words(r.text, "a reply"), created_at: moment(r.at, "when a reply was written") }]);
  }

  // The days the Workflow "ran", so the run log of the Workspace reads like one that has been running.
  const runs = [...days.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([d, n]) => ({ workspace_id: ws, day: d, trigger: "schedule", started_at: `${d}T06:00:00.000Z`, finished_at: `${d}T06:00:05.000Z`, state: "done", prompts: n.prompts, reminders: n.reminders, escalations: 0 }));
  if (runs.length) await db().from("workflow_runs").upsert(runs, { onConflict: "workspace_id,day", ignoreDuplicates: true }).throwOnError();
  return { prompts: input.prompts.length, approvals: input.approvals.length, threads: input.threads.length };
}
