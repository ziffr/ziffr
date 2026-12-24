// The executor of Chat Proposals (GLOSSARY: Chat Proposal, Undo; spec 0123, ticket 3): what a claimed proposal DOES when its person pressed Yes.
// It records values (up to 10), undoes one, and changes many Metrics (spec 0138, through `changeMetricsWithKey`, which checks
// rights again), as the confirming person, through the SAME core functions the MCP Server reaches through the
// API routes (`submitObservations` of /api/v1/observations, `undoObservation` of .../observations/undo, with the room check of the daily
// limit), so every permission, Submission Rule, Value Note rule, Approval, lock, demo guard and Organisation Block applies unchanged: this
// file holds no rule of its own about values. What a chat has no Access Key for, `once` (the Idempotency-Key), is the proposal's own progress
// (chat_proposal_progress): a retried press carries on after the last item taken. The daily limit of a key (`admitValues`) has no key to
// count for here; its stand-ins are the caps reserved when the proposal was made and the per-person and per-Workspace limits every value meets
// in `submitValue` (value-admission.ts). SPEC DEVIATION, stated for the owner: spec 0123 names the route's `once` and `admitValues`; both are
// keyed to an Access Key, which a chat does not have, so the proposal's own progress table stands in for `once` and the caps for `admitValues`.
// Words are Ziffr's, composed from the core's real outcome, never from words of the model.
import { Forbidden, Refused, type Actor } from "./actor";
import { assertRoomForValues, resumedResults, submitObservations, undoObservation, type ApiItemResult, type ApiValueItem } from "./api-submissions";
import { listObservations } from "./api";
import { changeMetricsWithKey, type MetricChangesInput } from "./api-metric-changes";
import { db } from "./db";
import { escapeForChannel, type SummaryLanguage } from "./chat-proposal-summary";
import { MAX_PROPOSAL_VALUES } from "./chat-proposal-check";
import { LostChatRun, type ChatProposalApp, type ChatProposalExecutor, type ChatRunHandle } from "./chat-proposals";
import { yearStartFor } from "./fiscal-year";
import { isPeriodWord } from "./period-words";
import { SOURCE_LABEL } from "./format";
import { periodLabel } from "./periods";
import { ValuesLimited } from "./value-admission";
import { getMetrics } from "./workspace-data";
import { wordedPeriod } from "./worded-period";
import { visibleToPrograms } from "./access";

/** The typed arguments of a proposal to record values: Metric slugs, never words of the model, and no Breakdown (it cannot be undone). */
export type RecordArgs = { items: { metric: string; value: number; period?: string | null; note?: string | null }[] };
/** The typed arguments of a proposal to undo: the Metric, the first day of the period as resolved when it was proposed, and the id of the
 * value recording the person was shown (set by the proposer from the database, never parsed from a message): the database refuses the undo
 * when a newer value has arrived since. */
export type UndoArgs = { metric: string; period: string; recording: number };
/** The typed arguments of a proposal to change many Metrics (spec 0138): exactly what `changeMetricsWithKey` takes, with ids Ziffr resolved. */
export type ChangeArgs = Omit<MetricChangesInput, "dry_run">;
/** What the summary showed of such a change: the slugs it said would change. */
export type ChangeBefore = { change: string[] };

/** What the summary showed for one value, as the asker may read it: `seen` "unknown" for an add-up Metric, whose total a Submitter never sees. */
export type SeenItem = { metric: string; period?: string | null; seen: "empty" | "value" | "exists" | "unknown"; value?: number };
/** The state before, stored with a proposal (the summary's own facts, sealed). */
export type SeenBefore = { items?: SeenItem[] };

const say = (l: SummaryLanguage, en: string, de: string) => (l === "de" ? de : en);
const SLUG = /^[a-z0-9][a-z0-9-]{0,99}$/;

const isRecordArgs = (a: unknown): a is RecordArgs => {
  const items = (a as RecordArgs | null)?.items;
  return Array.isArray(items) && items.length >= 1 && items.length <= MAX_PROPOSAL_VALUES && items.every((i) => i && typeof i === "object"
    && typeof i.metric === "string" && SLUG.test(i.metric) && typeof i.value === "number" && Number.isFinite(i.value)
    && (i.period == null || typeof i.period === "string") && (i.note == null || typeof i.note === "string")
    && !("breakdown" in i));
};
const isUndoArgs = (a: unknown): a is UndoArgs => {
  const u = a as UndoArgs | null;
  return typeof u?.metric === "string" && SLUG.test(u.metric) && typeof u.period === "string" && /^\d{4}-\d{2}-\d{2}$/.test(u.period) && Number.isSafeInteger(u.recording) && u.recording >= 1;
};

