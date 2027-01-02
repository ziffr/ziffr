// Questions and tasks (GLOSSARY: Action, Question, Task, Thread, Delivery Preference): asking about a value or assigning
// work on it, replying in its Thread, closing it, and where each person hears about it. Every function takes the Actor
// first and works only inside the actor's Workspace.
import { isPracticeWorkspace, isShowcaseWorkspace } from "./practice";
import { scheduleMadeUpAnswer } from "./practice-responsive";
import { isMadeUp } from "./made-up-person";
import { MAX_PROMPT_WAYS } from "./prompt-route";
import { remindDueTasks } from "./scheduled-runs";
import { db } from "./db";
import { reserveIds, sealRow } from "./sealed-columns";
import { assertCan, Forbidden, Refused, type Actor } from "./actor";
import { assertMembersIn, assertSeesMetrics } from "./sharing";
import { deliver, deliverPrompt } from "./deliveries";
import { startAsking, stepOf } from "./asking-run";
import { finishTask, postReply } from "./threads";
import { assertPeriodTaken } from "./period-taken";
import { changeActionState } from "./action-state";
import { FROM_APP, type ChangeSource } from "./webhook-events";
import { DEMO_WORKSPACE_ID } from "./team";
import { choosable, type ConnectorId, type PreferenceKind } from "./connectors/index";
import type { ActionKind, Period } from "./types";
import { periodStart } from "./periods";
import { yearStartFor } from "./fiscal-year";
import { DemoTextRefused, inDemoVisit, visitorOptionalText } from "./demo-visitor-words";
import { visitorDue, visitorNumber } from "./demo-visitor-metrics";
import { DEMO_METRIC_WORDS } from "./demo-words";
import { workspaceToday } from "./workspace-clock";
import { peopleFor, visibleMetricIds } from "./access";
import { getMetrics } from "./workspace-data";
import { ASKS_PER_ASSIGNEE_PER_DAY_FROM_KEYS, ASKS_PER_KEY_CREATOR_PER_DAY, ASKS_PER_PERSON_PER_DAY, REPLIES_PER_KEY_CREATOR_PER_DAY } from "./ask-limits";
import { isoDay } from "./iso-day";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const KINDS: PreferenceKind[] = ["question", "task", "reminder", "update"];

/** A question or task as asked: about which value, of whom, and how. */
export type AskInput = {
  metricId: number; period: string; assigneeId: string; kind?: ActionKind; text: string;
  due?: string | null; breakdownLabel?: string | null; via?: ConnectorId | null; readGroupId?: number | null;
};

/** Refuses to ask someone who may not see the Metric: the question would show them its name and number. The asker has been
 * checked to see the Metric, so only the person is named, never anything of the Metric. */
export async function assertAssigneeSees(actor: Actor, metricId: number, assigneeId: string) {
  const ws = actor.workspaceId;
  const seen = await visibleMetricIds(ws, assigneeId, await getMetrics(ws));
  if (seen.has(metricId)) return;
  // The name comes only from people the asker may be shown: an id from elsewhere must not reveal whose it is.
  const name = String((await peopleFor(actor)).find((p) => p.id === assigneeId)?.name ?? "").trim() || "This person";
  throw new Refused(`${name} cannot see this Metric; share it with ${name === "This person" ? "them" : name} first.`);
}

/** Of the given people, those who may be asked about the Metric because they can see it: what a person picker offers, so the refusal of
 * `ask` is not met by choosing. Nothing is returned for a Metric the actor does not see. */
export async function whoCanBeAsked(actor: Actor, metricId: number, candidateIds: string[]): Promise<string[]> {
  await assertSeesMetrics(actor, [Number(metricId)]);
  // Only people the actor may be shown by name (a Guest: only themselves), never Contacts, each once and at most 50: asking about anyone else
  // would tell a Guest whether the owner sees the Metric. The batched check (visibilityOfMany) lacks the Guest narrowing for offered
  // inputs that visibleMetricIds applies, so each person is checked with the single rule, and the work is bounded by the cap.
  const wanted = new Set(candidateIds.map(String));
  const shown = (await peopleFor(actor)).filter((p) => wanted.has(p.id) && !p.contact).slice(0, 50);
  const metrics = await getMetrics(actor.workspaceId);
  const sees = await Promise.all(shown.map(async (p) => (await visibleMetricIds(actor.workspaceId, p.id, metrics)).has(Number(metricId))));
  return shown.filter((_, i) => sees[i]).map((p) => p.id);
}

