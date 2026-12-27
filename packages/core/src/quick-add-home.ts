// The home page's side of Quick add (spec 0077 part 2; GLOSSARY: Quick add, Metric, Submitter): which Metrics the page
// offers a person by name, and what it says about each value of a message they sent there. The values themselves go
// through the capture operation (capture.ts); nothing here records anything.
// Visibility: the Metrics are those the person holds a Token for that counts today and that take values from the web
// form, by slug and name only; their order comes from the person's own sending, and no value is returned. The answers
// repeat what capture already allowed this person to learn, in words, and add to it only the offer of a new Metric, which
// metric-offer.ts decides. An Access Key is refused.
// Security: a pick comes from a browser, so its shape and sizes are checked before capture sees it.
import { Forbidden, type Actor } from "./actor";
import type { CapturedPart, CaptureInput, CaptureMetric } from "./capture";
import { CAPTURE_CHARS } from "./capture-reading";
import { db } from "./db";
import { formatExact } from "./format";
import { metricOffer } from "./metric-offer";
import { peopleIn } from "./submissions";
import { namesOfSubmittedMetrics } from "./submitted-names";
import { DEMO_WORKSPACE_ID } from "./team";
import type { UndoOffer } from "./undo-offer";
import { getOrdinaryMetrics } from "./workspace-data";
import { numberStyleOf, quickAddOf } from "./workspace-settings";

/** The most Metrics the home page offers by name. */
export const QUICK_METRICS = 8;

/** One Metric the home page offers: enough to put its name into the field. */
export type QuickMetric = { slug: string; name: string };

/** The Metrics the acting person can send a value for on the home page, those they sent to last first and the others by
 * name. Empty while Quick add is off, in the demo, and for someone who is not in the Workspace. */
export async function recentQuickMetrics(actor: Actor): Promise<QuickMetric[]> {
  if (actor.key || !actor.personId) throw new Forbidden();
  const ws = actor.workspaceId;
  if (ws === DEMO_WORKSPACE_ID || !(await quickAddOf(ws))) return [];
  if (!(await peopleIn(ws)).some((p) => p.id === actor.personId)) return [];
  const [submitted, metrics] = await Promise.all([namesOfSubmittedMetrics(actor), getOrdinaryMetrics(ws, { submits: actor.personId })]);
  const open = submitted.filter((s) => metrics.some((m) => m.id === s.metricId && m.sources.includes("web_form")));
  if (!open.length) return [];
  const { data, error } = await db().from("observations").select("metric_id").eq("workspace_id", ws).eq("submitter_id", actor.personId)
    .is("entered_by", null).in("metric_id", open.map((m) => m.metricId)).order("created_at", { ascending: false }).limit(200);
  if (error) throw new Error("Your Metrics could not be read.");
  const latest = [...new Set((data ?? []).map((r) => Number(r.metric_id)))];
  const place = (id: number) => (latest.includes(id) ? latest.indexOf(id) : latest.length);
  return open
    .sort((a, b) => place(a.metricId) - place(b.metricId) || a.name.localeCompare(b.name))
    .slice(0, QUICK_METRICS)
    .map(({ slug, name }) => ({ slug, name }));
}

/** What the sender chose after being asked, as `captureValue` takes it. */
export type QuickPick = NonNullable<CaptureInput["pick"]>;

const unreadable = () => new Error("That choice could not be read. Send the message again.");

/** A pick as a browser sent it, checked; `undefined` where none was sent. Anything else is refused, never ignored: a
 * choice that is dropped would send the whole message again. */
export function quickPickFrom(raw: unknown): QuickPick | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== "object" || Array.isArray(raw)) throw unreadable();
  const { part, words, metric, period } = raw as Record<string, unknown>;
  const text = (v: unknown, most: number) => {
    if (v === undefined || v === null) return undefined;
    if (typeof v !== "string" || v.length > most) throw unreadable();
    return v;
  };
  if (typeof part !== "number" || !Number.isInteger(part) || part < 0 || part > 99) throw unreadable();
  const pick: QuickPick = { part };
  const parts = { words: text(words, CAPTURE_CHARS), metric: text(metric, 200), period: text(period, 10) };
  for (const [key, value] of Object.entries(parts)) if (value !== undefined) pick[key as keyof typeof parts] = value;
  return pick;
}

/** One button under a question, with the pick it sends. */
export type QuickChoice = { label: string; pick: QuickPick };

/** What the home page says about one value of a message. `done`: something changed. `ask`: a choice is to be made.
 * `stop`: nothing was recorded and no choice helps. `offer`: a new Metric is offered for a value that fits none, and
 * these are the words its yes is for (metric-offer.ts). */
export type QuickAnswer = { part: number; words: string; tone: "done" | "ask" | "stop"; text: string; choices: QuickChoice[]; undo: UndoOffer | null; offer?: string };

const NOTHING = "Nothing was recorded.";

/** The names of the Metrics an outcome is about, as one phrase. */
const names = (metrics: CaptureMetric[]) => metrics.map((m) => m.name).join(" or ") || "this value";

/** One outcome in words. `write` writes a value of a Metric in the Workspace's Number Style; `before` is the pick that
 * led here, which a further choice for the same part carries on. */
