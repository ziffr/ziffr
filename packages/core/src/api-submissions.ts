// Values from programs (spec 0002, ticket #49; GLOSSARY: Access Key, Source, In-period Aggregation, Lock, Approval). A key
// submits through its creator's own Token and the same submitValue as a form or Slack, so a program meets every rule a
// person meets; the value names the key, and the key may undo it (GLOSSARY: Undo). Idempotency keys and the daily limit
// on values live here too, in Postgres.
import { withBatchReads } from "./batch-reads";
import { KIT_LOCKED } from "./kit-lock";
import { createHash, randomUUID } from "node:crypto";
import { assertScope, Forbidden, Refused, type Actor, type KeyActor, type FeedActor } from "./actor";
import { missingAskedPeriod } from "./asked-periods";
import { visibleToPrograms } from "./access";
import { db } from "./db";
import { sendingLimit } from "./sending-limit";
import { sendingLimitDefault } from "./sending-limits";
import { openRows } from "./sealed-columns";
import { submitCaptured, submitValue, submissionEffects, type SubmissionEffects } from "./submissions";
import { noteWanted } from "./note-question";
import { cleanNote, type NoteSaved } from "./value-note-store";
import { undoValue, type Undone } from "./undo-value";
import type { ChangeSource } from "./webhook-events";
import { getMetrics } from "./workspace-data";
import { periodLabel, periodStart } from "./periods";
import { isPeriodWord } from "./period-words";
import { admitSubmitted, ValuesLimited } from "./value-admission";
import { wordedPeriod } from "./worded-period";
import { RAW_ALLOWANCE_WORDS } from "./raw-allowance";
import { SOURCE_LABEL } from "./format";
import { yearStartFor } from "./fiscal-year";
import { unusualWarning } from "./workflow-engine";
import { workspaceToday } from "./workspace-clock";
import { offeredWays, teamsOffered } from "./teams-api";

/** Refusals in words that hold nothing but the rule, for keys that may not read values (and Feeds, which never do). */
export const REFUSED: Record<string, string> = {
  rejected_duplicate: "This period already has a value, and the Metric's rule rejects a second one.",
  rejected_derived: "This is a Derived Metric: it is computed, never submitted.",
  rejected_archived: "This Metric is archived.",
  rejected_not_a_step: "This Metric is a Rating: a value is one of the Steps of its Scale.",
  rejected_period_condensed: "This period was condensed; it takes no more values.",
  rejected_raw_allowance: RAW_ALLOWANCE_WORDS,
  rejected_source: "This Metric does not take values from the API.",
  rejected_period: "That is not the first day of one of this Metric's periods, or it is further ahead than this Metric takes values for.",
  rejected_no_value: "The value is not a number.",
  rejected_rate_limited: "Too many values were sent today to take another. Try again later.",
  rejected_breakdown: "The breakdown's rows cannot stand as they were given (a parent that is no row, a row that is a part of itself, or too many rows or levels).",
};

/** Values one key may submit in any 24 hours, unless ZIFFR_LIMIT_VALUES_PER_KEY_PER_DAY says otherwise (the default). */
export const VALUES_PER_DAY = sendingLimitDefault("valuesPerKey");
/** How long an idempotency key's first answer is kept. */
export const IDEMPOTENCY_HOURS = 24;

/** What a program sends: a value, optionally its period (first day, or a period word such as `last`; default the
 * current one) and a Breakdown. With `ask_which_period`, as an assistant sends it, a value without a period is not recorded while the period that ended
 * last is still missing (spec 0077). */
export type ApiSubmissionInput = { value: number; period?: string | null; breakdown?: { label: string; value: number; parent?: string | null }[] | null; ask_which_period?: boolean;
  /** A Value Note on the value (spec 0064): untrusted, cleaned and bounded when saved; the value stands without it. */
  note?: string | null };

/** What became of a program's value (for a key without metrics:read: the value it sent, and words that hold no
 * earlier value or Metric name): recorded (published, or awaiting Approval as an Unusual Value or under a Workflow
 * that approves every value), or refused because the period is locked (it went to the Metric's owner as a proposed
 * Correction), because the key's creator does not submit to the Metric, or by another rule (the In-period Aggregation, a
 * Derived Metric, a bad period), or not recorded because it must be said which period is meant, or because a period word
 * names another unit than the Metric's Period (`wrong_unit`). `missing_period`, for
 * a value that named no period, is the period that ended last and still has no value; never for a key without
 * metrics:read. */