const isChangeArgs = (a: unknown): a is ChangeArgs => {
  const c = a as ChangeArgs | null;
  return typeof c?.change === "string" && Array.isArray(c.metrics) && c.metrics.length >= 1 && c.metrics.every((m) => typeof m === "string" && SLUG.test(m));
};

/** The compact record of one item a run took, kept in chat_proposal_progress: slug, status and period, never a value or the core's words. */
type Taken = { metric: string; status: ApiItemResult["status"] | "undone" | "unknown"; period?: string; code?: string };

const recordTaken = async (proposalId: string, owner: string, at: number, item: Taken) => {
  const { data, error } = await db().rpc("chat_proposal_progress_append", { p_id: proposalId, p_owner: owner, p_index: at, p_item: item });
  if (error) throw new Error("The progress of the change could not be stored.");
  // Not this run's any more (taken over): it must stop and write nothing more, and end nothing.
  if (!data) throw new LostChatRun();
};

async function metricOf(actor: Actor, slug: string) {
  const metrics = await getMetrics(actor.workspaceId);
  const metric = metrics.find((m) => m.slug === slug);
  // Visibility: a Metric the person may not see answers as one that does not exist (as the API does).
  if (!metric || !(await visibleToPrograms(actor.workspaceId, actor.personId, metrics)).has(metric.id)) return null;
  return metric;
}

type Ran = Awaited<ReturnType<ChatProposalExecutor["run"]>>;

