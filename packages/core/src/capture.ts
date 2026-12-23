// The capture operation (spec 0077, "Capture"; GLOSSARY: Quick add, Metric, Other Name, Submitter, Token,
// In-period Aggregation): the one way in the core for values their sender sends without being asked. A way in (a Connector or
// the home page) only says who wrote, proven as it proves a reply, passes the words on and words the outcomes. A message
// may hold several values; each is a part with an outcome of its own. For each, the operation finds the Metric among
// those the sender submits to, settles the period, reads the value, records it through the intake (submissions.ts), so
// that every rule of any other value applies, and answers with a typed outcome. Where it is unsure it asks and records
// nothing of that part, which holds up no other; a message where one piece may correct another is not cut at all
// (capture-reading.ts). The sender's choice comes back as a second call with the same message and a pick for that one
// part, which is checked from the start like the first. A choice between several Metrics is
// remembered for those words, for that person (remembered-choices.ts), and counts the next time while the message still
// fits that Metric among those they send to. A message that records nothing for lack of a match, or that waits for a
// choice, is kept for its sender (kept-messages.ts).
// Visibility: an outcome names only Metrics the sender submits to. A replaced value, a total, what became of an earlier
// value and the intake's own words go only to a sender who holds a Token of their own and sees the Metric. Anyone else
// is asked which period only about one they were asked for themselves.
// Security: the message and the pick are untrusted. The message's length is bounded before anything reads it, the
// values in it are counted before any is recorded, and neither is ever part of a query.
import { latestPeriodTaken } from "./forecasts";
import { cellValueHidden } from "./cell-sight";
import { parseISO } from "date-fns";
import { visibleMetricIds } from "./access";
import { Forbidden, type Actor } from "./actor";
import { REFUSED } from "./api-submissions";
import { missingAskedPeriod, oldestAsked } from "./asked-periods";
import { CAPTURE_CHARS, chosenWords, periodsNamed, readCapture, splitCapture, type CaptureContext, type CaptureFit, type CaptureFigure, type CapturePart, type CapturePeriodProblem, type CaptureReading, type CaptureValueProblem } from "./capture-reading";
import { db } from "./db";
import { yearStartOf } from "./fiscal-year";
import { holdingKeptMessage, keptIdOf, settleKeptMessage } from "./kept-messages";
import { periodLabel, periodStart, shiftPeriod, JANUARY, type YearStart } from "./periods";
import { recordingToken, RECORDABLE_PERIODS } from "./record-own-value";
import { submitCaptured, peopleIn, submissionEffects, type SubmissionEffects } from "./submissions";
import { REMEMBERED_WORDS_CHARS, rememberChoice, rememberedMetric } from "./remembered-choices";
import { namesOfSubmittedMetrics } from "./submitted-names";
import { DEMO_WORKSPACE_ID } from "./team";
import type { TokenRow } from "./tokens";
import type { Metric, Period } from "./types";
import { undoOffers, type UndoOffer } from "./undo-offer";
import { workspaceToday } from "./workspace-clock";
import { getMetrics } from "./workspace-data";
import { answerReadingOf, numberStyleOf, quickAddOf } from "./workspace-settings";

/** The ways a value may be sent without being asked. What programs and assistants send by the API is not captured. */
export const CAPTURE_WAYS = ["slack", "telegram", "teams", "mail", "web_form"] as const;
/** One of them: a chat, email, or the home page (`web_form`). */
export type CaptureWay = (typeof CAPTURE_WAYS)[number];

/** What a way in passes on. */
export type CaptureInput = {
  /** The sender's own words, for one value or several. */
  message: string;
  source: CaptureWay;
  /** The sender's identity on this way as the Connector knows it, kept in the intake log. It decides nothing, and the
   * home page leaves it out. */
  sender?: string;
  /** What the sender chose after being asked, sent with the same message: the part it is for (needed when the message
   * has several), a Metric's slug, and the first day of a period. All are checked again; a choice the message does not
   * allow is asked about again. With a pick only that part is looked at, so no other value is recorded again. A way in
   * passes the Metric along with a period wherever the sender has chosen one before. `words` are that part's words as
   * the answer gave them, needed too when the message has several: where the message is cut differently by now (a Metric
   * was renamed in between), the pick is refused rather than put on another value. */
  pick?: { part?: number; words?: string; metric?: string; period?: string };
};

/** A Metric as an outcome names it. */
export type CaptureMetric = { slug: string; name: string };
/** A period as an outcome names it: its first day and its words. */
export type CapturePeriod = { period: string; label: string };