export type ApiSubmissionResult =
  | { ok: true; status: "recorded" | "awaiting_approval"; period: string; value: number; detail: string; unusual?: { reasons: string[]; expected: string }; missing_period?: string; note?: NoteSaved; value_note_wanted?: true }
  | { ok: false; reason: "locked" | "not_submitter" | "period_condensed" | "raw_allowance" | "refused" | "which_period" | "wrong_unit"; detail: string; note?: NoteSaved };

/** The Metric a program sends to or undoes on, with the creator's own Token for it, and whether the key may read.
 * Visibility: a Metric the creator does not see is Forbidden, like one that does not exist; so is, for a key that may
 * only submit, one they hold no Token for, as such a key learns nothing it could not send. The note call uses the
 * same gate. */
export async function sendingTo(actor: Actor | KeyActor, slug: string) {
  const metrics = await getMetrics(actor.workspaceId);
  const metric = metrics.find((m) => m.slug === String(slug));
  if (!metric || !(await visibleToPrograms(actor.workspaceId, actor.personId, metrics)).has(metric.id)) throw new Forbidden();
  // The creator's own Token, not one they hold as a Stand-in: a key acts as its creator only.
  const { data: tokens } = await db().from("tokens").select("code").eq("workspace_id", actor.workspaceId).eq("metric_id", metric.id).eq("submitter_id", actor.personId).is("stands_in_for", null).order("id").limit(1);
  // A key that may only submit learns nothing it could not send: not which Metrics its creator sees, not a value
  // already there. Its answers name no Metric and no earlier value (they are the submitter's own words otherwise).
  const reads = !actor.key || actor.key.scopes.includes("metrics:read");
  const token = tokens?.[0] as { code: string } | undefined;
  if (!token && !reads) throw new Forbidden();
  return { metric, token, reads };
}

/** Submits a value for the Metric with this slug (scope values:submit). A Metric the key's creator does not see is
 * Forbidden, like one that does not exist. */