/** Refuses as insertWithinLimits would, counted beforehand, for a caller that must not send anything else when the ask cannot be
 * saved. The count at saving still decides. */
export async function assertWithinAskLimits(actor: Actor, assigneeId: string): Promise<void> {
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const count = async (column: "asker_id" | "assignee_id", person: string) => {
    const { count: n, error } = await db().from("actions").select("id", { count: "exact", head: true }).eq("workspace_id", actor.workspaceId).eq(column, person).gte("created_at", since);
    if (error || n === null) throw new Error("The day's limits could not be read.");
    return n;
  };
  const asked = await count("asker_id", actor.personId);
  if (asked >= (actor.viaKey ? ASKS_PER_KEY_CREATOR_PER_DAY : ASKS_PER_PERSON_PER_DAY)) throw new Refused(`You have asked ${asked} questions and tasks today; try again tomorrow.`);
  if (actor.viaKey && (await count("assignee_id", assigneeId)) >= ASKS_PER_ASSIGNEE_PER_DAY_FROM_KEYS) throw new Refused("This person has been asked a lot today; try again tomorrow.");
}

/** Saves the Action unless the day's limits (ask-limits.ts) are used up, counting and saving in one database transaction
 * (`ask_within_limits` locks the asker, and for a key or assistant the assignee) so that asks made at the same moment cannot all
 * pass the count. The words are sealed here as insertSealed does, as the key is not in the database. A count that cannot be made
 * refuses, never lets the question through. Returns the new Action's id. */
async function insertWithinLimits(actor: Actor, row: Record<string, unknown>, reservedId?: number): Promise<number> {
  const ws = actor.workspaceId;
  // A caller that reserved the id beforehand (a key's retry record) gets exactly that Action, never one found by guess.
  const id = reservedId ?? (await reserveIds("actions", 1))[0];
  const sealedRow = await sealRow("actions", ws, { ...row, id, workspace_id: ws });
  const { data, error } = await db().rpc("ask_within_limits", {
    p_row: sealedRow,
    p_asker_limit: actor.viaKey ? ASKS_PER_KEY_CREATOR_PER_DAY : ASKS_PER_PERSON_PER_DAY,
    p_assignee_limit: actor.viaKey ? ASKS_PER_ASSIGNEE_PER_DAY_FROM_KEYS : null,
  });
  const r = data as { id?: number | string; refused?: string; count?: number } | null;
  if (error || !r) throw new Error("The question could not be sent.");
  if (r.refused === "asker") throw new Refused(`You have asked ${r.count} questions and tasks today; try again tomorrow.`);
  if (r.refused === "assignee") throw new Refused("This person has been asked a lot today; try again tomorrow.");
  if (r.id === undefined) throw new Error("The question could not be sent.");
  return Number(r.id);
}

/** The running period of a Metric, by the Workspace's day. Only called once the actor is known to see it. */
async function runningPeriod(ws: string, metricId: number): Promise<string> {
  const { data } = await db().from("metrics").select("period").eq("id", metricId).eq("workspace_id", ws).single();
  const span = data!.period as Period;
  return periodStart(await workspaceToday(ws), span, await yearStartFor(ws, span));
}