/** What came of one value in a message. Only `recorded` and `proposed` changed anything. */
export type CaptureOutcome =
  /** The value is in, under the Metric's In-period Aggregation. `total` (what the period held before and holds now), `undo`
   * and the intake's words in `detail` are there only for a sender who may read the Metric; for anyone else `status`
   * is always `recorded`, which says nothing about an earlier value. */
  | { kind: "recorded"; metric: CaptureMetric; period: CapturePeriod; value: number; status: "recorded" | "added" | "overwritten" | "kept_both"; total: { before: number | null; after: number } | null; undo: UndoOffer | null; detail: string }
  /** The period is locked: the value went to the Metric Owner as a proposed Correction. */
  | { kind: "proposed"; metric: CaptureMetric; period: CapturePeriod; value: number; detail: string }
  /** Several Metrics fit, or none is named: pick one. */
  | { kind: "which_metric"; choices: (CaptureMetric & { value: number; period: CapturePeriod | null })[] }
  /** The period is not settled. With `choices`, pick one; without, the sender writes the message again.
   * `period_elsewhere`: the message names a period beside another of its values, and this one may or may not be for it.
   * `last_missing`: an ended period still waits. For a sender who may not read the Metric it is one they were asked
   * for, whatever it holds, so words for it must not say that it has no value. */
  | { kind: "which_period"; metrics: CaptureMetric[]; why: CapturePeriodProblem | "last_missing" | "period_elsewhere"; choices: CapturePeriod[] }
  /** The words beside the name give no single value: the sender writes the message again. */
  | { kind: "which_value"; metrics: CaptureMetric[]; why: CaptureValueProblem }
  /** Something cannot be placed (`unread`, the sender's own words), or the message is too long or holds more than ten
   * values, and then nothing of it was recorded. */
  | { kind: "unclear"; metrics: CaptureMetric[]; why: "unread_words" | "too_long" | "too_many"; unread: string[] }
  /** No Metric the sender submits to fits. */
  | { kind: "no_match" }
  /** Sending a value without being asked is switched off in this Workspace (or this is the demo). */
  | { kind: "off" }
  /** The intake refused the value; `reason` is its outcome in the intake log. */
  | { kind: "refused"; reason: string; metric: CaptureMetric; detail: string }
  /** Something went wrong with this one of several values; the others stand. It may or may not be in. */
  | { kind: "failed"; detail: string };

/** One part of a message and what came of it. `part` is its place in the message, from 0, for a pick; `words` are the
 * sender's own words for it, empty where the message as a whole was not read. */
export type CapturedPart = CaptureOutcome & { part: number; words: string };
/** What came of a message: one entry per value, in the message's order. After a pick, only the picked part. */
export type Captured = { parts: CapturedPart[] };

/** A Metric the sender submits to, with the names a message may use for it. */
type Candidate = { metric: Metric; otherNames: string[] };

const named = ({ slug, name }: Metric): CaptureMetric => ({ slug, name });

/** The oldest ended period the sender was asked for by their own open Prompts, under this Token, and that the Schedule
 * still reaches. Visibility: no value is looked at, so it tells them nothing a Prompt of theirs did not. */
async function askedEnded(ws: string, person: string, metric: Metric, token: TokenRow, current: string): Promise<string | null> {
  const starts = Array.from({ length: RECORDABLE_PERIODS }, (_, i) => shiftPeriod(current, metric.period, -(i + 1)));
  return (await oldestAsked(ws, person, [{ metric, token, starts, has: new Set<string>() }])).get(metric.id) ?? null;
}

/** A part that is read: either what came of it already, or the one Metric and value to record. `choice` holds the words
 * whose choice between several Metrics is to be remembered once the value is in. */
type Read = { part: number; words: string; periodsElsewhere: string[] } & ({ outcome: CaptureOutcome } | { fit: CaptureFit; metric: Metric; choice?: string });

/** What a message may be read against: the Metrics this person submits to, among all of the Workspace's. */
export async function candidatesOf(actor: Actor): Promise<{ metrics: Metric[]; mine: Candidate[] }> {
  const [submitted, metrics] = await Promise.all([namesOfSubmittedMetrics(actor), getMetrics(actor.workspaceId)]);
  const mine = submitted.flatMap((s) => {
    const metric = metrics.find((m) => m.id === s.metricId);
    return metric ? [{ metric, otherNames: s.otherNames }] : [];
  });
  return { metrics, mine };
}