export async function submitObservation(actor: Actor | KeyActor, slug: string, input: ApiSubmissionInput, effects: SubmissionEffects = submissionEffects, via?: ChatSource): Promise<ApiSubmissionResult> {
  assertScope(actor, "values:submit");
  const { metric, token, reads } = await sendingTo(actor, slug);
  if (!token) return { ok: false, reason: "not_submitter", detail: `You do not submit values for ${metric.name}.` };
  const value = Number(input.value);
  const breakdown = (input.breakdown ?? []).map((r) => ({ label: Array.from(String(r.label)).slice(0, 200).join(""), value: Number(r.value), ...(typeof r.parent === "string" ? { parent: Array.from(r.parent).slice(0, 200).join("") } : {}) }));
  let period = input.period;
  // The day the sender named: a word is worked out here, once, so that the value and the answer mean the same day.
  let named = period || undefined;
  if (isPeriodWord(period)) {
    const worded = await wordedPeriod(actor.workspaceId, metric, period, reads);
    if (!worded.ok) return { ok: false, reason: "wrong_unit", detail: `Nothing was recorded. ${worded.detail}` };
    period = named = worded.period;
  }
  let missing: string | null = null;
  if (!period) {
    const [today, yearStart] = await Promise.all([workspaceToday(actor.workspaceId), yearStartFor(actor.workspaceId, metric.period)]);
    period = periodStart(today, metric.period, yearStart);
    // Which period (spec 0077). Visibility: that a period has no value says something about the Metric's values, so a
    // key that may not read metrics is neither asked nor told: its value goes to the running period, as it always did.
    if (reads) {
      missing = await missingAskedPeriod(actor.workspaceId, metric, today, yearStart).catch((e) => {
        // An assistant's value is not placed on a guess; a program's goes in as documented, without the extra word.
        if (input.ask_which_period) throw e;
        return null;
      });
    }
    if (missing && input.ask_which_period) {
      const name = (start: string) => periodLabel(start, metric.period, yearStart);
      return { ok: false, reason: "which_period", detail: `Nothing was recorded. No period was named, and ${name(missing)} has no value for ${metric.name} although it is asked for. Which period is the value for: ${name(missing)} (period ${missing}), which has ended, or ${name(period)} (period ${period}), which is running? Send it again with that period.` };
    }
  }
  // A value the person confirmed in a chat app is recorded as that app's, like Quick add's (the Metric's Sources decide, its history
  // says Slack, Teams, Telegram or WhatsApp); only a program's goes in as the API's.
  const result = via
    ? (await submitCaptured({ source: via, sender: "", text: JSON.stringify({ value, period, breakdown: breakdown.length ? breakdown : undefined }).slice(0, 4000), value: { value, breakdown }, period: named, valueNote: input.note ?? undefined, workspaceId: actor.workspaceId }, metric.id, effects, actor.personId)).result
    : await submitValue({
      source: "api", sender: token.code, text: JSON.stringify({ value, period, breakdown: breakdown.length ? breakdown : undefined }).slice(0, 4000),
      value: { value, breakdown }, period: named, valueNote: input.note ?? undefined, accessKeyId: actor.key ? Number(actor.key.id) : undefined, workspaceId: actor.workspaceId,
    }, effects);
  // Visibility: why a note was not kept can tell what a period holds (as many notes as it keeps), so a key that may not
  // read metrics is told only what is wrong with the words it sent. Accepted: such a key still sees `saved: false` on a
  // valid note when the period holds as many as it keeps, as a note that was not kept is never reported as kept; the
  // words give no reason.
  const kept = result.valueNote && !result.valueNote.saved && !reads ? { saved: false as const, reason: ownNoteProblem(input.note) } : result.valueNote;
  const noted = kept ? { note: kept } : {};
  // The daily limit on values (value-admission.ts): thrown, so the API answers 429 and no Idempotency-Key keeps the refusal.
  if (result.outcome === "rejected_rate_limited") throw new ValuesLimited(result.detail, result.retryAfter ?? 60);
  if (result.outcome === "proposed_locked") return { ok: false, reason: "locked", detail: reads ? result.detail : "The period is locked; the value went to the Metric's owner as a proposed correction.", ...noted };
  // Before the other refusals, so a program can tell a condensed period (409) from a rule that refused its value (422).
  if (result.outcome === "rejected_period_condensed") return { ok: false, reason: "period_condensed", detail: reads ? result.detail : REFUSED.rejected_period_condensed };
  // The Workspace's allowance on Raw Records is reached (raw-allowance.ts): nothing was recorded, nothing was deleted; the words hold no count.
  if (result.outcome === "rejected_raw_allowance") return { ok: false, reason: "raw_allowance", detail: RAW_ALLOWANCE_WORDS };
  // A key that reads is told which Sources the Metric takes and how to change them, so a Metric made without the API
  // Source is not a dead end (ticket #612); one that may not read learns nothing it could not send.
  // The chat app itself turned off for this Metric: said in Ziffr's words, naming only the Metric the person confirmed.
  if (via && !result.ok && result.outcome === "rejected_source") return { ok: false, reason: "refused", detail: `${metric.name} doesn’t accept values from ${SOURCE_LABEL[via]}. The Metric's owner or an Editor can turn it on in the Metric's settings in Ziffr.` };
  if (!result.ok && result.outcome === "rejected_source" && reads) {
    const accepted = offeredWays(metric.sources, await teamsOffered(actor.workspaceId)).map((x) => SOURCE_LABEL[x] ?? x).join(", ") || "none";
    return { ok: false, reason: "refused", detail: `${metric.name} doesn’t accept values from the API. It accepts values from: ${accepted}. The Metric's owner or an Editor can turn the API Source on with update_metric (sources: list every Source to keep, api among them; PATCH /metrics/{slug} for programs), or in the Metric's settings in Ziffr.` };
  }
  // A refused breakdown is told in its own words even to a key that may not read: they name only the rows it sent.
  if (!result.ok) return { ok: false, reason: result.outcome === "rejected_no_token" ? "not_submitter" : "refused", detail: reads || result.outcome === "rejected_breakdown" ? result.detail : REFUSED[result.outcome] ?? "The Metric's rules refused the value." };
  const { data: state } = await db().from("period_states").select("state").eq("metric_id", metric.id).eq("period_start", period).maybeSingle();
  const { data: latestRows } = await db().from("observations").select("id, value, value_sealed").eq("workspace_id", actor.workspaceId).eq("metric_id", metric.id).eq("period_start", period).order("created_at", { ascending: false }).limit(1);
  const [latest] = await openRows("observations", actor.workspaceId, (latestRows ?? []) as Record<string, unknown>[], "display");
  const status = state?.state === "approval" ? "awaiting_approval" : "recorded";
  if (!reads) return { ok: true, status, period, value, detail: status === "recorded" ? "Recorded." : "Recorded; it waits for Approval.", ...noted, ...(await askAssistant(actor, metric.id, period, input, value, undefined, null)) };
  // A warning, never a refusal: the value is in (or waits for Approval); a key that reads learns why it looks unusual.
  const unusual = await unusualWarning(metric.id, period);
  const wanted = await askAssistant(actor, metric.id, period, input, typeof latest?.value === "number" ? latest.value : value, latest?.id, actor.personId);
  return { ok: true, status, period, value: typeof latest?.value === "number" ? latest.value : value, detail: result.detail, ...(unusual ? { unusual } : {}), ...(missing ? { missing_period: missing } : {}), ...noted, ...wanted };
}

