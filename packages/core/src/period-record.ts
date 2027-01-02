// A Period Record (GLOSSARY: Period Record): one Metric's value for one period with its state, every step it went
// through in order, and the Threads about it that the viewer may read. Reads one Workspace only and returns only what
// this person may see: nothing for a Metric they do not see, and Threads and the Corrections proposed in them only
// where they may read the Thread (GLOSSARY: Thread). Words are opened (sealed columns); nothing else is sent.
import { db } from "./db";
import type { Actor } from "./actor";
import { forecastApprovalThreads, getGroups, peopleFor, systemTextFor, threadReader, visibleMetricIds, withoutHeldFigures } from "./access";
import { allRows, getMetrics, getForecastSeries, getSeriesOf, heldPeriods } from "./workspace-data";
import { openRows } from "./sealed-columns";
import { yearStartOf } from "./fiscal-year";
import { periodStart } from "./periods";
import { SOURCE_LABEL } from "./format";
import { combinesValues } from "./metric-choices";
import { fillInOffer, type FillInOffer } from "./fill-in-offer";
import type { Action, Metric, PeriodStateName } from "./types";

/** One step of a period's value, in the order it happened. */
export type PeriodStep = {
  kind: "submitted" | "filled_in" | "replaced" | "changed" | "correction_proposed" | "correction_accepted" | "correction_declined" | "approved" | "sent_back" | "published" | "locked" | "unlocked" | "undone";
  /** When it happened; null for a step whose time was not kept. */
  at: string | null;
  /** Who did it, by name; null when nobody did (a Workflow closing the period). For a Filled-in Value, whose it is. */
  person: string | null;
  /** Who entered the value for that person (a Filled-in Value, spec 0046), by the same name rules; null for every other step. */
  enteredBy: string | null;
  /** Where it came from, such as "Slack" or "Web form"; null for steps that have no channel. */
  channel: string | null;
  /** The value the step is about, for a submitted, replaced, changed (a figure that was added to), Correction or undone step; null for an undone addition,
   * of which only the total before the Undo was kept. */
  value: number | null;
  /** Whether a later step replaced this value: shown struck through. */
  superseded: boolean;
  /** Why, for an unlock. */
  reason: string | null;
};

/** A Thread about the period, as far as the viewer may read it. */
export type PeriodThread = {
  id: number; question: string; kind: Action["kind"]; status: Action["status"];
  /** The first message, cut short, with who wrote it; null for a Thread without one yet. */
  first: { person: string; at: string; body: string } | null;
  /** How many messages follow the first. */
  replies: number;
};

/** What a period's page shows. */
export type PeriodRecord = {
  /** Only what names the Metric and writes its values; the rest stays on the Metric's own page. */
  metric: Pick<Metric, "id" | "name" | "slug" | "period" | "owner_id" | "decimals" | "unit" | "unit_position">;
  period: string;
  /** The value now, null while there is none. */
  value: number | null;
  /** The value was given before the period began and no actual has replaced it (GLOSSARY: Forecast). */
  forecast?: true;
  /** The value it was submitted as when a Correction replaced it. */
  originalValue: number | null;
  /** Where the period is in its Workflow; null for a Metric without one, or before it started. */
  state: PeriodStateName | null;
  /** With "submitted": the value is a running total that is not final yet (GLOSSARY: In-period Aggregation). */
  soFar?: boolean;
  /** The Workflow's note on the period, such as why a value waits. */
  note: string | null;
  steps: PeriodStep[];
  threads: PeriodThread[];
  /** Whom the viewer may fill in for, now or from the Due Date on (fill-in-offer.ts); null when nobody, and for a viewer who may not. */
  fillIn: FillInOffer | null;
};

/** The unlock reason the period's note keeps while it stays unlocked. */
const unlockReason = (note: string | null | undefined) => /^Unlocked by [^\n]*? on [^:]*: ([\s\S]*)$/.exec(note ?? "")?.[1]?.trim() || null;

/** How much of a Thread's first message the page shows: the rest is one click away. */
const FIRST_WORDS = 280;

/** What Undo left of one period: the values undone, the history rows that are therefore not a replaced value (the undone
 * one, told as "undone", and the one an Undo made current again), and who added to the figure after each history row. Only
 * for `periodRecord`, which has checked that the Metric is the viewer's to see. */