export function quickAnswer(p: CapturedPart, write: (slug: string, value: number) => string, before?: QuickPick): QuickAnswer {
  const base = { part: p.part, words: p.words, choices: [] as QuickChoice[], undo: null as UndoOffer | null };
  const pick = (more: Partial<QuickPick>): QuickPick => ({ ...(before?.part === p.part ? before : {}), part: p.part, ...(p.words ? { words: p.words } : {}), ...more });
  const stop = (text: string): QuickAnswer => ({ ...base, tone: "stop", text });
  switch (p.kind) {
    case "recorded": {
      const value = write(p.metric.slug, p.value);
      const at = `${p.metric.name}, ${p.period.label}`;
      const was = p.total?.before == null ? null : write(p.metric.slug, p.total.before);
      const now = p.total ? write(p.metric.slug, p.total.after) : null;
      const text =
        p.status === "added" && was !== null && now !== null ? `Added ${value} to ${at}. It was ${was} and is now ${now}.`
        : p.status === "overwritten" && was !== null ? `Recorded ${value} for ${at}. It replaces ${was}.`
        : p.status === "kept_both" && now !== null ? `Recorded ${value} for ${at}, beside the earlier value. The period now shows ${now}.`
        : `Recorded ${value} for ${at}.`;
      return { ...base, tone: "done", text, undo: p.undo };
    }
    case "proposed":
      return { ...base, tone: "done", text: `${p.metric.name}, ${p.period.label} is locked. ${write(p.metric.slug, p.value)} went to the Metric Owner as a proposed Correction.` };
    case "which_metric":
      return {
        ...base, tone: "ask", text: "Which Metric do you mean?",
        choices: p.choices.map((c) => ({ label: `${c.name}: ${write(c.slug, c.value)}${c.period ? `, ${c.period.label}` : ""}`, pick: pick({ metric: c.slug }) })),
      };
    case "which_period": {
      // Visibility: for `last_missing` nothing is said about what the period holds (capture.ts).
      const why =
        p.why === "last_missing" ? `Which period is ${names(p.metrics)} for?`
        : p.why === "period_elsewhere" ? `Your message names a period beside another value. Which period is ${names(p.metrics)} for?`
        : p.why === "future_period" ? `That period of ${names(p.metrics)} has not started yet.`
        : p.why === "no_such_period" ? `${names(p.metrics)} has no such period.`
        : p.why === "several_periods" ? `The message names more than one period for ${names(p.metrics)}.`
        : `The period for ${names(p.metrics)} is not clear.`;
      if (!p.choices.length) return stop(`${why} ${NOTHING} Write it again with one period.`);
      const metric = p.metrics.length === 1 ? { metric: p.metrics[0].slug } : {};
      return { ...base, tone: "ask", text: why, choices: p.choices.map((c) => ({ label: c.label, pick: pick({ ...metric, period: c.period }) })) };
    }
    case "which_value":
      return stop(
        p.why === "no_number" ? `There is no number for ${names(p.metrics)}. ${NOTHING} Write the name and the value.`
        : p.why === "several_numbers" ? `There is more than one number for ${names(p.metrics)}. ${NOTHING} Send one value for each period.`
        : `The number for ${names(p.metrics)} could not be read. ${NOTHING} Write it again.`);
    case "unclear":
      return stop(
        p.why === "too_long" ? `The message is too long. ${NOTHING} Send at most ${CAPTURE_CHARS} characters.`
        : p.why === "too_many" ? `That is more than ten values. ${NOTHING} Send fewer at a time.`
        : `Not sure what ${p.unread.map((w) => `“${w}”`).join(", ")} means. ${NOTHING} Write the name and the value.`);
    case "no_match": return stop(`None of your Metrics fits this. ${NOTHING}`);
    case "off": return stop(`Sending a value without being asked is switched off here. ${NOTHING}`);
    case "refused": return stop(`${p.metric.name}: ${p.detail}`);
    case "failed": return stop(p.detail);
  }
}

/** The outcomes of a message in words for the acting person, with their values written as the Workspace writes them.
 * With the id of the Kept Message that holds it, a value that fits no Metric carries the offer of a new one. */
export async function quickAnswers(actor: Actor, parts: CapturedPart[], before?: QuickPick, keptId?: string | null): Promise<QuickAnswer[]> {
  if (actor.key || !actor.personId) throw new Forbidden();
  const ws = actor.workspaceId;
  const [metrics, style] = await Promise.all([getOrdinaryMetrics(ws, { submits: actor.personId! }), numberStyleOf(ws)]);
  // Capture names only Metrics the sender submits to, so each slug here is one of those.
  const write = (slug: string, value: number) => {
    const metric = metrics.find((m) => m.slug === slug);
    return metric ? formatExact(metric, value, style) : String(value);
  };
  return Promise.all(parts.map(async (p) => {
    const answer = quickAnswer(p, write, before);
    if (p.kind !== "no_match" || !keptId) return answer;
    // Visibility: metricOffer reads only the person's own Kept Message, and offers only to who may create a Metric.
    // The offer is extra: where it cannot be worked out, the answer stands as it is.
    const offer = await metricOffer(actor, keptId, p.part).catch(() => null);
    return offer ? { ...answer, text: `${answer.text} ${offer.text}`, offer: offer.words } : answer;
  }));
}
