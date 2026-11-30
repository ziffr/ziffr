// The capture operation (spec 0077, "Capture"; GLOSSARY: Quick add, Metric, Other Name, Submitter, Token,
// Submission Rule): the one way in the core for a value its sender sends without being asked. A way in (a Connector or
// the home page) only says who wrote, proven as it proves a reply, passes the words on and words the outcome. The
// operation finds the Metric among those the sender submits to, settles the period, reads the value, records it through
// the intake (submissions.ts), so that every rule of any other value applies, and answers with a typed outcome. Where
// it is unsure it asks and records nothing; the sender's choice comes back as a second call with a pick, which is
// checked from the start like the first.
// Visibility: an outcome names only Metrics the sender submits to. A replaced value, a total, what became of an earlier
// value and the intake's own words go only to a sender who holds a Token of their own and sees the Metric. Anyone else
// is asked which period only about one they were asked for themselves.
// Security: the message and the pick are untrusted. The message's length is bounded before anything reads it, and
// neither is ever part of a query.
import { parseISO } from "date-fns";
import { visibleMetricIds } from "./access";
import { Forbidden, type Actor } from "./actor";
import { REFUSED } from "./api-submissions";
import { missingAskedPeriod, oldestAsked } from "./asked-periods";
import { CAPTURE_CHARS, readCapture, type CaptureContext, type CaptureFit, type CapturePeriodProblem, type CaptureReading, type CaptureValueProblem } from "./capture-reading";
import { db } from "./db";
import { yearStartOf } from "./fiscal-year";
import { periodLabel, periodStart, shiftPeriod, JANUARY, type YearStart } from "./periods";
import { recordingToken, RECORDABLE_PERIODS } from "./record-own-value";
import { submitCaptured, peopleIn, submissionEffects, type SubmissionEffects } from "./submissions";
import { namesOfSubmittedMetrics } from "./submitted-names";
import { DEMO_WORKSPACE_ID } from "./team";
import type { TokenRow } from "./tokens";
import type { Metric, Period } from "./types";
import { undoOffers, type UndoOffer } from "./undo-offer";
import { workspaceToday } from "./workspace-clock";
import { getMetrics } from "./workspace-data";
import { answerReadingOf, numberStyleOf, quickAddOf } from "./workspace-settings";

/** The ways a value may be sent without being asked. What programs and assistants send by the API is not captured. */
export const CAPTURE_WAYS = ["slack", "telegram", "mail", "web_form"] as const;
/** One of them: a chat, email, or the home page (`web_form`). */
export type CaptureWay = (typeof CAPTURE_WAYS)[number];

/** What a way in passes on. */
export type CaptureInput = {
  /** The sender's own words, for one value. */
  message: string;
  source: CaptureWay;
  /** The sender's identity on this way as the Connector knows it, kept in the intake log. It decides nothing, and the
   * home page leaves it out. */
  sender?: string;
  /** What the sender chose after being asked, sent with the same message: a Metric's slug, and the first day of a
   * period. Both are checked again; a choice the message does not allow is asked about again. */
  pick?: { metric?: string; period?: string };
};

/** A Metric as an outcome names it. */
export type CaptureMetric = { slug: string; name: string };
/** A period as an outcome names it: its first day and its words. */
export type CapturePeriod = { period: string; label: string };