// Whether the answer asks the assistant to ask for a note: only for an assistant (`ask_which_period` marks one; the MCP
// Server sends it), only when no note came, and never for a program's or a Feed's values.
async function askAssistant(actor: Actor | KeyActor, metricId: number, period: string, input: ApiSubmissionInput, value: number, observationId: unknown, seer: string | null): Promise<{ value_note_wanted?: true }> {
  if (!input.ask_which_period || (input.note ?? "") !== "") return {};
  const at = { metricId, period, authorId: actor.personId, value, ...(observationId === undefined ? {} : { observationId: Number(observationId) }) };
  return (await noteWanted(actor.workspaceId, at, seer)) ? { value_note_wanted: true } : {};
}

/** What is wrong with a note's own words, for a sender who may be told nothing about the period. */
export function ownNoteProblem(words: unknown): string {
  const cleaned = cleanNote(words, "refuse");
  return "problem" in cleaned ? cleaned.problem : "The note could not be saved. The value stands.";
}

/** The chat apps whose Source a confirmed chat value is recorded under (the Source ids of Slack, Teams, Telegram and WhatsApp). */
export type ChatSource = "slack" | "teams" | "telegram" | "whatsapp";

/** The most values one call may send (spec 0077, #1547). */
export const VALUES_PER_CALL = 50;

/** One of several values: the Metric's slug and what a single submission takes. */
export type ApiValueItem = ApiSubmissionInput & { metric: string };

/** What became of one of several values. `code`, for a refused one, is the single call's error code, `not_found`, or
 * `failed` where it is not known whether the value was written. */
export type ApiItemResult = { metric: string; detail: string; note?: NoteSaved; value_note_wanted?: true } & (
  | { status: "recorded" | "awaiting_approval"; period: string; value: number; unusual?: { reasons: string[]; expected: string }; missing_period?: string }
  | { status: "which_period" }
  | { status: "refused"; code: "locked" | "period_condensed" | "raw_allowance" | "forbidden" | "unprocessable" | "not_found" | "failed" }
);

const CODE = { locked: "locked", period_condensed: "period_condensed", raw_allowance: "raw_allowance", not_submitter: "forbidden", refused: "unprocessable", wrong_unit: "unprocessable" } as const;

/** Submits several values, each as `submitObservation` takes one and in the order sent (scope values:submit; GLOSSARY:
 * Value Note), so every rule, limit on words and visibility check is the single value's. One that is refused does not
 * stop the rest. `untouched`: every one only asks which period is meant, so nothing at all was written or sent.
 * Visibility: nothing is added up or compared across the values, and a Metric the creator does not see answers as one
 * that does not exist. */
export async function submitObservations(actor: Actor | KeyActor, items: ApiValueItem[], effects: SubmissionEffects = submissionEffects, progress?: BatchProgress<ApiItemResult>, via?: ChatSource): Promise<{ results: ApiItemResult[]; untouched: boolean }> {
  // The values share their settings reads (batch-reads.ts), so a long call answers before a proxy gives up.
  return withBatchReads(() => recordObservations(actor, items, effects, progress, via));
}