/** Asks a member about a value of a Metric the actor sees, or assigns them a task on it. Returns the Action's id. */
export async function ask(actor: Actor, input: AskInput, opts: { /** The way in (API or MCP), told to the Webhooks that hear `action.created`. */ source?: ChangeSource; /** Who the words came through (a key's name, already `viaName`): kept at the end of the question as "(via …)", so every message about the Action says it, a reminder too. */ viaLabel?: string; /** Called at once when the Action is saved, before anyone is told, so a caller can keep its id. */ onSaved?: (id: number) => Promise<void> | void; /** An Action id reserved with `reserveIds` before, used for this Action so a retry can find exactly it. */ reservedId?: number } = {}): Promise<number> {
  const kind: ActionKind = input.kind ?? "question";
  if (kind !== "question" && kind !== "task") throw new Forbidden();
  // An empty period means the running one, by the Workspace's day: the form of a Metric with no value has none to name.
  if (input.period !== "" && !DAY.test(String(input.period))) throw new Refused("Choose the period it is about.");
  if (input.due && !DAY.test(String(input.due))) throw new Error("Pick a due date.");
  // A visitor of the demo (spec 0051, ticket 11): the words pass the text rules and a Task is due within a year; only the demo's made-up
  // Members are asked (checked below, as for everyone). Nothing changes outside a visit.
  visitorDue(actor, input.due);
  const text = String(visitorOptionalText(actor, String(input.text ?? ""), "message")).trim().slice(0, 2000);
  if (!text) throw new Error("Write the question first.");
  const breakdownLabel = input.breakdownLabel ? String(visitorOptionalText(actor, String(input.breakdownLabel), "name")).slice(0, 200) : null;
  await assertSeesMetrics(actor, [Number(input.metricId)]);
  await assertMembersIn(actor, [String(input.assigneeId)]);
  const ws = actor.workspaceId;
  // Everyone is refused an assignee who cannot see the Metric, the app included (owner decision): the question would show them its name and number.
  await assertAssigneeSees(actor, Number(input.metricId), String(input.assigneeId));
  // A question is answered with a value or a Correction: never of a period further ahead than the Metric takes (spec 0131).
  // A Task asks for no value, so it may be about any period; a Correction proposed in its Thread is checked there.
  const named = input.period || await runningPeriod(ws, Number(input.metricId));
  const period = kind === "question" ? await assertPeriodTaken(ws, Number(input.metricId), named) : named;
  const { data: obs } = await db().from("observations").select("id").eq("metric_id", input.metricId).eq("period_start", period).eq("workspace_id", ws).order("created_at", { ascending: false }).limit(1);
  const group = input.readGroupId ? (await db().from("groups").select("id").eq("id", input.readGroupId).eq("workspace_id", ws).maybeSingle()).data : null;
  const id = await insertWithinLimits(actor, {
    metric_id: input.metricId, period_start: period, observation_id: obs?.[0]?.id ?? null, asker_id: actor.personId,
    assignee_id: input.assigneeId, question: opts.viaLabel ? `${text} (via ${opts.viaLabel})` : text, kind, due_date: input.due || null,
    breakdown_label: breakdownLabel,
    read_group_id: group ? input.readGroupId : null,
  }, opts.reservedId);
  // The assignee hears it where they want to, or where the asker chose for this one message.
  const via = input.via && (ws === DEMO_WORKSPACE_ID || choosable(input.via)) ? input.via : null;
  // Saved already: a caller that keeps the id must not stop the message, and a failure of its own is not the asker's.
  try { await opts.onSaved?.(id); } catch { /* the message still goes */ }
  await deliver({ kind, actionId: id, senderId: actor.personId, recipientId: input.assigneeId, via, source: opts.source });
  // In a Practice Workspace a made-up assignee answers after a moment (practice-responsive.ts); anywhere else this does nothing.
  // Inside the try: the question is saved and sent, so a failed lookup here must neither fail the call nor make a caller ask again.
  try { if (await isPracticeWorkspace(ws)) await scheduleMadeUpAnswer(ws, id, actor.personId, String(input.assigneeId)); } catch { /* it simply gets no made-up answer */ }
  return id;
}

/** Replies in an Action's Thread; only the people on it may. A "Correction: …" line proposes a new value. */
export async function reply(actor: Actor, actionId: number, body: string, correction: number | null, source: ChangeSource = FROM_APP, commands = true) {
  const value = correction === null || correction === undefined || !Number.isFinite(Number(correction)) ? null : Number(correction);
  // A visitor of the demo: the words pass the text rules and a proposed value is a reasonable number (spec 0051, ticket 11).
  visitorNumber(actor, value);
  const words = String(visitorOptionalText(actor, String(body ?? ""), "message"));
  // A reply through a key counts against the day's limit (ask-limits.ts) and says it came through the key.
  await postReply(actor.workspaceId, Number(actionId), actor.personId, words.trim().slice(0, 5000), value, source, commands, actor.viaKey ? { limited: true, via: actor.viaLabel ?? "an assistant" } : {});
}

/** The asker closes or reopens an Action. Never a Self-check: its submitter is its asker too, and one closed by hand
 * would leave the value waiting; reopened, it would decide nothing. Confirm or Correct decide it. An open Approval is
 * not closed by hand either (#444): its Approver could no longer decide it, so the value would wait for good. */