/** What came of a message. Only `recorded` and `proposed` changed anything. */
export type CaptureOutcome =
  /** The value is in, under the Metric's Submission Rule. `total` (what the period held before and holds now), `undo`
   * and the intake's words in `detail` are there only for a sender who may read the Metric; for anyone else `status`
   * is always `recorded`, which says nothing about an earlier value. */
  | { kind: "recorded"; metric: CaptureMetric; period: CapturePeriod; value: number; status: "recorded" | "added" | "overwritten" | "kept_both"; total: { before: number | null; after: number } | null; undo: UndoOffer | null; detail: string }
  /** The period is locked: the value went to the Metric Owner as a proposed Correction. */
  | { kind: "proposed"; metric: CaptureMetric; period: CapturePeriod; value: number; detail: string }
  /** Several Metrics fit, or none is named: pick one. */
  | { kind: "which_metric"; choices: (CaptureMetric & { value: number; period: CapturePeriod | null })[] }
  /** The period is not settled. With `choices`, pick one; without, the sender writes the message again. `last_missing`:
   * an ended period still waits. For a sender who may not read the Metric it is one they were asked for, whatever it
   * holds, so words for it must not say that it has no value. */
  | { kind: "which_period"; metrics: CaptureMetric[]; why: CapturePeriodProblem | "last_missing"; choices: CapturePeriod[] }
  /** The words beside the name give no single value: the sender writes the message again. */
  | { kind: "which_value"; metrics: CaptureMetric[]; why: CaptureValueProblem }
  /** Part of the message cannot be placed (`words`, the sender's own), or it is too long. */
  | { kind: "unclear"; metrics: CaptureMetric[]; why: "unread_words" | "too_long"; words: string[] }
  /** No Metric the sender submits to fits. */
  | { kind: "no_match" }
  /** Sending a value without being asked is switched off in this Workspace (or this is the demo). */
  | { kind: "off" }
  /** The intake refused the value; `reason` is its outcome in the intake log. */
  | { kind: "refused"; reason: string; metric: CaptureMetric; detail: string };

/** A Metric the sender submits to, with the names a message may use for it. */
type Candidate = { metric: Metric; otherNames: string[] };

const named = ({ slug, name }: Metric): CaptureMetric => ({ slug, name });

/** The oldest ended period the sender was asked for by their own open Prompts, under this Token, and that the Schedule
 * still reaches. Visibility: no value is looked at, so it tells them nothing a Prompt of theirs did not. */
async function askedEnded(ws: string, person: string, metric: Metric, token: TokenRow, current: string): Promise<string | null> {
  const starts = Array.from({ length: RECORDABLE_PERIODS }, (_, i) => shiftPeriod(current, metric.period, -(i + 1)));
  return (await oldestAsked(ws, person, [{ metric, token, starts, has: new Set<string>() }])).get(metric.id) ?? null;
}

/** Records one value a person sent without being asked, or says what must be settled first. `actor` is the proven
 * sender; their Workspace Role is not looked at, since only their own Tokens give a right to record. */