/** How the Workspace reads a message today. */
export async function contextOf(ws: string): Promise<CaptureContext> {
  const [style, workspaceYearStart, answers, today] = await Promise.all([numberStyleOf(ws), yearStartOf(ws), answerReadingOf(ws), workspaceToday(ws)]);
  const yearStartOfSpan = (span: Period): YearStart => (span === "quarter" || span === "year" ? workspaceYearStart : JANUARY);
  return { style, today, yearStartOf: yearStartOfSpan, ...answers };
}

/** Those Metrics as a message is read against them. */
export const figuresOf = (among: Candidate[]): CaptureFigure[] =>
  among.map(({ metric: m, otherNames }) => ({ id: m.id, name: m.name, otherNames, unit: m.unit, format: m.format, period: m.period, rule: m.submission_rule }));

/** The words of each value in a message, as capture cuts it for this sender now, in the order of its parts: for a way
 * in that kept no more than a part's place and must give the words back with a pick. Empty where the message is not
 * read at all. Visibility: the words are the sender's own, and nothing about any Metric is returned. */
export async function capturedWords(actor: Actor, message: string): Promise<string[]> {
  if (actor.key || !actor.personId) throw new Forbidden();
  if (message.length > CAPTURE_CHARS) return [];
  const [{ mine }, context] = await Promise.all([candidatesOf(actor), contextOf(actor.workspaceId)]);
  const split = splitCapture(message, figuresOf(mine), context);
  return split.ok ? split.parts.map((p) => p.words) : [];
}

/** Records the values a person sent without being asked, or says for each what must be settled first. `actor` is the
 * proven sender; their Workspace Role is not looked at, since only their own Tokens give a right to record. A pick for
 * words that are a Kept Message of theirs holds that message as finishing it does, so that a value of it is never
 * recorded twice; it throws as finishKeptMessage does. */
export async function captureValue(actor: Actor, input: CaptureInput, effects: SubmissionEffects = submissionEffects): Promise<Captured> {
  const { message, pick } = input;
  if (!actor.key && actor.personId && typeof pick === "object" && pick !== null && typeof message === "string" && message.length <= CAPTURE_CHARS) {
    const kept = await keptIdOf(actor, message);
    if (kept !== null) return holdingKeptMessage(actor, kept, pick, () => captureHeld(actor, input, effects));
  }
  return captureHeld(actor, input, effects);
}

/** The capture itself, for a caller that holds the Kept Message with these words, if there is one: captureValue and
 * finishKeptMessage only. */