export async function setActionStatus(actor: Actor, actionId: number, status: "open" | "closed", source: ChangeSource = FROM_APP) {
  if (status !== "open" && status !== "closed") throw new Forbidden();
  if (status === "closed" && actor.viaKey) {
    // Closing tells the assignee, and reopening and closing again would tell them again: through a key those messages count against the
    // day's limit on replies. Counted before the change, not in one transaction: at most a few at the same moment may slip past.
    const since = new Date(Date.now() - 24 * 3_600_000).toISOString();
    const { count } = await db().from("deliveries").select("id", { count: "exact", head: true }).eq("workspace_id", actor.workspaceId).eq("sender_id", actor.personId).eq("kind", "closed").gte("created_at", since);
    if ((count ?? 0) >= REPLIES_PER_KEY_CREATOR_PER_DAY) throw new Refused(`You have closed ${count} questions and tasks today this way; try again tomorrow.`);
  }
  if (status === "closed") {
    const { data: a } = await db().from("actions").select("purpose, status").eq("id", Number(actionId)).eq("workspace_id", actor.workspaceId).maybeSingle();
    if (a?.purpose === "approval" && a.status === "open") throw new Error("An Approval is closed by deciding it: approve it or send it back.");
    // A Checklist Task is closed by ticking it off (finishTask), which is the Assignee's; the asker may reopen it, not close it.
    if (a?.purpose === "checklist") throw new Error("A checklist task is closed by its Assignee ticking it off.");
  }
  const r = await changeActionState(actor.workspaceId, Number(actionId), { to: status, from: status === "closed" ? ["open", "answered"] : ["answered", "closed"], line: { by: actor.personId, via: actor.viaKey ? actor.viaLabel ?? "an assistant" : undefined, limited: actor.viaKey }, guard: { askerId: actor.personId, purpose: "not_self_check" } }, source);
  if (r.refused) throw new Forbidden();
  if (!r.changed) return;
  if (status === "closed") {
    const { data } = await db().from("actions").select("assignee_id").eq("id", actionId).eq("workspace_id", actor.workspaceId).maybeSingle();
    if (data) await deliver({ kind: "closed", actionId, senderId: actor.personId, recipientId: data.assignee_id });
  }
}

/** The assignee marks their open task done, with an optional note (at most 2,000 characters) kept as the Thread's last reply. */
export async function markTaskDone(actor: Actor, actionId: number, source: ChangeSource = FROM_APP, note?: string | null) {
  // A visitor of the demo: the note passes the text rules (spec 0051, ticket 11).
  note = visitorOptionalText(actor, note, "message");
  if (!(await finishTask(actor.workspaceId, Number(actionId), actor.personId, source, note, actor.viaKey ? { limited: true, via: actor.viaLabel ?? "an assistant" } : {}))) throw new Error("That task is not open, or it is not yours.");
}

/** Where a person hears about each kind of message. A person sets their own (account-wide with `scope` "account", else for
 * this Workspace only, an override there); the team default (personId null) is
 * set by owners and admins. A null or empty choice removes the preference, so the team's applies. Prompts (kind
 * "reminder") take a list of ways in order, each once: the Prompt goes by all of them and only the first sends
 * reminders; every other kind has one way. */
export async function setPreference(actor: Actor, personId: string | null, kind: PreferenceKind, connector: ConnectorId | ConnectorId[] | null, scope: "workspace" | "account" = "workspace") {
  const ways = connector === null ? [] : Array.isArray(connector) ? connector : [connector];
  const valid = ways.every(choosable) && new Set(ways).size === ways.length && ways.length <= (kind === "reminder" ? MAX_PROMPT_WAYS : 1);
  if (!KINDS.includes(kind) || !valid) throw new Forbidden();
  // The team's default changes what every visitor is shown, so in the demo a visit sets only its own person's way (spec 0051, ticket 11).
  if (personId === null && inDemoVisit(actor)) throw new DemoTextRefused(DEMO_METRIC_WORDS.everyone);
  if (personId === null) {
    assertCan(actor, "manage-members");
    if (!ways.length) throw new Forbidden();
  } else if (personId !== actor.personId) throw new Forbidden();
  const ws = actor.workspaceId;
  // Account-wide (GLOSSARY: Delivery Preference): the person's own choice for every Workspace they are in, saved with no
  // Workspace. Only for the actor themselves, never for the team; the demo's people are made up, so there it stays in the demo.
  // A made-up person (Showcase Visit) and Practice or Showcase Workspaces keep it in the Workspace: an account-wide row would outlive the visit.
  if (scope === "account" && personId !== null && ws !== DEMO_WORKSPACE_ID && !(await isPracticeWorkspace(ws)) && !(await isShowcaseWorkspace(ws)) && !(await isMadeUp(actor))) {
    await db().from("delivery_preferences").delete().eq("user_id", personId).eq("kind", kind).is("workspace_id", null);
    if (ways.length) {
      const { error } = await db().from("delivery_preferences").insert(ways.map((c, position) => ({ user_id: personId, kind, connector: c, position, workspace_id: null })));
      if (error) throw new Error("Your choice could not be saved. Try again.");
    }
    return;
  }
  if (personId === null) await db().from("delivery_preferences").delete().is("user_id", null).eq("kind", kind).eq("workspace_id", ws);
  else await db().from("delivery_preferences").delete().eq("user_id", personId).eq("kind", kind).eq("workspace_id", ws);
  if (ways.length) {
    const { error } = await db().from("delivery_preferences").insert(ways.map((c, position) => ({ user_id: personId, kind, connector: c, position, workspace_id: ws })));
    if (error) throw new Error("Your choice could not be saved. Try again.");
  }
}