async function recordObservations(actor: Actor | KeyActor, items: ApiValueItem[], effects: SubmissionEffects, progress?: BatchProgress<ApiItemResult>, via?: ChatSource): Promise<{ results: ApiItemResult[]; untouched: boolean }> {
  assertScope(actor, "values:submit");
  if (!Array.isArray(items) || !items.length || items.length > VALUES_PER_CALL) throw new Refused(`Send 1 to ${VALUES_PER_CALL} values in one call.`);
  // Items an earlier call of the same Idempotency-Key took keep their stored results and are not run again.
  const results: ApiItemResult[] = resumedResults(progress, items.length);
  let untouched = results.every((r) => r.status === "which_period" || (r.status === "refused" && r.code === "raw_allowance"));
  const already = results.length;
  // One after the other: two values for the same period meet the In-period Aggregation in the order sent.
  for (const [at, { metric: named, ...input }] of items.entries()) {
    if (at < already) continue;
    await progress?.alive?.();
    const metric = String(named);
    try {
      const r = await submitObservation(actor, metric, input, effects, via);
      if (r.ok) results.push({ metric, status: r.status, period: r.period, value: r.value, detail: r.detail, ...(r.unusual ? { unusual: r.unusual } : {}), ...(r.missing_period ? { missing_period: r.missing_period } : {}), ...(r.note ? { note: r.note } : {}), ...(r.value_note_wanted ? { value_note_wanted: true as const } : {}) });
      else if (r.reason === "which_period") results.push({ metric, status: "which_period", detail: r.detail });
      else results.push({ metric, status: "refused", code: CODE[r.reason], detail: r.detail, ...(r.note ? { note: r.note } : {}) });
      // A refusal by the allowance wrote nothing and ends when it is raised, so a call with only such answers is not kept under its key.
      if (r.ok || (r.reason !== "which_period" && r.reason !== "wrong_unit" && r.reason !== "raw_allowance")) untouched = false;
    } catch (e) {
      // Answered in its place and never thrown: a call that failed part way would be sent again whole, and the values
      // already written would be written twice.
      untouched = false;
      if (e instanceof Forbidden) results.push({ metric, status: "refused", code: "not_found", detail: "Not found." });
      // Nothing of it was recorded; the call asked for room first, so this is a value that crossed the limit in a race.
      else if (e instanceof Refused && e.message === KIT_LOCKED) results.push({ metric, status: "refused", code: "unprocessable", detail: e.message });
      else if (e instanceof ValuesLimited) results.push({ metric, status: "refused", code: "unprocessable", detail: e.message });
      else {
        console.error("A value of a call with several could not be handled.", e);
        results.push({ metric, status: "refused", code: "failed", detail: "Something went wrong with this value, and it may or may not have been recorded. Look at the Metric before sending it again." });
      }
    }
    // After each item, so a call that dies here leaves every item it took on record (LostBatch if another call took over).
    await progress?.record(results[results.length - 1]!);
  }
  return { results, untouched };
}

/** Undoes the latest value of the Metric with this slug for one period, given as its first day or a period word (scope
 * values:submit; GLOSSARY: Undo), for a key only one that key sent itself. The Metric is found as for submitting; what may be undone is `undoValue`'s to say, and
 * it answers a key that may not read values without a word of what others did. */
export async function undoObservation(actor: Actor | KeyActor, slug: string, input: { period: string; recording?: number }, source: ChangeSource): Promise<Undone> {
  assertScope(actor, "values:submit");
  const { metric, reads } = await sendingTo(actor, slug);
  let period = input.period;
  if (isPeriodWord(period)) {
    const worded = await wordedPeriod(actor.workspaceId, metric, period, reads);
    if (!worded.ok) throw new Refused(`Nothing was undone. ${worded.detail}`);
    period = worded.period;
  }
  // `recording`: the value the person was shown (chat), so that a newer value is never undone in its place.
  return undoValue(actor, { metric: String(slug), period, ...(input.recording !== undefined ? { recording: input.recording } : {}) }, source);
}

/** Whether the key may submit another value now; if not, the seconds until it may (scope values:submit). Counted over
 * the last 24 hours: the Access Log's submitted values and the claims of calls with several (`claimValues`). */
export async function admitValues(actor: KeyActor, count = 1): Promise<{ ok: true } | { ok: false; retryAfter: number; limit: number }> {
  const perDay = await sendingLimit("valuesPerKey");
  const key = Number(actor.key.id);
  const since = new Date(Date.now() - 86_400_000).toISOString();
  // Counted in the database: with the limit raised on the Installation Settings page the log holds too many rows to read
  // here. A count that cannot be made refuses the call, never lets it through.
  const { data: total, error } = await db().rpc("key_values_total", { p_key: key, p_since: since });
  if (error || total === null || total === undefined) throw new Error("The day's values could not be counted. Try again in a moment.");
  if (Number(total) + count <= perDay) return { ok: true };
  // The limit frees up as the oldest submissions pass 24 hours.
  const { data: freeAt } = await db().rpc("key_values_free_at", { p_key: key, p_since: since, p_need: Number(total) + count - perDay });
  const at = freeAt ? new Date(String(freeAt)).getTime() : Date.now();
  return { ok: false, retryAfter: Math.max(1, Math.ceil((at + 86_400_000 - Date.now()) / 1000)), limit: perDay };
}