export async function captureHeld(actor: Actor, input: CaptureInput, effects: SubmissionEffects): Promise<Captured> {
  if (actor.key || !actor.personId) throw new Forbidden();
  const { source, message, pick } = input;
  if (!CAPTURE_WAYS.includes(source) || typeof message !== "string" || (pick !== undefined && (typeof pick !== "object" || pick === null)))
    throw new Error("Send a message by chat, email or the home page.");
  /** An outcome for the message as a whole. */
  const all = (outcome: CaptureOutcome): Captured => ({ parts: [{ part: 0, words: "", ...outcome }] });
  const ws = actor.workspaceId;
  if (ws === DEMO_WORKSPACE_ID || !(await quickAddOf(ws))) return all({ kind: "off" });
  if (message.length > CAPTURE_CHARS) return all({ kind: "unclear", metrics: [], why: "too_long", unread: [] });
  // Whoever has left the Workspace is told no names, whatever Tokens are still on file.
  if (!(await peopleIn(ws)).some((p) => p.id === actor.personId)) return all({ kind: "no_match" });

  const { metrics, mine } = await candidatesOf(actor);
  /** Keeps the message where it still waits for its sender, or notes what of a kept one went in. Never turns the
   * answer into a failure. Only reached for a sender who is in a Workspace where Quick add is on. */
  const settled = async (answer: Captured, values: number): Promise<Captured> => {
    await settleKeptMessage(actor, { message, way: source, picked: pick !== undefined, values }, answer.parts).catch(() => {});
    return answer;
  };
  if (!mine.length) return settled(all({ kind: "no_match" }), 1);

  const context = await contextOf(ws);
  const { today, yearStartOf: yearStartFor } = context;
  const split = splitCapture(message, figuresOf(mine), context);
  if (!split.ok) return all({ kind: "unclear", metrics: [], why: split.why, unread: [] });
  // A pick is for one part, and only that one is looked at.
  const picking = pick === undefined ? undefined : pick.part ?? (split.parts.length === 1 ? 0 : -1);
  // Of several parts, the place alone does not say which value was meant: the cut may differ from the one answered.
  const sameWords = (i: number) => (pick?.words === undefined ? split.parts.length === 1 : split.parts[i].words === pick.words);
  const meant = (i: number) => Number.isInteger(i) && i >= 0 && i < split.parts.length && sameWords(i);
  if (picking !== undefined && !meant(picking))
    throw new Error("Say which part of the message the choice is for.");

  // A Metric counts only where it takes values this way.
  const open = figuresOf(mine.filter((c) => c.metric.sources.includes(source)));
  const closed = figuresOf(mine.filter((c) => !c.metric.sources.includes(source)));
  const byId = (id: number) => mine.find((c) => c.metric.id === id)!.metric;
  const labelled = (m: Metric, period: string): CapturePeriod => ({ period, label: periodLabel(period, m.period, yearStartFor(m.period)) });
  const choices = (fits: CaptureFit[]): CaptureOutcome => ({
    kind: "which_metric",
    choices: fits.map((f) => {
      const m = byId(f.figure);
      return { ...named(m), value: f.value, period: f.period ? labelled(m, f.period) : null };
    }),
  });
  const metricsOf = (ids: number[]) => ids.map((id) => named(byId(id)));

  /** Which Metric and value one part gives. */
  const readPart = async ({ words, periodsElsewhere }: CapturePart, part: number): Promise<Read> => {
    const at = { part, words, periodsElsewhere };
    const reading: CaptureReading = readCapture(words, open, context);
    switch (reading.kind) {
      case "no_match": {
        // Named, but not open to this way: said in words, and only about a Metric of the sender's own.
        const elsewhere = readCapture(words, closed, context);
        if (elsewhere.kind !== "value") return { ...at, outcome: { kind: "no_match" } };
        const metric = byId(elsewhere.figure);
        return { ...at, outcome: { kind: "refused", reason: "rejected_source", metric: named(metric), detail: `${metric.name} doesn’t accept values sent this way.` } };
      }
      case "unclear": return { ...at, outcome: { kind: "unclear", metrics: metricsOf(reading.figures), why: reading.why, unread: reading.words } };
      case "which_value": return { ...at, outcome: { kind: "which_value", metrics: metricsOf(reading.figures), why: reading.why } };
      case "which_period": return { ...at, outcome: { kind: "which_period", metrics: metricsOf(reading.figures), why: reading.why, choices: [] } };
    }
    const fits = reading.kind === "value" ? [reading] : reading.fits;
    // What the sender calls these Metrics, where there is a choice between several to remember or to look up.
    const called = () => chosenWords(words, open.filter((f) => fits.some((o) => o.figure === f.id)), REMEMBERED_WORDS_CHARS);
    // A pick settles which of the readings is meant; it never adds one the message does not give.
    if (pick?.metric !== undefined) {
      const picked = fits.find((f) => byId(f.figure).slug === pick.metric);
      return picked ? { ...at, fit: picked, metric: byId(picked.figure), choice: fits.length > 1 ? called() : undefined } : { ...at, outcome: choices(fits) };
    }
    if (reading.kind === "value") return { ...at, fit: reading, metric: byId(reading.figure) };
    // A choice made before counts only for a reading the message gives now, so only for a Metric the sender still
    // sends to this way. Where it cannot be looked up, the sender is asked.
    const before = await rememberedMetric(actor, called()).catch(() => null);
    const fit = fits.find((f) => f.figure === before);
    return fit ? { ...at, fit, metric: byId(fit.figure) } : { ...at, outcome: choices(fits) };
  };

  /** Settles the period of one value and records it. */
  const record = async ({ words, periodsElsewhere }: CapturePart, fit: CaptureFit, metric: Metric): Promise<CaptureOutcome> => {
    const yearStart = yearStartFor(metric.period);
    const current = periodStart(today, metric.period, yearStart);
    const ask = (why: Extract<CaptureOutcome, { kind: "which_period" }>["why"], periods: string[]): CaptureOutcome =>
      ({ kind: "which_period", metrics: [named(metric)], why, choices: periods.map((p) => labelled(metric, p)) });

    const { data: held, error } = await db().from("tokens").select("code, metric_id, submitter_id, stand_in_id, stands_in_for, expires_at").eq("workspace_id", ws).eq("metric_id", metric.id);
    if (error) throw new Error("The value could not be recorded. Try again in a moment.");
    const token = recordingToken((held ?? []) as (TokenRow & { code: string })[], actor.personId);
    if (!token) return { kind: "no_match" };
    // Visibility: who may read the values. A Token that stands in for someone gives a right to send, not to read.
    const reads = !token.stands_in_for && (await visibleMetricIds(ws, actor.personId, metrics)).has(metric.id);

    const chosen = pick?.period;
    if (chosen !== undefined) {
      const first = typeof chosen === "string" && /^\d{4}-\d{2}-\d{2}$/.test(chosen) && !Number.isNaN(parseISO(chosen).getTime()) && periodStart(chosen, metric.period, yearStart) === chosen;
      if (!first) return ask("no_such_period", fit.period ? [fit.period] : []);
      if (chosen > latestPeriodTaken(metric, current)) return ask("future_period", fit.period ? [fit.period] : []);
      // The message's own period stands: a pick that differs is two periods.
      if (fit.period && fit.period !== chosen) return ask("several_periods", [fit.period]);
    } else if (!fit.period) {
      // A period named beside another value may be meant for this one too: asked, unless it is the running one anyway.
      // Visibility: these periods come from the message alone.
      if (periodsElsewhere.some((w) => periodsNamed([w], metric.period, context).join() !== current))
        return ask("period_elsewhere", [...periodsNamed(periodsElsewhere, metric.period, context).filter((p) => p < current), current]);
      // Which period (ticket #1519). Visibility: that a period has no value says something about the Metric's values,
      // so a sender who may not read them is asked only about a period they were asked for themselves.
      const waiting = reads ? await missingAskedPeriod(ws, metric, today, yearStart, source) : await askedEnded(ws, actor.personId, metric, token, current);
      if (waiting) return ask("last_missing", [waiting, current]);
    }
    const period = fit.period ?? chosen ?? current;
    // A cell's number is not said to whoever only may send it.
    const unseen = await cellValueHidden(ws, metric, actor.personId);

    const { result, standIn, recorded } = await submitCaptured({
      source,
      // The home page records under the sender's own Token; elsewhere the person is proven by the way in.
      sender: source === "web_form" ? token.code : String(input.sender ?? "").slice(0, 320),
      // Only this value's own words go with it.
      text: words,
      value: { value: fit.value },
      period,
      workspaceId: ws,
    }, metric.id, effects, actor.personId);
    const mayRead = reads && !standIn && !unseen;
    const about = { metric: named(metric), period: labelled(metric, period), value: fit.value };
    if (result.outcome === "proposed_locked")
      return { kind: "proposed", ...about, detail: mayRead ? result.detail : "The period is locked; the value went to the Metric’s owner as a proposed correction." };
    if (!result.ok || !recorded)
      return { kind: "refused", reason: result.outcome, metric: named(metric), detail: mayRead ? result.detail : REFUSED[result.outcome] ?? "Nothing was recorded." };
    // The value is in, so nothing from here on may turn the answer into a failure.
    const undo = mayRead ? (await undoOffers(actor, metric.id, period).catch(() => []))[0] ?? null : null;
    return {
      kind: "recorded", ...about,
      // "added", "overwritten" and "kept_both" each say that the period held a value.
      status: mayRead ? (result.outcome as "recorded" | "added" | "overwritten" | "kept_both") : "recorded",
      total: mayRead ? { before: recorded.before === null ? null : Number(recorded.before), after: Number(recorded.after) } : null,
      undo,
      detail: mayRead ? result.detail : "Recorded.",
    };
  };

  const read = await Promise.all(split.parts.flatMap((p, i) => (picking === undefined || picking === i ? [readPart(p, i)] : [])));
  // Two values of one message for the same Metric and period, where the later would not add to the earlier: which is
  // meant is not clear, so neither is recorded.
  const slot = (r: Read) => ("fit" in r && r.metric.submission_rule !== "add" ? `${r.metric.id}:${r.fit.period ?? periodStart(today, r.metric.period, yearStartFor(r.metric.period))}` : null);
  const parts: CapturedPart[] = [];
  // One after another, in the message's order, so that each rule and limit sees the values before it.
  for (const r of read) {
    const { part, words } = r;
    let outcome: CaptureOutcome;
    if ("outcome" in r) outcome = r.outcome;
    else if (slot(r) !== null && read.filter((o) => slot(o) === slot(r)).length > 1) outcome = { kind: "which_value", metrics: [named(r.metric)], why: "several_numbers" };
    else {
      try {
        outcome = await record(r, r.fit, r.metric);
        // The choice is kept only once it led somewhere, and keeping it never turns the answer into a failure.
        if (r.choice && (outcome.kind === "recorded" || outcome.kind === "proposed")) await rememberChoice(actor, r.choice, r.metric.id).catch(() => {});
      } catch (error) {
        // A single value fails as a whole; of several, the answers about the others must still reach the sender.
        if (read.length === 1) throw error;
        outcome = { kind: "failed", detail: "This one could not be recorded. Check it before you send it again." };
      }
    }
    parts.push({ part, words, ...outcome });
  }
  return settled({ parts }, split.parts.length);
}