async function recordings(ws: string, metricId: number, period: string, combined: boolean): Promise<{ undone: { sender: string; at: string; value: number | null; source: string | null }[]; notReplaced: Set<number>; addedBy: Map<number, string> }> {
  const { data, error } = await db().from("value_recordings").select("op, sender_id, undone_at, undone_history_id, previous_history_id")
    .eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", period).order("undone_at").order("id");
  if (error) throw new Error("The undone values could not be read.", { cause: error });
  const found = (data ?? []).filter((r) => r.undone_at !== null);
  const addedBy = new Map((data ?? []).filter((r) => r.undone_at === null && (combined || r.op === "add") && r.previous_history_id).map((r) => [Number(r.previous_history_id), String(r.sender_id)]));
  const notReplaced = new Set(found.flatMap((r) => [r.previous_history_id, r.undone_history_id]).filter(Boolean).map(Number));
  if (!found.length) return { undone: [], notReplaced, addedBy };
  const { data: kept, error: unread } = await db().from("observation_history").select("id, observation_id, value, value_sealed, source, value_source")
    .eq("workspace_id", ws).eq("metric_id", metricId).in("id", found.map((r) => Number(r.undone_history_id)));
  if (unread) throw new Error("The undone values could not be read.", { cause: unread });
  const rows = new Map((await openRows("observation_history", ws, (kept ?? []) as Record<string, unknown>[], "display")).map((h) => [Number(h.id), h]));
  const undone = found.map((r) => {
    const row = rows.get(Number(r.undone_history_id));
    // The history row of an addition, or of a figure made from several values, is not what was sent.
    const value = !combined && r.op !== "add" && typeof row?.value === "number" ? row.value : null;
    return { sender: String(r.sender_id), at: String(r.undone_at), value, source: row?.source ? String(row.value_source ?? row.source) : null };
  });
  return { undone, notReplaced, addedBy };
}

type Draft = PeriodStep & { sort: number };
type Message = { id: number; action_id: number; author_id: string; body: string; correction_value: unknown; correction_status: string | null; created_at: string };
type Event = { id: number; at: string; actor_id: string | null; actor_name: string; kind: string; details: { period?: string; proposed_by?: string; action_id?: number } | null };

/** The record of one Metric's period, for a person who sees the Metric; null when it is not theirs to see, the period
 * is not one of the Metric's, or the Metric does not exist. `period` is the period's first day, as YYYY-MM-DD. */