export async function captureValue(actor: Actor, input: CaptureInput, effects: SubmissionEffects = submissionEffects): Promise<CaptureOutcome> {
  if (actor.key || !actor.personId) throw new Forbidden();
  const { source, message } = input;
  if (!CAPTURE_WAYS.includes(source) || typeof message !== "string") throw new Error("Send a message by chat, email or the home page.");
  const ws = actor.workspaceId;
  if (ws === DEMO_WORKSPACE_ID || !(await quickAddOf(ws))) return { kind: "off" };
  if (message.length > CAPTURE_CHARS) return { kind: "unclear", metrics: [], why: "too_long", words: [] };
  // Whoever has left the Workspace is told no names, whatever Tokens are still on file.
  if (!(await peopleIn(ws)).some((p) => p.id === actor.personId)) return { kind: "no_match" };

  const [submitted, metrics] = await Promise.all([namesOfSubmittedMetrics(actor), getMetrics(ws)]);
  const mine: Candidate[] = submitted.flatMap((s) => {
    const metric = metrics.find((m) => m.id === s.metricId);
    return metric ? [{ metric, otherNames: s.otherNames }] : [];
  });
  if (!mine.length) return { kind: "no_match" };

  const [style, workspaceYearStart, answers, today] = await Promise.all([numberStyleOf(ws), yearStartOf(ws), answerReadingOf(ws), workspaceToday(ws)]);
  const yearStartFor = (span: Period): YearStart => (span === "quarter" || span === "year" ? workspaceYearStart : JANUARY);
  const context: CaptureContext = { style, today, yearStartOf: yearStartFor, ...answers };
  const read = (among: Candidate[]): CaptureReading =>
    readCapture(message, among.map(({ metric: m, otherNames }) => ({ id: m.id, name: m.name, otherNames, unit: m.unit, format: m.format, period: m.period, rule: m.submission_rule })), context);

  // A Metric counts only where it takes values this way.
  const open = mine.filter((c) => c.metric.sources.includes(source));
  const reading = read(open);
  const byId = (id: number) => mine.find((c) => c.metric.id === id)!.metric;
  const labelled = (m: Metric, period: string): CapturePeriod => ({ period, label: periodLabel(period, m.period, yearStartFor(m.period)) });
  const choices = (fits: CaptureFit[]): CaptureOutcome => ({
    kind: "which_metric",
    choices: fits.map((f) => {
      const m = byId(f.figure);
      return { ...named(m), value: f.value, period: f.period ? labelled(m, f.period) : null };
    }),
  });

  switch (reading.kind) {
    case "no_match": {
      // Named, but not open to this way: said in words, and only about a Metric of the sender's own.
      const closed = read(mine.filter((c) => !c.metric.sources.includes(source)));
      if (closed.kind !== "value") return { kind: "no_match" };
      const metric = byId(closed.figure);
      return { kind: "refused", reason: "rejected_source", metric: named(metric), detail: `${metric.name} doesn’t accept values sent this way.` };
    }
    case "unclear": return { kind: "unclear", metrics: reading.figures.map((id) => named(byId(id))), why: reading.why, words: reading.words };
    case "which_value": return { kind: "which_value", metrics: reading.figures.map((id) => named(byId(id))), why: reading.why };
    case "which_period": return { kind: "which_period", metrics: reading.figures.map((id) => named(byId(id))), why: reading.why, choices: [] };
  }

  const fits = reading.kind === "value" ? [reading] : reading.fits;
  const picked = input.pick?.metric;
  // A pick settles which of the readings is meant; it never adds one the message does not give.
  const fit = picked === undefined ? (reading.kind === "value" ? reading : undefined) : fits.find((f) => byId(f.figure).slug === picked);
  if (!fit) return choices(fits);

  const metric = byId(fit.figure);
  const yearStart = yearStartFor(metric.period);
  const current = periodStart(today, metric.period, yearStart);
  const ask = (why: CapturePeriodProblem | "last_missing", periods: string[]): CaptureOutcome =>
    ({ kind: "which_period", metrics: [named(metric)], why, choices: periods.map((p) => labelled(metric, p)) });

  const { data: held, error } = await db().from("tokens").select("code, metric_id, submitter_id, stand_in_id, stands_in_for, expires_at").eq("workspace_id", ws).eq("metric_id", metric.id);
  if (error) throw new Error("The value could not be recorded. Try again in a moment.");
  const token = recordingToken((held ?? []) as (TokenRow & { code: string })[], actor.personId);
  if (!token) return { kind: "no_match" };
  // Visibility: who may read the values. A Token that stands in for someone gives a right to send, not to read.
  const reads = !token.stands_in_for && (await visibleMetricIds(ws, actor.personId, metrics)).has(metric.id);

  const chosen = input.pick?.period;
  if (chosen !== undefined) {
    const first = typeof chosen === "string" && /^\d{4}-\d{2}-\d{2}$/.test(chosen) && !Number.isNaN(parseISO(chosen).getTime()) && periodStart(chosen, metric.period, yearStart) === chosen;
    if (!first) return ask("no_such_period", fit.period ? [fit.period] : []);
    if (chosen > current) return ask("future_period", fit.period ? [fit.period] : []);
    // The message's own period stands: a pick that differs is two periods.
    if (fit.period && fit.period !== chosen) return ask("several_periods", [fit.period]);
  } else if (!fit.period) {
    // Which period (ticket #1519). Visibility: that a period has no value says something about the Metric's values,
    // so a sender who may not read them is asked only about a period they were asked for themselves.
    const waiting = reads ? await missingAskedPeriod(ws, metric, today, yearStart, source) : await askedEnded(ws, actor.personId, metric, token, current);
    if (waiting) return ask("last_missing", [waiting, current]);
  }
  const period = fit.period ?? chosen ?? current;

  const { result, standIn, recorded } = await submitCaptured({
    source,
    // The home page records under the sender's own Token; elsewhere the person is proven by the way in.
    sender: source === "web_form" ? token.code : String(input.sender ?? "").slice(0, 320),
    text: message,
    value: { value: fit.value },
    period,
    workspaceId: ws,
  }, metric.id, effects, actor.personId);
  const mayRead = reads && !standIn;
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
}