/** Whether the daily limits on values (per person and per Workspace, value-admission.ts) have room for `count` more, asked
 * before a call with several takes any, so a call that finds no room is refused whole (ValuesLimited, 429). The room is
 * only checked here: each value is admitted again as it is taken, so a request arriving in between can still refuse later
 * items, and each answer names which. */
export async function assertRoomForValues(actor: Actor | KeyActor, count: number): Promise<void> {
  assertScope(actor, "values:submit");
  const room = await admitSubmitted({ workspaceId: actor.workspaceId, personId: actor.personId, link: null }, count, true);
  if (!room.ok) throw new ValuesLimited(room.detail, room.retryAfter);
}

/** Claims `count` values of the key's day for a call with several, before it takes any, in one locked database step
 * (claim_key_values; scope values:submit), so calls that run at the same time share one count. The claim counts whole
 * until `settleValues` says what became of it. When the limit would be crossed nothing is claimed, and the answer is
 * `admitValues`'. */
export async function claimValues(actor: KeyActor, count: number): Promise<ClaimResult> {
  assertScope(actor, "values:submit");
  const perDay = await sendingLimit("valuesPerKey");
  const { data, error } = await db().rpc("claim_key_values", { p_key: Number(actor.key.id), p_items: Math.trunc(count), p_limit: perDay });
  return claimOutcome(actor, count, perDay, error, data);
}

/** The result of a claim: its id, or the refusal with the seconds until there is room. */
export type ClaimResult = { ok: true; claim: number } | { ok: false; retryAfter: number; limit: number };

/** Turns what the claim function answered into a ClaimResult. */
async function claimOutcome(actor: KeyActor, count: number, perDay: number, error: unknown, data: unknown): Promise<ClaimResult> {
  // A claim that cannot be made refuses the call, never lets it through.
  if (error) throw new Error("The day's values could not be counted. Try again in a moment.");
  const claim = Number(data);
  if (claim > 0) return { ok: true, claim };
  const now = await admitValues(actor, count);
  // Room that freed up since the claim was refused: the next try gets it.
  return now.ok ? { ok: false, retryAfter: 1, limit: perDay } : now;
}

/** The claim of a batch call: claim_batch_values claims and sets the key row's `claimed` in one transaction, only for the
 * row's owner and only once. A call that lost its row claims nothing (LostBatch). */
async function claimForBatch(actor: KeyActor, idem: string, owner: string, count: number): Promise<ClaimResult> {
  assertScope(actor, "values:submit");
  const perDay = await sendingLimit("valuesPerKey");
  const { data, error } = await db().rpc("claim_batch_values", { p_key: Number(actor.key.id), p_idem: idem, p_owner: owner, p_items: Math.trunc(count), p_limit: perDay });
  if (!error && Number(data) === -2) throw new LostBatch();
  return claimOutcome(actor, count, perDay, error, data);
}

/** Sets this key's claim to the number of its values that count towards the day. It never throws, as the values are
 * written by now: a claim that cannot be set stays counted whole. */
export async function settleValues(actor: KeyActor, claim: number, counted: number): Promise<void> {
  const { error } = await db().from("api_value_claims").update({ submitted: Math.max(0, Math.trunc(counted)) }).eq("id", claim).eq("key_id", Number(actor.key.id));
  if (error) console.error("The claim of a call with several values could not be settled; it counts whole.", error);
}

/** A stored answer: its HTTP status and body. `keep: false` answers once without storing (a refusal for the limit,
 * which a retry should get past). `pause`, with it, keeps the progress of a call that carried on, so a retry carries on
 * again instead of starting over. */
export type StoredAnswer = { status: number; body: unknown; keep?: boolean; pause?: boolean };

/** How long a batch may make no progress before a retry with the same Idempotency-Key and body takes it over. */
export const BATCH_STALE_SECONDS = 60;

/** Progress of a batch: the results of the items an earlier call of the same Idempotency-Key took, in order, and the
 * way to add each next one. The stored results are only ever written by the server. */
export type BatchProgress<R> = { done: R[]; record: (result: R) => Promise<void>; /** The same for several items in order, in one write. */ recordMany?: (results: R[]) => Promise<void>; alive?: () => Promise<void> };

/** What `once` hands to a call: the earlier call's `done` results (empty for a first call), whether this call took over,
 * and the ways to record an item or the Feed batch it claimed. */