export async function periodRecord(actor: Actor, slug: string, period: string): Promise<PeriodRecord | null> {
  const ws = actor.workspaceId;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(period)) || Number.isNaN(Date.parse(`${period}T00:00:00Z`))) return null;
  const metrics = await getMetrics(ws);
  const metric = metrics.find((m) => m.slug === String(slug));
  if (!metric) return null;
  const [visible, yearStart, groups] = await Promise.all([visibleMetricIds(ws, actor.personId, metrics), yearStartOf(ws), getGroups(ws)]);
  // Not the Metric's to see: nothing, and nothing to tell it from a Metric that is not there.
  if (!visible.has(metric.id)) return null;
  if (periodStart(period, metric.period, yearStart) !== period) return null;

  const combined = combinesValues(metric);
  const [{ data: obsAll }, historyAll, { data: stateRow }, { data: actionRows }, { data: auditRows }, fillIn, sent] = await Promise.all([
    db().from("observations").select("id, value, value_sealed, submitter_id, entered_by, source, original_value, original_value_sealed, imported, created_at, value_source").eq("workspace_id", ws).eq("metric_id", metric.id).eq("period_start", period).order("created_at").order("id"),
    // What each value was before it was replaced or added to (GLOSSARY: Superseded Value), in the order it happened.
    allRows<Record<string, unknown>>((from, to) => db().from("observation_history").select("id, observation_id, value, value_sealed, submitter_id, entered_by, source, recorded_at, superseded_at, change, value_source").eq("workspace_id", ws).eq("metric_id", metric.id).eq("period_start", period).order("id").range(from, to)),
    db().from("period_states").select("row_key, state, note, updated_at, so_far").eq("workspace_id", ws).eq("metric_id", metric.id).eq("period_start", period).maybeSingle().then(async (r) => ({ data: r.data ? (await openRows("period_states", ws, [r.data]))[0] : null })),
    db().from("actions").select("*").eq("workspace_id", ws).eq("metric_id", metric.id).eq("period_start", period).order("id"),
    // The few events of this Metric that belong to a period's story; their details are opened below.
    db().from("audit_events").select("id, at, actor_id, actor_name, kind, details").eq("workspace_id", ws).eq("object_type", "metric").eq("object_id", String(metric.id))
      .in("kind", ["approval.given", "approval.sent_back", "approval.skipped", "self_check.confirmed", "self_check.corrected", "correction.accepted", "correction.declined", "period.locked", "period.unlocked"])
      .order("id", { ascending: false }).limit(2000),
    fillInOffer(actor, metric.id, period),
    recordings(ws, metric.id, period, combined),
  ]);

  // A Guest is never shown the values of a period waiting for approval or rejected (AGENTS.md rule 3, spec 0107).
  const hideValues = actor.role === "guest" && (await heldPeriods(ws, metric.id)).has(period);
  const obsRows = hideValues ? [] : obsAll;
  const historyRows = hideValues ? [] : historyAll;

  // Threads this person may read, and no others: what is not theirs to read is left out whole, with its Corrections.
  const can = threadReader(actor.personId, groups, (id) => metrics.find((x) => x.id === id)?.owner_id, ws, visible);
  const opened = (await openRows("actions", ws, (actionRows ?? []) as Record<string, unknown>[])) as unknown as Action[];
  const unvouched = forecastApprovalThreads(actor.role, opened);
  const readable = await withoutHeldFigures(ws, actor.personId, actor.role, opened.filter((a) => can(a as Action & { workspace_id: string })));
  const ids = readable.map((a) => a.id);
  const messages = (ids.length ? await openRows("thread_messages", ws, (await db().from("thread_messages").select("id, action_id, author_id, body, correction_value, correction_value_sealed, correction_status, created_at").eq("workspace_id", ws).eq("status_line", false).in("action_id", ids).order("created_at").order("id")).data) : []) as unknown as Message[];
  const events = ((await openRows("audit_events", ws, (auditRows ?? []) as Record<string, unknown>[])) as unknown as Event[]).filter((e) => e.details?.period === period).reverse();

  // Names of the people on these steps only, and only of people in the Workspace now (members and Contacts, a Contact's
  // sealed name opened) and its Feeds, as the API does: anyone else, such as a former member, is "A former member".
  const people = new Set<string>([metric.owner_id]);
  for (const o of [...(obsRows ?? []), ...historyRows]) {
    if (o.submitter_id) people.add(String(o.submitter_id));
    if (o.entered_by) people.add(String(o.entered_by));
  }
  for (const m of messages) people.add(m.author_id);
  for (const e of events) if (e.actor_id) people.add(e.actor_id);
  for (const u of sent.undone) people.add(u.sender);
  for (const sender of sent.addedBy.values()) people.add(sender);
  // A Guest is told only their own name (peopleFor), and no Feed's: everyone else is "Someone".
  const guest = actor.role === "guest";
  const [inWorkspace, { data: feeds }] = await Promise.all([
    peopleFor(actor),
    guest ? Promise.resolve({ data: [] }) : db().from("feeds").select("person_id, name").eq("workspace_id", ws).in("person_id", [...people]),
  ]);
  const names = new Map<string, string>();
  for (const f of feeds ?? []) names.set(f.person_id as string, f.name as string);
  for (const p of inWorkspace) if (people.has(p.id)) names.set(p.id, p.name);
  const who = (id: unknown): string | null => (id ? names.get(String(id)) ?? (guest ? "Someone" : "A former member") : null);
  // An Audit Log event keeps the name it was written with: a person who has left is a former member, not that name.
  const actorOf = (e: Event): string => (e.actor_id ? who(e.actor_id)! : guest ? "Someone" : e.actor_name);

  const drafts: Draft[] = [];
  const push = (d: Partial<PeriodStep> & Pick<PeriodStep, "kind" | "at" | "person">) => drafts.push({ enteredBy: null, channel: null, value: null, superseded: false, reason: null, ...d, sort: drafts.length });
  // Values are sealed with the Workspace Key; one that does not open is left out of the record, never shown as ciphertext.
  const obs = (await openRows("observations", ws, (obsRows ?? []) as Record<string, unknown>[], "display")).filter((o) => typeof o.value === "number");
  const channelOf = (o: Record<string, unknown>) => (o.imported ? "Import" : SOURCE_LABEL[(o.value_source ?? o.source) as keyof typeof SOURCE_LABEL] ?? String(o.value_source ?? o.source));
  const history = (await openRows("observation_history", ws, historyRows.filter((h) => !sent.notReplaced.has(Number(h.id))), "display")).filter((h) => typeof h.value === "number");
  // A value's row is changed in place when it is replaced or added to, so its history holds what it was before. An
  // addition keeps the row's time: the new figure dates from when the one before it was superseded.
  const step = (row: Record<string, unknown>, before: Record<string, unknown> | undefined, replaces: boolean, value: number, superseded: boolean) => {
    const added = before !== undefined && (combined || before.recorded_at === row.recorded_at);
    // A Guest is not told that a value was filled in (as in the widget's history, spec 0046 story 10): it reads as the submitter's own.
    const filled = !guest && !added && Boolean(row.entered_by);
    push({
      kind: added ? "changed" : filled ? "filled_in" : replaces ? "replaced" : "submitted",
      at: (added ? before.superseded_at : row.recorded_at) as string,
      // Who added is known from what Undo keeps; the row itself still names the first sender.
      person: who(added ? sent.addedBy.get(Number(before.id)) ?? (combined ? row.submitter_id : undefined) : row.submitter_id),
      enteredBy: filled ? who(row.entered_by) : null,
      channel: added ? null : channelOf(row),
      value, superseded,
    });
  };
  // A Filled-in Value whose row is gone stays in the record, struck through.
  const kept = new Set(obs.map((o) => Number(o.id)));
  for (const h of history) if (!guest && h.entered_by && !kept.has(Number(h.observation_id))) step(h, undefined, false, Number(h.value), true);
  let originalValue: number | null = null;
  obs.forEach((o, i) => {
    let chain = history.filter((h) => Number(h.observation_id) === Number(o.id) && h.change === "updated");
    // A value a Correction changed in place was submitted as its original; the Correction's own steps carry the new one.
    // An original left on a row that was replaced since is not this value's.
    let corrected = false;
    if (o.original_value !== null && o.original_value !== undefined) {
      const cut = chain.findIndex((h, k) => Number(h.value) === Number(o.original_value) && (h.recorded_at === o.created_at || k === chain.length - 1));
      corrected = cut >= 0 || chain.length === 0;
      if (cut >= 0) chain = chain.slice(0, cut);
    }
    chain.forEach((h, k) => step(h, chain[k - 1], k > 0 || i > 0, Number(h.value), true));
    step({ ...o, recorded_at: o.created_at }, chain[chain.length - 1], chain.length > 0 || i > 0, Number(corrected ? o.original_value : o.value), i < obs.length - 1 || corrected);
    originalValue = corrected ? Number(o.original_value) : null;
  });

  // Values their sender took back (GLOSSARY: Undo), struck through, with who and when.
  for (const u of hideValues ? [] : sent.undone) push({ kind: "undone", at: u.at, person: who(u.sender), value: u.value, channel: u.source ? channelOf({ source: u.source }) : null, superseded: true });

  // Corrections proposed in a Thread this person reads, and how each was decided: by the owner (Audit Log event), or by
  // the submitter for their own value in a Self-check.
  const used = new Set<number>();
  // An event names its Thread, so a decision in a Thread this person may not read is never taken for another's; events
  // written before they did match on the author.
  const decided = (kinds: string[], by: string, action: number) => {
    const e = events.find((x) => kinds.includes(x.kind) && !used.has(x.id) && String(x.details?.proposed_by ?? x.actor_id) === by && (x.details?.action_id === undefined || x.details.action_id === action));
    if (e) used.add(e.id);
    return e;
  };
  for (const m of messages) {
    if (m.correction_value === null || m.correction_value === undefined) continue;
    const value = Number(m.correction_value);
    // The proposal and its decision stay in the story; the figure does not where values are hidden.
    const shown = hideValues || unvouched.has(m.action_id) ? null : value;
    const self = m.correction_status === "accepted" && events.some((x) => x.kind === "self_check.corrected" && !used.has(x.id) && x.actor_id === m.author_id && (x.details?.action_id === undefined || x.details.action_id === m.action_id));
    if (self) {
      const e = decided(["self_check.corrected"], m.author_id, m.action_id);
      push({ kind: "correction_accepted", at: e?.at ?? m.created_at, person: who(m.author_id), value: shown });
      continue;
    }
    push({ kind: "correction_proposed", at: m.created_at, person: who(m.author_id), value: shown, superseded: m.correction_status === "declined" });
    if (m.correction_status === "accepted" || m.correction_status === "declined") {
      const e = decided([m.correction_status === "accepted" ? "correction.accepted" : "correction.declined"], m.author_id, m.action_id);
      // Without a kept event (the demo, or one past the Audit Log's retention) the owner decided, at an unknown time.
      push({ kind: m.correction_status === "accepted" ? "correction_accepted" : "correction_declined", at: e?.at ?? null, person: e ? actorOf(e) : who(metric.owner_id), value: m.correction_status === "accepted" ? shown : null });
    }
  }

  // Approvals, Self-checks and Locks, from the Audit Log: who and when, never a value.
  const state = (stateRow?.state as PeriodStateName | undefined) ?? null;
  // The Workflow's note can say how far the value moved, so it goes with the values.
  const note = hideValues ? null : ((stateRow?.note as string | null) ?? null);
  const unlockedWhy = unlockReason(state === "published" ? note : null);
  let lockedSeen = false;
  let lastUnlock = -1;
  for (const e of events) {
    const base = { at: e.at, person: actorOf(e) };
    if (e.kind === "approval.given" || e.kind === "approval.skipped" || e.kind === "self_check.confirmed") push({ ...base, kind: "approved" });
    else if (e.kind === "approval.sent_back") push({ ...base, kind: "sent_back" });
    else if (e.kind === "period.locked") { lockedSeen = true; push({ ...base, kind: "locked" }); }
    else if (e.kind === "period.unlocked") { push({ ...base, kind: "unlocked" }); lastUnlock = drafts.length - 1; }
  }
  // The reason is kept only while the period stays unlocked, as the Workflow's note: the latest unlock carries it.
  if (lastUnlock >= 0 && unlockedWhy) drafts[lastUnlock].reason = unlockedWhy;
  // A state no event tells of: a period the Workflow closed, a published one, or one whose events are gone.
  if (state === "locked" && !lockedSeen) push({ kind: "locked", at: stateRow?.updated_at as string, person: null });
  if (state === "published") push({ kind: "published", at: stateRow?.updated_at as string, person: null, reason: lastUnlock < 0 ? unlockedWhy : null });

  // In time order; a step without a time follows the one before it, steps of one instant keep the order found.
  let before = 0;
  const timed = drafts.map((d) => { before = d.at ? Date.parse(d.at) : before; return { d, t: before }; });
  timed.sort((a, b) => a.t - b.t || a.d.sort - b.d.sort);
  const steps: PeriodStep[] = timed.map(({ d }) => ({ kind: d.kind, at: d.at, person: d.person, enteredBy: d.enteredBy, channel: d.channel, value: d.value, superseded: d.superseded, reason: d.reason }));

  // The Threads: the first message and how many replies follow, words as opened above.
  const hideSystem = await systemTextFor(actor);
  const threads: PeriodThread[] = readable.map((a) => {
    const mine = messages.filter((m) => m.action_id === a.id);
    const first = mine[0];
    return {
      id: a.id, question: hideSystem(a.question, Boolean(a.purpose)), kind: a.kind, status: a.status,
      first: first ? { person: who(first.author_id) ?? "A former member", at: first.created_at, body: (first.body ?? "").length > FIRST_WORDS ? `${first.body.slice(0, FIRST_WORDS - 1)}…` : first.body ?? "" } : null,
      replies: Math.max(0, mine.length - 1),
    };
  });

  let value: number | null = obs.length ? Number(obs[obs.length - 1].value) : null;
  // A Derived Metric has no values of its own: its value for the period is computed from its inputs.
  if (metric.formula) value = (await getSeriesOf(ws, metrics, [metric.id]))[metric.slug]?.find((p) => p.period === period)?.value ?? null;
  // Forecasts (spec 0131), asked for by name, for a period with no actual value.
  const ahead = (await getForecastSeries(ws, metrics, [metric.id]))[metric.slug]?.find((p) => p.period === period);
  const forecast = ahead !== undefined && (metric.formula ? true : value === null);
  if (forecast) value = ahead.value;
  const { id, name, slug: key, period: span, owner_id, decimals, unit, unit_position } = metric;
  return { ...(forecast ? { forecast: true as const } : {}), metric: { id, name, slug: key, period: span, owner_id, decimals, unit, unit_position }, period, value, originalValue, state, ...(state === "submitted" && stateRow?.so_far ? { soFar: true } : {}), note, steps, threads, fillIn };
}
