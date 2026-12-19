// Overdue board, the read and the one action for a person (GLOSSARY: Overdue board, Due Date, Workflow, Prompt; spec 0126, owner decision 2). It starts from the Metrics the actor
// sees (visibleMetricIds, as every widget does) and from nothing else, keeps only those with a Workflow, and asks the Schedule's own machinery who still owes a value and by when
// (askedOnMetrics), so a Metric they may not see leaves no name, no count and no gap. Owners and submitters are named only as peopleFor allows (a Guest sees nobody but themselves).
// "Ask again" sends no new kind of message: it is the Workflow's reminder (deliverPrompt with reminder), and the people to ask are worked out here, never taken from the browser.
// The widget is never carried by a View Link (namesPeople), and a Snapshot or deck draws only a count (overdue-board-rules.ts frozenCount).
import { Forbidden, type Actor } from "./actor";
import { db } from "./db";
import { yearStartOf } from "./fiscal-year";
import { listable } from "./hidden-filter";
import { arrange, BOARD_PICK_MAX, daysBetween, groupOf, isDay, type BoardFacts, type BoardRow } from "./overdue-board-rules";
import { periodLabel, type Span } from "./periods";
import { askedOnMetrics } from "./schedule";
import { workspaceToday } from "./workspace-clock";
import type { Metric } from "./types";

type WithWorkflow = Metric & { workflow_id?: number | null };

/** The Metrics this actor may put on the board: seen by them, with a Workflow, not archived, calculated, a Rating or withheld. `all` leaves out those hidden from lists; a chosen id the actor may not see is dropped as if it did not exist. */
async function boardMetrics(actor: Actor, pick: { metricIds?: unknown; metricSource?: unknown }): Promise<Map<number, WithWorkflow>> {
  const all = pick.metricSource === "all";
  const chosen = Array.isArray(pick.metricIds) ? pick.metricIds : [];
  if (chosen.length > BOARD_PICK_MAX || !chosen.every((id) => Number.isSafeInteger(id) && id > 0)) throw new Forbidden(`Ask for at most ${BOARD_PICK_MAX} Metrics by id.`);
  // A key or a Feed has no person to ask on behalf of: nothing is read.
  if ((actor as { feed?: boolean }).feed || (actor as { key?: unknown }).key || typeof actor.personId !== "string") return new Map();
  const ws = actor.workspaceId;
  const [{ getMetrics }, { visibleMetricIds }] = await Promise.all([import("./workspace-data"), import("./access")]);
  const metrics = (await getMetrics(ws)) as WithWorkflow[];
  const visible = await visibleMetricIds(ws, actor.personId, metrics);
  const only = new Set<number>(chosen as number[]);
  const usable = metrics.filter((m) => visible.has(m.id) && !!m.workflow_id && !m.archived_at && !m.formula && !m.inputs_withheld && m.kind !== "rating" && (all || only.has(m.id)));
  return new Map((all ? listable(usable) : usable).map((m) => [m.id, m]));
}

/** The board for this actor: overdue, due today and due soon values by the Workspace's day (never the browser's). `metricSource: "all"` reads every Metric they may see when it is called; otherwise `metricIds` are the ones chosen. */
export async function overdueBoard(actor: Actor, pick: { metricIds?: unknown; metricSource?: unknown }, now?: Date): Promise<BoardFacts & { today: string }> {
  const metrics = await boardMetrics(actor, pick);
  const ws = actor.workspaceId;
  const today = await workspaceToday(ws, now);
  if (!metrics.size) return { ...arrange([]), today };
  const { peopleFor } = await import("./access");
  const [{ asked }, people, yearStart] = await Promise.all([askedOnMetrics(ws, metrics, 8, now ?? new Date()), peopleFor(actor), yearStartOf(ws)]);
  const name = new Map(people.map((p) => [p.id, p.name]));
  const mine = actor.role === "owner" || actor.role === "admin";
  const rows = new Map<string, BoardRow & { owed: Set<string> }>();
  // One row per Metric: its oldest value still missing (the others come when that one is in).
  const oldest = new Map<number, string>();
  for (const a of asked) if (groupOf(a.due, today) && (!oldest.has(a.m.id) || a.start < oldest.get(a.m.id)!)) oldest.set(a.m.id, a.start);
  for (const a of asked) {
    const group = groupOf(a.due, today);
    if (!group || oldest.get(a.m.id) !== a.start) continue;
    const key = `${a.m.id}:${a.start}`;
    let row = rows.get(key);
    if (!row) {
      // A person the viewer may not see by name is not named; the lateness itself belongs to a Metric they do see.
      row = { key, metricId: a.m.id, slug: a.m.slug, name: a.m.name, start: a.start, period: periodLabel(a.start, a.m.period as Span, yearStart, true), due: a.due, group, days: Math.abs(daysBetween(today, a.due)), owner: name.get(a.m.owner_id) ?? null, owedBy: [], canAsk: actor.role !== "guest" && (mine || a.m.owner_id === actor.personId), owed: new Set() };
      rows.set(key, row);
    }
    const who = name.get(a.t.submitter_id);
    if (who && !row.owed.has(a.t.submitter_id)) {
      row.owed.add(a.t.submitter_id);
      row.owedBy.push(who);
    }
  }
  const facts = arrange([...rows.values()].map(({ owed, ...r }) => ({ ...r, owedBy: r.owedBy.sort((x, y) => x.localeCompare(y)) })));
  return { ...facts, today };
}

/** Asks again the people who still owe this value: the Workflow's reminder, sent by the actor, to those the Schedule says still owe it. Only the Metric's owner, an Admin or an Owner, and only for a Metric they see with a Workflow. Returns how many were asked. */
export async function askAgain(actor: Actor, input: { metricId: unknown; start: unknown }, now?: Date): Promise<{ asked: number }> {
  if (!Number.isSafeInteger(input.metricId) || (input.metricId as number) <= 0 || !isDay(input.start)) throw new Forbidden("Choose a Metric and a period.");
  const metrics = await boardMetrics(actor, { metricIds: [input.metricId] });
  const m = metrics.get(input.metricId as number);
  if (!m) throw new Forbidden("You cannot see that Metric.");
  if (actor.role === "guest" || (actor.role !== "owner" && actor.role !== "admin" && m.owner_id !== actor.personId)) throw new Forbidden("Only the Metric's owner or an Admin can ask again.");
  const at = now ?? new Date();
  const { asked, today } = await askedOnMetrics(actor.workspaceId, metrics, 8, at);
  const due = asked.filter((a) => a.m.id === m.id && a.start === input.start && groupOf(a.due, today) !== null);
  const who = [...new Set(due.map((a) => a.t.submitter_id))].slice(0, 25);
  // Once a day at most per person and period: pressing the button twice must not ping twice.
  const since = new Date(at.getTime() - 24 * 3_600_000).toISOString();
  const { data: recent } = who.length ? await db().from("prompts").select("submitter_id").eq("metric_id", m.id).eq("period_start", input.start as string).in("submitter_id", who).gte("sent_at", since) : { data: [] };
  const done = new Set((recent ?? []).map((r) => r.submitter_id as string));
  const dueDay = due[0]?.due ?? today;
  const { deliverPrompt } = await import("./deliveries");
  let count = 0;
  for (const submitterId of who) {
    if (done.has(submitterId)) continue;
    const sent = await deliverPrompt({ metricId: m.id, submitterId, senderId: actor.personId, period: input.start as string, note: `Reminder, due ${dueDay}.`, reminder: true });
    if (sent) count += 1;
  }
  return { asked: count };
}