export type BatchRun = { done: unknown[]; resumed: boolean; /** Whether the key's day already holds a claim for this batch, made by the call this one took over (read under the takeover lock). */ claimed: boolean; /** Claims `count` values of the key's day and marks the key row claimed in one step; throws LostBatch when the row is no longer this call's or is claimed already. */ claimValues: (count: number) => Promise<ClaimResult>; record: (result: unknown) => Promise<void>; recordMany: (results: unknown[]) => Promise<void>; alive: () => Promise<void>; attachBatch: (batchId: number) => Promise<void> };

/** Thrown by `record` when another call took the key over: this one must stop and write nothing more. */
export class LostBatch extends Error {}

/** The first `max` stored results of an earlier call (a stored list longer than the batch is cut). Used by the batch
 * operations that resume: submitObservations, submitValueTable and submitFeedObservations. */
export function resumedResults<R>(progress: BatchProgress<R> | undefined, max: number): R[] {
  return Array.isArray(progress?.done) ? progress.done.slice(0, max) : [];
}

/** Runs `answer` once per idempotency key of this key: a repeat with the same body within 24 hours gets the first
 * answer back (`replayed`), a repeat with another body, or while the first is still running, is a conflict. For a call
 * with several items (`resumable`), a repeat with the same body when the first has made no progress for
 * BATCH_STALE_SECONDS takes it over (take_over_idempotency decides, locked, so two takers cannot both) and `answer`
 * gets the results already taken in `run.done`. */
export async function once(actor: KeyActor | FeedActor, idempotencyKey: string, body: unknown, answer: (run: BatchRun) => Promise<StoredAnswer>, options: { resumable?: boolean; /** How many items the call holds, kept so the key's status can say how far it got. */ items?: number } = {}): Promise<StoredAnswer & { replayed?: boolean } | { conflict: "different_body" } | { conflict: "in_progress"; /** Items the call has taken so far. */ items_done: number }> {
  const keyId = Number(actor.key.id);
  const idem = String(idempotencyKey).slice(0, 200);
  const hash = createHash("sha256").update(canonical(body)).digest("hex");
  const owner = randomUUID();
  await db().from("api_idempotency").delete().lt("created_at", new Date(Date.now() - IDEMPOTENCY_HOURS * 3_600_000).toISOString());
  const { error } = await db().from("api_idempotency").insert({ key_id: keyId, idempotency_key: idem, body_hash: hash, owner, items_total: options.items ?? null });
  let done: unknown[] = [];
  let resumed = false;
  let claimed = false;
  if (error) {
    if (error.code !== "23505") throw new Error("The idempotency key could not be stored.");
    const { data: first } = await db().from("api_idempotency").select("body_hash, status, response, progress").eq("key_id", keyId).eq("idempotency_key", idem).maybeSingle();
    if (!first || first.body_hash !== hash) return { conflict: "different_body" };
    if (first.status !== null) return { status: first.status, body: first.response, replayed: true };
    const itemsDone = Array.isArray(first.progress) ? first.progress.length : 0;
    if (!options.resumable) return { conflict: "in_progress", items_done: itemsDone };
    const { data: taken, error: takeError } = await db().rpc("take_over_idempotency", { p_key: keyId, p_idem: idem, p_hash: hash, p_owner: owner, p_stale: BATCH_STALE_SECONDS });
    if (takeError) throw new Error("The idempotency key could not be taken over.");
    // The takeover answers under its lock with the progress and whether the dead call claimed.
    const answered = taken as unknown;
    if (!answered || typeof answered !== "object" || !Array.isArray((answered as { progress?: unknown }).progress)) return { conflict: "in_progress", items_done: itemsDone };
    done = (answered as { progress: unknown[] }).progress;
    claimed = (answered as { claimed?: unknown }).claimed === true;
    resumed = true;
  }
  let recorded = done.length;
  // When this call last proved it still holds the key: when it sent a progress write that was accepted (no later than the database's own time).
  let heardAt = 0;
  const run: BatchRun = {
    done, resumed, claimed,
    claimValues: (count) => claimForBatch(actor as KeyActor, idem, owner, count),
    record: async (result) => {
      const sent = Date.now();
      const { data: ok, error: e } = await db().rpc("append_idempotency_progress", { p_key: keyId, p_idem: idem, p_owner: owner, p_index: recorded, p_result: result });
      if (e) throw new Error("The progress of the batch could not be stored.");
      // Not ours any more (taken over, or out of order): stop before taking another item.
      if (!ok) throw new LostBatch();
      recorded += 1;
      heardAt = sent;
    },
    recordMany: async (results) => {
      const sent = Date.now();
      const { data: ok, error: e } = await db().rpc("append_idempotency_progress_many", { p_key: keyId, p_idem: idem, p_owner: owner, p_index: recorded, p_results: results });
      if (e) throw new Error("The progress of the batch could not be stored.");
      if (!ok) throw new LostBatch();
      recorded += results.length;
      heardAt = sent;
    },
    // Asked before each item: a call another has taken over stops here, so at most the item in hand can be written twice.
    // Right after an accepted progress write there is nothing to ask: nobody takes a key over before BATCH_STALE_SECONDS.
    alive: async () => {
      if (Date.now() - heardAt < (BATCH_STALE_SECONDS * 1000) / 4) return;
      const { data: row } = await db().from("api_idempotency").select("owner").eq("key_id", keyId).eq("idempotency_key", idem).is("status", null).maybeSingle();
      if (!row || row.owner !== owner) throw new LostBatch();
    },
    attachBatch: async (batchId) => { await db().from("api_idempotency").update({ feed_batch_id: batchId }).eq("key_id", keyId).eq("idempotency_key", idem).eq("owner", owner); },
  };
  // Lets a retry carry on at once: no delete (the progress is the record of what was taken), only an old heartbeat.
  const handOver = async () => { await db().from("api_idempotency").update({ progress_at: new Date(0).toISOString() }).eq("key_id", keyId).eq("idempotency_key", idem).eq("owner", owner).is("status", null); };
  try {
    const result = await answer(run);
    if (result.keep === false) {
      if (result.pause && recorded > 0) await handOver();
      else await db().from("api_idempotency").delete().eq("key_id", keyId).eq("idempotency_key", idem).eq("owner", owner);
    } else await db().from("api_idempotency").update({ status: result.status, response: result.body, answered_at: new Date().toISOString() }).eq("key_id", keyId).eq("idempotency_key", idem).eq("owner", owner);
    return result;
  } catch (e) {
    if (e instanceof LostBatch) return { conflict: "in_progress", items_done: recorded };
    // Items already taken stay on record for a retry to carry on from; with none taken, nothing was answered and a retry may try again.
    if (recorded > 0) await handOver();
    else await db().from("api_idempotency").delete().eq("key_id", keyId).eq("idempotency_key", idem).eq("owner", owner);
    throw e;
  }
}