/** Starting the scheduled run by hand messages the whole workspace: outside the demo only Owners and Admins may. */
function assertRunsNow(actor: Actor): void {
  assertCan(actor, "create");
  if (actor.workspaceId !== DEMO_WORKSPACE_ID && actor.role !== "owner" && actor.role !== "admin") throw new Forbidden();
}

/** Reminds assignees of open tasks due within two days, now (the scheduled run does this each morning, spec 0005); the
 * emails are queued for the deliveries job.
 * Returns how many. */
export async function sendDueReminders(actor: Actor): Promise<number> {
  assertRunsNow(actor);
  return remindDueTasks(actor.workspaceId, await workspaceToday(actor.workspaceId));
}

/** What a scheduler would do each period: ask every submitter whose value for the current period is missing.
 * Their emails are queued for the deliveries job. Returns how many were asked, and how many requests go nowhere because
 * the person stopped them (counts only, no names). */
export async function askForMissingValues(actor: Actor): Promise<{ asked: number; stopped: number }> {
  assertRunsNow(actor);
  const ws = actor.workspaceId;
  const [{ data: tokens }, { data: metrics }] = await Promise.all([
    db().from("tokens").select("metric_id, submitter_id").eq("workspace_id", ws).is("stands_in_for", null),
    db().from("metrics").select("id, period, formula, archived_at").eq("workspace_id", ws),
  ]);
  const byId = new Map((metrics ?? []).map((m) => [m.id as number, m]));
  // Whether a Metric has its value for the current period, asked once per Metric rather than once per submitter.
  const has = new Map<number, Promise<boolean>>();
  const hasValue = (id: number, period: string) => {
    if (!has.has(id)) has.set(id, Promise.resolve(db().from("observations").select("id", { count: "exact", head: true }).eq("metric_id", id).eq("period_start", period)).then((r) => Boolean(r.count)));
    return has.get(id)!;
  };
  // One run: the several numbers one person owes can go in one message (GLOSSARY: Combined Prompt).
  const today = await workspaceToday(ws);
  const run = startAsking(ws, today);
  const step = stepOf(run);
  const count = { asked: 0, stopped: 0 };
  for (const t of tokens ?? []) {
    const m = byId.get(t.metric_id);
    if (!m || m.formula || m.archived_at) continue; // computed, or archived: never asked for
    const period = periodStart(today, m.period as Period, await yearStartFor(actor.workspaceId, m.period as Period));
    // `sent_at` is an instant, not a day of a period: "asked today" stays counted from the server's midnight.
    const [have, { count: asked }] = await Promise.all([
      hasValue(m.id, period),
      db().from("prompts").select("id", { count: "exact", head: true }).eq("metric_id", m.id).eq("submitter_id", t.submitter_id).eq("period_start", period).is("answered_at", null).is("update_request_id", null).gte("sent_at", isoDay(new Date())),
    ]);
    if (have || asked) continue; // already there, or already asked today
    // Queued: the deliveries job sends them, so asking many people never waits on the mail server.
    const sent = await deliverPrompt({ into: step.into, metricId: m.id, submitterId: t.submitter_id, senderId: actor.personId, queue: true, requested: true });
    if (sent) count[sent.stopped ? "stopped" : "asked"]++;
  }
  await run?.flush();
  return count;
}
