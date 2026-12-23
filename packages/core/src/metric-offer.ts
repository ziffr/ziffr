// A new Metric offered for a Quick add that matches none (spec 0077, "Capture", ticket #1551; GLOSSARY: Quick add,
// Kept Message, Metric, Metric Owner, Submitter). A way in that keeps the message may ask whether there is an offer for
// a value of it and, after its sender said yes, accept it: the Metric is made, private to them, and the value is
// recorded. A program that sends values for a person keeps no message: it gets the same offer for the name alone
// (offersByName), and creates the Metric after the person's yes as it creates any Metric, under its key's rules.
// Visibility: an offer is made only to a person who may create a Metric here (never a Guest or a Contact, and never to
// a key as itself), and only of their own words. Whether there is one depends on the Metrics they
// submit to or see, and on the Workspace's room for a Metric, which anyone who may create one is told anyway; a Metric
// they do not see is never looked at by name.
// Once only: a yes is taken while the Kept Message is claimed, and everything is checked again inside the claim. After
// a first yes the value is sent or the words match a Metric, so a second one makes nothing.
// Security: the words are untrusted. Their length is bounded before anything reads them, only a short name followed by
// one number is taken, and neither is ever part of a query.
import { visibleMetricIds } from "./access";
import { can, Refused, type Actor, type WorkspaceRoleName } from "./actor";
import { candidatesOf, captureHeld, contextOf, figuresOf, type CapturedPart, type CaptureMetric, type CaptureWay } from "./capture";
import { CAPTURE_CHARS, figuresMentioned, readCapture, splitCapture, type CaptureContext, type CaptureFigure } from "./capture-reading";
import { db } from "./db";
import { formatValue } from "./format";
import { holdingKeptMessage, listKeptMessages } from "./kept-messages";
import { createMetric, metricEffects } from "./metrics";
import { DEFAULT_ANSWER_LANGUAGES, findPeriodWords, numbersIn } from "./numbers";
import { otherNamesFrom } from "./other-names";
import { submissionEffects, type SubmissionEffects } from "./submissions";
import { DEMO_WORKSPACE_ID } from "./team";
import { trialLimitsInEffect } from "./trial-limits-in-effect";
import { trialEndsAt } from "./trials";
import { limitOf, metricCount } from "./workspace-limits";
import type { Metric } from "./types";
import { numberStyleOf, quickAddOf } from "./workspace-settings";