/** What an Idempotency-Key recorded, for the key that sent it: `running` (the call has not answered; `results` are the
 * items taken so far) or `done` (`results` are the stored answer's items; a single value's answer is its one item). */
export type IdempotencyStatus = { state: "running" | "done"; items_total: number; items_done: number; results: unknown[]; updated_at: string };

/** Asks what the Idempotency-Key `key` recorded (any Access Key or Feed Key may ask; no scope: a key that never sent
 * anything finds nothing). Visibility: only this key's own rows are read (`key_id`), and what is returned is what the key
 * was or will be answered for that call; an unknown key, an expired one (24 hours) and another key's answer the same,
 * null. */
export async function idempotencyStatus(actor: KeyActor | FeedActor, key: string): Promise<IdempotencyStatus | null> {
  const since = new Date(Date.now() - IDEMPOTENCY_HOURS * 3_600_000).toISOString();
  const { data: row } = await db().from("api_idempotency").select("status, response, progress, progress_at, created_at, answered_at, items_total")
    .eq("key_id", Number(actor.key.id)).eq("idempotency_key", String(key).slice(0, 200)).gte("created_at", since).maybeSingle();
  if (!row) return null;
  if (row.status === null) {
    const results = Array.isArray(row.progress) ? row.progress : [];
    return { state: "running", items_total: Math.max(row.items_total ?? 0, results.length), items_done: results.length, results, updated_at: String(row.progress_at ?? row.created_at) };
  }
  const body = row.response as { results?: unknown } | null;
  const results = Array.isArray(body?.results) ? body.results : row.status < 300 && body && typeof body === "object" ? [body] : [];
  return { state: "done", items_total: Math.max(row.items_total ?? 0, results.length), items_done: results.length, results, updated_at: String(row.answered_at ?? row.created_at) };
}

/** JSON with sorted keys, so the same body hashes the same whatever order its fields came in. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(v ?? null);
}
