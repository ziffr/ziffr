// The three sample messages of a Practice Workspace (spec 0063; GLOSSARY: Practice Workspace, Prompt, Round-up, Alert):
// one press puts one message into the person's Inbox (practice-inbox.ts), so they can try answering it. Nothing is sent.
// SECURITY: the only input is the kind, from a closed set. No parameter names a recipient, a Metric, a way or any text:
// the recipient is the acting person and only their own Practice Workspace takes it. The message is kept in the Outbox
// (practice.ts holds every message) and read in the Inbox. What a message holds is only what that person may see. Limited
// like every message to oneself (internal/self-send.ts).
import { refuseInDemo } from "./demo";
import { visibleMetricIds, allSeriesFor } from "./access";
import type { Actor } from "./actor";
import { alertText } from "./alert-firing";
import { audit } from "./audit-log";
import { roundupAnswer } from "./chat-answers";
import { db } from "./db";
import { yearStartOf } from "./fiscal-year";
import { currentNumberIsIn, deliverPrompt, deliverTest } from "./deliveries";
import { claimSelfSend } from "./internal/self-send";
import { PracticeRefused, practiceFor } from "./practice";
import { limitWords } from "./test-message-words";
import { attainmentMethodOf, numberStyleOf } from "./workspace-settings";
import type { Metric } from "./types";

/** The sample messages there are: a closed set, checked against what the browser sends. */
export const SAMPLE_KINDS = ["prompt", "roundup", "alert"] as const;
/** One sample message. */
export type SampleKind = (typeof SAMPLE_KINDS)[number];

/** What became of a press: it is in the Inbox, or a limit held it back, in Ziffr's own words. */
export type SampleResult = { state: "inbox" | "limited"; note: string | null };

/** The way every message of a Practice Workspace is made: as an email, which is only kept (practice.ts) and read in the Inbox. */
export const INBOX_WAY = "email" as const;
type ChatWay = typeof INBOX_WAY;
const ONLY_HERE = "Sample messages are only for your own Nordwind Workspace.";
const NOTHING_TO_ASK = "All your numbers for this period are in, so there is nothing to ask for.";
const FAILED = "The sample could not be made. Try again in a moment.";

/** Refuses anyone but the person of their own Practice Workspace (and any key): the Inbox is theirs only. */
export async function assertOwnPractice(actor: Actor): Promise<void> {
  if (actor.key || actor.viaKey || actor.role === "guest" || (await practiceFor(actor.workspaceId)) !== actor.personId) throw new PracticeRefused(ONLY_HERE);
}

/** Sends the sample that was found, and says what became of it. */
type Send = () => Promise<{ note: string | null }>;

/** A real Prompt for one of the person's own Metrics whose number is not in yet, so a reply records it. */
async function samplePrompt(actor: Actor, way: ChatWay): Promise<Send> {
  const { data: tokens } = await db().from("tokens").select("metric_id").eq("workspace_id", actor.workspaceId).eq("submitter_id", actor.personId).is("stands_in_for", null).limit(500);
  const ids = (tokens ?? []).map((t) => t.metric_id as number);
  const { data: metrics } = ids.length ? await db().from("metrics").select("id, sources").eq("workspace_id", actor.workspaceId).in("id", ids).eq("kind", "number").is("formula", null).is("archived_at", null).order("id") : { data: [] };
  const seen = await visibleMetricIds(actor.workspaceId, actor.personId, (await allSeriesFor(actor, { points: 1 })).metrics);
  for (const m of metrics ?? []) {
    // Only where a reply by email records the number: a reply in the Inbox is read as an email reply is.
    if (!seen.has(m.id as number) || !(m.sources as string[] | null)?.includes("email") || (await currentNumberIsIn(m.id as number))) continue;
    return async () => {
      const sent = await deliverPrompt({ metricId: m.id as number, submitterId: actor.personId, senderId: actor.personId, via: way, requested: true });
      if (!sent) throw new PracticeRefused(NOTHING_TO_ASK);
      return { note: null };
    };
  }
  throw new PracticeRefused(NOTHING_TO_ASK);
}

/** The person's own Round-up, in the words the chat apps answer with. */
async function sampleRoundup(actor: Actor, way: ChatWay): Promise<Send> {
  const text = (await roundupAnswer(actor, null, "en")).map((r) => r.text).join("\n\n");
  return async () => {
    await deliverTest(actor.workspaceId, { recipientId: actor.personId, subject: "Your Round-up", text, via: way });
    return { note: null };
  };
}

/** An Alert's words about one Metric the person sees: its latest number against the one before. */
async function sampleAlert(actor: Actor, way: ChatWay): Promise<Send> {
  const ws = actor.workspaceId;
  const [{ metrics, series }, yearStart, style, method] = await Promise.all([allSeriesFor(actor, { points: 3 }), yearStartOf(ws), numberStyleOf(ws), attainmentMethodOf(ws)]);
  const seen = await visibleMetricIds(ws, actor.personId, metrics);
  for (const m of metrics) {
    if (!seen.has(m.id) || m.archived_at || m.kind === "rating") continue;
    const byPeriod = new Map((series[m.slug] ?? []).map((p) => [p.period, Number(p.value)]));
    const [before, last] = [...byPeriod].sort(([a], [b]) => a.localeCompare(b)).slice(-2);
    if (!before || !last) continue;
    const view = { period: last[0], value: last[1], previous: before[1], pending: false, soFar: false, target: { value: null, min: null, max: null }, due: null };
    const text = alertText(m as Metric, { kind: last[1] >= before[1] ? "at_or_above" : "below", value: String(before[1]) }, view as never, { style, method }, yearStart);
    return async () => {
      await deliverTest(ws, { recipientId: actor.personId, subject: `Alert: ${m.name}`, text, via: way });
      return { note: null };
    };
  }
  throw new PracticeRefused("No Metric here has two numbers to compare yet.");
}

/** Puts one sample message of this kind into the person's Inbox. Refused outside their own Practice Workspace and for a kind
 * that is not one of the three; over a limit it makes nothing. A press that finds nothing uses none of the limit. */
export async function sendPracticeSample(actor: Actor, kind: unknown): Promise<SampleResult> {
  refuseInDemo(actor);
  const chosen = SAMPLE_KINDS.find((k) => k === kind);
  if (!chosen) throw new PracticeRefused("Choose a sample Prompt, Round-up or Alert.");
  await assertOwnPractice(actor);
  const find = { prompt: samplePrompt, roundup: sampleRoundup, alert: sampleAlert }[chosen];
  const send = await find(actor, INBOX_WAY);
  const claim = await claimSelfSend(actor.workspaceId, actor.personId, "email", FAILED);
  if (!claim.ok) return { state: "limited", note: limitWords(claim.limit, claim.resetsAt, Date.now(), claim.perDay) };
  const { note } = await send();
  await audit(actor, { kind: "connector.sample_sent", details: { way: "email", outcome: "inbox" } });
  return { state: "inbox", note };
}