/** The executor for one chat app and language: `stale` checks again what the summary showed, `run` writes it, once. */
export function chatProposalExecutor(opts: { app: ChatProposalApp; language: SummaryLanguage }): ChatProposalExecutor {
  const { app, language: l } = opts;
  const nameOf = (n: string) => escapeForChannel(n, app, 80);
  const NOT_FOUND = say(l, "I can't find that Metric. Nothing was recorded.", "Diese Kennzahl finde ich nicht. Es wurde nichts eingetragen.");
  const CANNOT = say(l, "I can't do that. Ask me again.", "Das kann ich nicht tun. Frag mich bitte noch einmal.");
  
  /** Why a change is no longer what the person was shown, in words that tell only what they may read; null where it still holds. */
  async function stale(actor: Actor, args: unknown, before: unknown, skip = 0): Promise<string | null> {
    if (isChangeArgs(args)) return skip ? null : staleChange(actor, args, (before as ChangeBefore | null)?.change ?? []);
    const seen = (before as SeenBefore | null)?.items ?? [];
    const entries: { metric: string; period?: string | null; seen?: SeenItem }[] = isRecordArgs(args)
      ? args.items.map((i, at) => ({ metric: i.metric, period: i.period, seen: seen[at] }))
      : isUndoArgs(args) ? [{ metric: args.metric, period: args.period, seen: seen[0] }] : [];
    if (!entries.length) return CANNOT;
    // `skip`: items an earlier run of this very proposal took are not looked at again, what they wrote is no change.
    for (const e of entries.slice(skip)) {
      const metric = await metricOf(actor, e.metric);
      if (!metric) return NOT_FOUND;
      const shown = nameOf(metric.name);
      if ((metric as { archived_at?: string | null }).archived_at) return say(l, `${shown} was archived in the meantime, so I did not record it.`, `${shown} wurde inzwischen archiviert, deshalb habe ich nichts eingetragen.`);
      // The Metric may have turned this chat app off since the summary: nothing is written (a value from the app would be refused anyway).
      if (isRecordArgs(args) && !metric.sources.includes(app)) return say(l, `${shown} doesn’t take values from ${SOURCE_LABEL[app]} now, so I did not record it.`, `${shown} nimmt keine Werte mehr aus ${SOURCE_LABEL[app]} an, deshalb habe ich nichts eingetragen.`);
      if (!e.period) continue;
      let start = e.period;
      if (isPeriodWord(start)) {
        const worded = await wordedPeriod(actor.workspaceId, metric, start, true);
        if (!worded.ok) return say(l, "That changed in the meantime, so I did not record it. Ask me again.", "Das hat sich inzwischen geändert, deshalb habe ich nichts eingetragen. Frag mich bitte noch einmal.");
        start = worded.period;
      }
      // A locked period is refused up front for every item, whatever the Metric adds up: the submit would otherwise send a Correction.
      const { data: lockedRow } = await db().from("period_states").select("state").eq("workspace_id", actor.workspaceId).eq("metric_id", metric.id).eq("period_start", start).eq("state", "locked").maybeSingle();
      if (lockedRow) return say(l, `That period of ${shown} is locked, so I did not record it.`, `Dieser Zeitraum von ${shown} ist gesperrt, deshalb habe ich nichts eingetragen.`);
      if (e.seen === undefined || e.seen.seen === "unknown") continue;
      // What the asker may read now, as the API shows it to them (visibility is listObservations' own).
      let now: { value: number; state: string } | undefined;
      try { now = (await listObservations(actor, e.metric, { from: start, to: start, limit: 1 })).items[0]; } catch (err) { if (err instanceof Forbidden) return NOT_FOUND; throw err; }
      const was = e.seen.seen;
      const differs = (was === "empty" && now) || ((was === "value" || was === "exists") && !now) || (was === "value" && now && e.seen.value !== undefined && now.value !== e.seen.value);
      if (differs) {
        const label = periodLabel(start, metric.period, await yearStartFor(actor.workspaceId, metric.period));
        const words = now ? say(l, `is now ${now.value}`, `ist jetzt ${now.value}`) : say(l, "is now empty", "ist jetzt leer");
        return say(l, `That changed while you were deciding: ${shown}, ${label} ${words}. Nothing was recorded. Say it again if you still want it.`, `Das hat sich geändert, während du entschieden hast: ${shown}, ${label} ${words}. Es wurde nichts eingetragen. Sag es noch einmal, wenn du es weiter willst.`);
      }
    }
    return null;
  }

  /** A change to many holds while the same Metrics would still change; anything else (a right lost, a Metric changed) is stale. */
  async function staleChange(actor: Actor, args: ChangeArgs, shown: string[]): Promise<string | null> {
    const changed = say(l, "That changed in the meantime, so I did nothing. Ask me again.", "Das hat sich inzwischen geändert, deshalb habe ich nichts getan. Frag mich bitte noch einmal.");
    try {
      const now = (await changeMetricsWithKey(actor, { ...args, dry_run: true }, undefined, { noPeopleSteps: true })).metrics.filter((m) => m.outcome === "change" && !m.needs_confirmation).map((m) => m.metric);
      return now.length === shown.length && now.every((s) => shown.includes(s)) ? null : changed;
    } catch (e) {
      if (e instanceof Refused || e instanceof Forbidden) return changed;
      throw e;
    }
  }

  async function changeMany(actor: Actor, args: ChangeArgs, proposalId: string, started: ChatRunHandle): Promise<Ran> {
    // A run that took over never changes a second time (a Submitter may already have been sent the message).
    const earlier = started.done[0];
    if (earlier) return { sentence: say(l, "I could not confirm whether all of it was changed. Please check in Ziffr.", "Ich konnte nicht bestätigen, ob alles geändert wurde. Bitte sieh in Ziffr nach."), result: { unsure: 1 }, outcome: "done" };
    const { data: mine } = await db().rpc("chat_proposal_progress_alive", { p_id: proposalId, p_owner: started.owner, p_index: 0 });
    if (!mine) throw new LostChatRun();
    let done: Awaited<ReturnType<typeof changeMetricsWithKey>>;
    try {
      done = await changeMetricsWithKey(actor, args, "Changed through Ask Ziffr", { noPeopleSteps: true });
    } catch (e) {
      // Refused before anything was written: the core's own words.
      if (!(e instanceof Refused || e instanceof Forbidden)) throw e;
      await recordTaken(proposalId, started.owner, 0, { metric: args.metrics[0], status: "refused", code: "rule" });
      return { sentence: say(l, `Nothing was changed. ${escapeForChannel(e.message, app, 300)}`, `Es wurde nichts geändert. ${escapeForChannel(e.message, app, 300)}`), result: { refused: args.metrics.length }, outcome: "refused" };
    }
    await recordTaken(proposalId, started.owner, 0, done.changed ? { metric: args.metrics[0], status: "recorded" } : { metric: args.metrics[0], status: "refused", code: "rule" });
    const lines = [say(l, `Changed: ${done.changed}.`, `Geändert: ${done.changed}.`)];
    if (done.already) lines.push(say(l, `Already so: ${done.already}.`, `Schon so: ${done.already}.`));
    const not = done.metrics.filter((m) => m.outcome === "cannot");
    if (not.length) lines.push(say(l, `Not changed: ${not.length}.`, `Nicht geändert: ${not.length}.`), ...not.slice(0, 10).map((m) => `- ${m.name === null ? say(l, "One that was not found", "Eine nicht gefundene") : nameOf(m.name)}: ${escapeForChannel(m.reason ?? "", app, 160)}`));
    if (done.note) lines.push(escapeForChannel(done.note, app, 200));
    return { sentence: lines.join("\n"), result: { recorded: done.changed, already: done.already, refused: done.cannot }, outcome: done.changed ? "done" : "refused" };
  }

  async function recordValues(actor: Actor, args: RecordArgs, proposalId: string, started: ChatRunHandle): Promise<Ran> {
    // The daily limits on values: asked before any is taken, so a call that finds no room is refused whole and nothing is written. A run that
    // took over keeps the room its first run asked for.
    if (!started.resumed) {
      try { await assertRoomForValues(actor, args.items.length); } catch (e) {
        if (e instanceof ValuesLimited) return { sentence: say(l, `Nothing was recorded: ${escapeForChannel(e.message, app, 300)}`, `Es wurde nichts eingetragen: ${escapeForChannel(e.message, app, 300)}`), result: { refused: args.items.length }, outcome: "refused" };
        throw e;
      }
    }
    // Always asked which period when none was named: a chat never puts a value on a guess.
    const items: ApiValueItem[] = args.items.map((i) => ({ metric: i.metric, value: i.value, ...(i.period ? { period: i.period } : {}), ...(i.note ? { note: i.note } : {}), ask_which_period: true }));
    const prior = started.done.map((t, i): ApiItemResult => (t.status === "unknown" ? { metric: args.items[i]?.metric ?? "", status: "refused", code: "failed", detail: "" } : t.status === "recorded" || t.status === "awaiting_approval" ? { metric: t.metric, status: t.status, period: t.period ?? "", value: 0, detail: "" } : t.status === "which_period" ? { metric: t.metric, status: "which_period", detail: "" } : { metric: t.metric, status: "refused", code: (t.code ?? "failed") as "failed", detail: "" }));
    let at = started.done.length;
    const taken = [...started.done];
    const { results } = await submitObservations(actor, items, undefined, {
      done: resumedResults({ done: prior, record: async () => {} }, items.length),
      alive: async () => {
        // Before each item: still the owner, and the item is marked as being written (a takeover then never writes it again).
        const { data } = await db().rpc("chat_proposal_progress_alive", { p_id: proposalId, p_owner: started.owner, p_index: at });
        if (!data) throw new LostChatRun();
      },
      record: async (r) => {
        const t: Taken = { metric: r.metric, status: r.status, ...("period" in r ? { period: r.period } : {}), ...("code" in r ? { code: r.code } : {}) };
        await recordTaken(proposalId, started.owner, at, t);
        at += 1;
        taken.push(t);
      },
    }, app);
    const metrics = await getMetrics(actor.workspaceId);
    const seeable = await visibleToPrograms(actor.workspaceId, actor.personId, metrics);
    const lines: string[] = [];
    let recorded = 0, waiting = 0, refused = 0, uncertain = 0;
    for (const [i, r] of results.entries()) {
      const metric = metrics.find((m) => m.slug === r.metric);
      // A Metric the person can no longer see is not named: the words say "one of the values".
      const shownMetric = metric && seeable.has(metric.id) && !(r.status === "refused" && r.code === "not_found") ? metric : undefined;
      const name = shownMetric ? nameOf(shownMetric.name) : say(l, "One of the values", "Einer der Werte");
      const when = "period" in r && r.period && shownMetric ? `, ${escapeForChannel(periodLabel(r.period, shownMetric.period, await yearStartFor(actor.workspaceId, shownMetric.period)), app, 40)}` : "";
      if (r.status === "recorded") { recorded += 1; lines.push(`${name}${when}: ${say(l, "recorded.", "eingetragen.")}`); }
      else if (r.status === "awaiting_approval") { waiting += 1; lines.push(`${name}${when}: ${say(l, "recorded; it will wait for approval.", "eingetragen; es wartet auf Freigabe.")}`); }
      else if (r.status === "which_period") { refused += 1; lines.push(`${name}: ${say(l, "not recorded, I need to know which period you mean.", "nicht eingetragen, ich muss wissen, welchen Zeitraum du meinst.")}`); }
      else {
        refused += 1;
        // Failed (may have been written) and locked (a Correction proposal may have gone out) count as sent: the cap is not given back.
        if ("code" in r && (r.code === "failed" || r.code === "locked")) uncertain += 1;
        // The core's own sentence for a refusal (a rule, a lock, no right), as MCP says it to the same person; the words of a resumed item were not kept.
        if ("code" in r && r.code === "failed") lines.push(`${name}${when}: ${say(l, "I could not confirm whether this was recorded, please check in Ziffr.", "Ich konnte nicht bestätigen, ob das eingetragen wurde, bitte sieh in Ziffr nach.")}`);
        else lines.push(`${name}${when}: ${say(l, "not recorded", "nicht eingetragen")}${i >= started.done.length && r.detail ? `: ${escapeForChannel(r.detail, app, 300)}` : "."}`);
      }
    }
    const sentence = lines.join("\n");
    const result = { recorded, waiting, refused, items: taken.map((t) => ({ metric: t.metric, status: t.status, ...(t.period ? { period: t.period } : {}) })) };
    // Nothing written and nothing that may have been: the proposal ends refused and gives back what it held against the cap.
    if (recorded + waiting === 0 && uncertain === 0 && !started.resumed) return { sentence, result, outcome: "refused" };
    return { sentence, result, outcome: "done" };
  }

  async function undo(actor: Actor, args: UndoArgs, proposalId: string, started: ChatRunHandle): Promise<Ran> {
    const metric = await metricOf(actor, args.metric);
    const name = metric ? nameOf(metric.name) : say(l, "that Metric", "diese Kennzahl");
    const said = say(l, `Took back the last value of ${name}.`, `Den letzten Wert von ${name} zurückgenommen.`);
    // A run that took over finds the undo it already did: a second Undo would only say "already undone".
    const earlier = started.done[0];
    if (earlier?.status === "undone") return { sentence: said, result: { undone: 1, items: [{ metric: args.metric, status: "undone", period: earlier.period }] }, outcome: "done" };
    // A run that took over finds an undo whose result is not known: it is never done twice, and the person checks.
    if (earlier?.status === "unknown") return { sentence: say(l, `I could not confirm whether the last value of ${name} was taken back. Please check in Ziffr.`, `Ich konnte nicht bestätigen, ob der letzte Wert von ${name} zurückgenommen wurde. Bitte sieh in Ziffr nach.`), result: { unsure: 1 }, outcome: "done" };
    try {
      // The in-flight marker, as for a value: a takeover that finds it marked treats the undo as unknown and does not repeat it.
      const { data: mine } = await db().rpc("chat_proposal_progress_alive", { p_id: proposalId, p_owner: started.owner, p_index: 0 });
      if (!mine) throw new LostChatRun();
      const done = await undoObservation(actor, args.metric, { period: args.period, recording: args.recording }, { type: app });
      await recordTaken(proposalId, started.owner, 0, { metric: args.metric, status: "undone", period: done.period });
      return { sentence: said, result: { undone: 1, items: [{ metric: args.metric, status: "undone", period: done.period }] }, outcome: "done" };
    } catch (e) {
      // The core's own words for why an Undo cannot be done (24 hours, another value since, approved, ...): nothing was changed.
      if (e instanceof Refused || e instanceof Forbidden) {
        // The core changed nothing: the in-flight marker is cleared by a non-write item (not "failed" or "locked"), so the end may give the reservation back.
        await recordTaken(proposalId, started.owner, 0, { metric: args.metric, status: "refused", code: e instanceof Refused ? "rule" : "not_found" });
      }
      if (e instanceof Refused) {
        const words = escapeForChannel(e.message, app, 300);
        // The core's words often begin "Nothing was undone": not said twice.
        return { sentence: /^nothing was undone/i.test(e.message) ? words : say(l, `Nothing was undone. ${words}`, `Es wurde nichts zurückgenommen. ${words}`), result: { refused: 1 }, outcome: "refused" };
      }
      if (e instanceof Forbidden) return { sentence: NOT_FOUND, result: { refused: 1 }, outcome: "refused" };
      throw e;
    }
  }

  return {
    stale: (actor, args, before, skip) => stale(actor, args, before, skip),
    async run(actor, args, proposalId, handle) {
      if (isRecordArgs(args)) return recordValues(actor, args, proposalId, handle);
      if (isUndoArgs(args)) return undo(actor, args, proposalId, handle);
      if (isChangeArgs(args)) return changeMany(actor, args, proposalId, handle);
      return { sentence: CANNOT, result: { refused: 1 }, outcome: "refused" };
    },
  };
}