/** The longest name offered, in characters, and the most words in it: more reads as a sentence, not as a name. */
const NAME_CHARS = 60;
const NAME_WORDS = 5;
/** Letters, their marks, spaces and the punctuation a name has: no digits, line breaks, addresses or control characters. */
const NAME = /^\p{L}[\p{L}\p{M} '’&/-]*$/u;
/** An id of the figure that is only being offered; stored Metrics have ids above 0. */
const OFFERED = -1;

/** What is offered for one value of a message. `words` are the sender's own words for that value, to be passed back with
 * their yes; `text` says what would be made, for the sender. */
export type MetricOffer = { part: number; words: string; name: string; value: number; text: string };

/** What a way in passes on with a yes: the Kept Message, the value's place and the words the offer was for. */
export type MetricOfferYes = { keptId: string; part: number; words: string; source: CaptureWay; sender?: string };

/** The name these words give a new Metric, its first letter a capital, or null where they are no short name. */
function offeredName(said: string, ctx: CaptureContext): string | null {
  const name = said.trim().replace(/ +/g, " ");
  if (name.length < 2 || name.length > NAME_CHARS || name.split(" ").length > NAME_WORDS || !NAME.test(name)) return null;
  // "weight yesterday" names a day, which is not part of a name.
  if (findPeriodWords(name, ctx.today, ctx.yearStartOf("day"), ctx.languages ?? DEFAULT_ANSWER_LANGUAGES, ctx.monthFirst ?? false).length) return null;
  return name.charAt(0).toLocaleUpperCase() + name.slice(1);
}

/** A short name followed by one number ("Weight 75", "steps: 9000"), or null. Anything else is not offered: it could
 * not be told apart from a sentence, a period or a unit. */
function nameAndValue(words: string, ctx: CaptureContext): { name: string; value: number } | null {
  const numbers = numbersIn(words, ctx.style);
  if (numbers.length !== 1) return null;
  const [{ from, to, value }] = numbers;
  if (typeof value !== "number" || !Number.isFinite(value) || !/^[\s.!。]*$/u.test(words.slice(to))) return null;
  const before = words.slice(0, from);
  // The number stands apart from the name.
  if (!/[\s:=]$/u.test(before)) return null;
  const name = offeredName(before.replace(/[\s:=]+$/u, ""), ctx);
  return name === null ? null : { name, value };
}

/** The acting person's Workspace Role if they may create a Metric here now, read afresh, or null: not for a key, the
 * demo, a Guest, someone who is no member (a Contact), where Quick add is off, after a trial, or where a Trial Limit or
 * the Workspace Limit leaves no room (also during the days a Workspace may be over its limit: a message starts none). */
async function creatorRole(actor: Actor): Promise<WorkspaceRoleName | null> {
  const ws = actor.workspaceId;
  if (actor.key || !actor.personId || ws === DEMO_WORKSPACE_ID) return null;
  const { data, error } = await db().from("memberships").select("role").eq("workspace_id", ws).eq("user_id", actor.personId).maybeSingle();
  if (error) throw new Error("Your role could not be read.");
  const role = data?.role as WorkspaceRoleName | undefined;
  if (!role || !can({ ...actor, role }, "create") || !(await quickAddOf(ws))) return null;
  const [trialEnds, limit] = await Promise.all([trialEndsAt(ws), limitOf(ws)]);
  if (trialEnds) {
    if (trialEnds.getTime() <= Date.now()) return null;
    // Counted as the database counts for the trial: every Metric, archived ones too.
    const [{ count, error: uncounted }, most] = await Promise.all([db().from("metrics").select("id", { count: "exact", head: true }).eq("workspace_id", ws).is("hierarchy_item_id", null), trialLimitsInEffect()]);
    if (uncounted) throw new Error("The Workspace's Metrics could not be counted.");
    if ((count ?? 0) >= most.metrics) return null;
  }
  if (limit && (await metricCount(ws)) >= limit.metrics) return null;
  return role;
}

/** Whether the words name a Metric the person submits to (`figures`) or only sees. Nothing is offered beside one. */
async function namesTheirMetric(actor: Actor, words: string, metrics: Metric[], figures: CaptureFigure[]): Promise<boolean> {
  const seen = await visibleMetricIds(actor.workspaceId, actor.personId, metrics);
  const known = [...figures, ...metrics.filter((m) => seen.has(m.id)).map((m) => ({ name: m.name, otherNames: otherNamesFrom(m.other_names) }))];
  return figuresMentioned(words, known).length > 0;
}

/** The question every way in puts to the person: what would be made. */
const question = (name: string) => `Create a new Metric “${name}”? It would be daily, a plain number without a unit, owned by you and shared with nobody, with you as its only Submitter. A later value for the same day replaces the earlier one.`;

/** The offer for one value of these words, with the role to create it under, or null. */
async function offered(actor: Actor, message: string, part: number): Promise<(MetricOffer & { role: WorkspaceRoleName; decimals: number }) | null> {
  if (typeof message !== "string" || message.length > CAPTURE_CHARS || !Number.isInteger(part) || part < 0) return null;
  const role = await creatorRole(actor);
  if (!role) return null;
  const ws = actor.workspaceId;
  const [{ metrics, mine }, context] = await Promise.all([candidatesOf(actor), contextOf(ws)]);
  const figures = figuresOf(mine);
  const split = splitCapture(message, figures, context);
  // Capture answers a sender without Metrics about the message as a whole, so only a single value is offered to them.
  if (!split.ok || (!mine.length && split.parts.length > 1) || part >= split.parts.length) return null;
  const { words } = split.parts[part];
  const read = nameAndValue(words, context);
  if (!read || readCapture(words, figures, context).kind !== "no_match") return null;
  if (await namesTheirMetric(actor, words, metrics, figures)) return null;
  // Only what the new Metric would then record is offered: the message is cut and read once more with it among them.
  const made: CaptureFigure = { id: OFFERED, name: read.name, otherNames: [], unit: "", format: "number", period: "day", rule: "overwrite" };
  const after = splitCapture(message, [...figures, made], context);
  if (!after.ok || after.parts[part]?.words !== words) return null;
  const reading = readCapture(words, [...figures, made], context);
  if (reading.kind !== "value" || reading.figure !== OFFERED || reading.value !== read.value || reading.period !== null) return null;
  const decimals = Math.min(6, String(read.value).split(".")[1]?.length ?? 0);
  const shown = formatValue({ unit: "", unit_position: "after", decimals }, read.value, await numberStyleOf(ws));
  const text = `${question(read.name)} Yes creates it and records ${shown} for today.`;
  return { part, words, name: read.name, value: read.value, text, role, decimals };
}

/** The new Metric offered for one value of the acting person's Kept Message, or null where there is none to offer.
 * Changes nothing: nothing is made before the person says yes (acceptMetricOffer). */
export async function metricOffer(actor: Actor, keptId: string, part: number): Promise<MetricOffer | null> {
  if (actor.key || !actor.personId) return null;
  const kept = (await listKeptMessages(actor)).find((k) => k.id === keptId);
  if (!kept || kept.done.includes(part)) return null;
  const offer = await offered(actor, kept.message, part);
  return offer && { part, words: offer.words, name: offer.name, value: offer.value, text: offer.text };
}

/** What a program is given to create the offered Metric with once its user said yes: `metric` is the body of
 * POST /api/v1/metrics, and makes the same Metric a yes in a chat makes (acceptMetricOffer). */
export type NewMetricOffer = { text: string; metric: { name: string; unit: ""; format: "number"; period: "day"; submission_rule: "overwrite"; submit: true } };

/** For each set of words a person calls one Metric, without a value: the offer of a new Metric of that name, or null.
 * The rules are those of a Kept Message's offer: who may create, and only a short name that names no Metric the person
 * submits to or sees. Changes nothing. */
export async function offersByName(actor: Actor, words: string[]): Promise<(NewMetricOffer | null)[]> {
  if (!(await creatorRole(actor))) return words.map(() => null);
  const [{ metrics, mine }, context] = await Promise.all([candidatesOf(actor), contextOf(actor.workspaceId)]);
  const figures = figuresOf(mine);
  return Promise.all(words.map(async (said) => {
    const name = offeredName(said, context);
    if (name === null || (await namesTheirMetric(actor, said, metrics, figures))) return null;
    return { text: question(name), metric: { name, unit: "", format: "number", period: "day", submission_rule: "overwrite", submit: true } };
  }));
}

/** Creates the offered Metric after the acting person said yes, and records the value. Only the way in can know that
 * the yes is theirs. Refuses where the offer no longer stands; throws as finishKeptMessage does where the Kept Message
 * is gone, being sent or sent already. A first Prompt is not sent: the value is here. */
export async function acceptMetricOffer(actor: Actor, yes: MetricOfferYes, effects: SubmissionEffects = submissionEffects): Promise<{ metric: CaptureMetric; parts: CapturedPart[] }> {
  const { keptId, part, words, source, sender } = yes;
  return holdingKeptMessage(actor, keptId, { part }, async (message) => {
    const offer = await offered(actor, message, part);
    if (!offer || offer.words !== words) throw new Refused(NO_LONGER_OFFERED);
    const created = await createMetric(
      { ...actor, role: offer.role },
      { name: offer.name, unit: "", format: "number", decimals: offer.decimals, period: "day", submissionRule: "overwrite", submitters: [actor.personId] },
      { ...metricEffects, promptSubmitter: async () => false },
    );
    const { parts } = await captureHeld(actor, { message, source, sender, pick: { part, words, metric: created.slug } }, effects);
    return { metric: { slug: created.slug, name: offer.name }, parts };
  });
}

/** What a yes is refused with once the offer no longer stands. */
export const NO_LONGER_OFFERED = "That Metric can no longer be created from this message. Send the value again.";
