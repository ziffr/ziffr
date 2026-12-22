// The three sample messages of a Practice Workspace (spec 0063; GLOSSARY: Practice Workspace, Prompt, Round-up, Alert):
// one press sends one real message to the person themself on a chat app, so one person can try the chat apps.
// SECURITY: the only input is the kind, from a closed set. No parameter names a recipient, a Metric, a way or any text:
// the recipient is the acting person, the way is one they switched on for their own Practice Workspace with their own
// linked account (practice-ways.ts), and the usual send path asks practice.ts again for every message. What a message
// holds is only what that person may see. Limited like every message to oneself (internal/self-send.ts).
import { refuseInDemo } from "./demo";
import { visibleMetricIds, allSeriesFor } from "./access";
import type { Actor } from "./actor";
import { alertText } from "./alert-firing";
import { audit } from "./audit-log";
import { roundupAnswer } from "./chat-answers";
import { db } from "./db";
import { yearStartOf } from "./fiscal-year";
import { currentNumberIsIn, deliverPrompt, deliverTest } from "./deliveries";
import { isInstallationAdmin } from "./installation-admins";
import { claimSelfSend, selfSendOutcome } from "./internal/self-send";
import { PracticeRefused } from "./practice";
import { practiceWays } from "./practice-ways";
import { limitWords } from "./test-message-words";
import { attainmentMethodOf, numberStyleOf } from "./workspace-settings";
import type { Metric } from "./types";

/** The sample messages there are: a closed set, checked against what the browser sends. */
export const SAMPLE_KINDS = ["prompt", "roundup", "alert"] as const;
/** One sample message. */
export type SampleKind = (typeof SAMPLE_KINDS)[number];

/** What became of a press: the way it went by, whether it left, and in Ziffr's own words why not. */
export type SampleResult = { way: ChatWay; state: "sent" | "queued" | "kept" | "limited"; note: string | null };

/** The chat ways a sample may go by. */
export type ChatWay = "slack" | "teams" | "telegram" | "whatsapp";
const SWITCH_ON_FIRST = "Switch on a chat way to yourself first";
const ONLY_HERE = "Sample messages are only for your own Practice Workspace.";
/** What is said when the person is no Installation Admin: nothing is sent to them then. */
export const ADMIN_ONLY = "Sample messages are only sent while you are an Installation Admin.";
const NOTHING_TO_ASK = "All your numbers for this period are in, so there is nothing to ask for.";
const FAILED = "The sample could not be sent. Try again in a moment.";

/** The way a sample or a Show me goes by: a chat app, switched on here with the person's account as recorded. */
export async function sampleWay(actor: Actor): Promise<ChatWay> {
  // Null for anyone but the person of their own Practice Workspace, and for an Access Key.
  const states = await practiceWays(actor);
  if (!states) throw new PracticeRefused(ONLY_HERE);
  for (const way of ["slack", "teams", "telegram", "whatsapp"] as const) if (states.some((s) => s.way === way && s.on && s.account === "recorded")) return way;
  throw new PracticeRefused(SWITCH_ON_FIRST);
}

/** Sends the sample that was found, and says what became of it. */
type Send = () => Promise<Pick<SampleResult, "state" | "note">>;

/** A real Prompt for one of the person's own Metrics whose number is not in yet, so a reply records it. */
async function samplePrompt(actor: Actor, way: ChatWay): Promise<Send> {
  const { data: tokens } = await db().from("tokens").select("metric_id").eq("workspace_id", actor.workspaceId).eq("submitter_id", actor.personId).is("stands_in_for", null).limit(500);
  const ids = (tokens ?? []).map((t) => t.metric_id as number);
  const { data: metrics } = ids.length ? await db().from("metrics").select("id, sources").eq("workspace_id", actor.workspaceId).in("id", ids).eq("kind", "number").is("formula", null).is("archived_at", null).order("id") : { data: [] };
  const seen = await visibleMetricIds(actor.workspaceId, actor.personId, (await allSeriesFor(actor, { points: 1 })).metrics);
  for (const m of metrics ?? []) {
    // Only where the Metric takes an answer this way: otherwise the Prompt would be kept as "Not sent".
    if (!seen.has(m.id as number) || !(m.sources as string[] | null)?.includes(way) || (await currentNumberIsIn(m.id as number))) continue;
    return async () => {
      const sent = await deliverPrompt({ metricId: m.id as number, submitterId: actor.personId, senderId: actor.personId, via: way });
      if (!sent) throw new PracticeRefused(NOTHING_TO_ASK);
      return sent.state === "sent" ? { state: "sent", note: null } : sent.state === "queued" ? { state: "queued", note: null } : { state: "kept", note: "It stayed in the Outbox." };
    };
  }
  throw new PracticeRefused(NOTHING_TO_ASK);
}

/** The person's own Round-up, in the words the chat apps answer with. */
async function sampleRoundup(actor: Actor, way: ChatWay): Promise<Send> {
  const text = (await roundupAnswer(actor, null, "en")).map((r) => r.text).join("\n\n");
  return async () => {
    const id = await deliverTest(actor.workspaceId, { recipientId: actor.personId, subject: "Your Round-up", text, via: way });
    return selfSendOutcome(actor.workspaceId, actor.personId, id, null);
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
      const id = await deliverTest(ws, { recipientId: actor.personId, subject: `Alert: ${m.name}`, text, via: way });
      return selfSendOutcome(ws, actor.personId, id, null);
    };
  }
  throw new PracticeRefused("No Metric here has two numbers to compare yet.");
}

/** Sends the person one sample message of this kind by a chat app. Refused outside their own Practice Workspace,
 * with no way switched on, once the person is no Installation Admin, and for a kind that is not one of the three; over a
 * limit it sends nothing. A press that finds nothing to send uses none of the limit. */
export async function sendPracticeSample(actor: Actor, kind: unknown): Promise<SampleResult> {
  refuseInDemo(actor);
  const chosen = SAMPLE_KINDS.find((k) => k === kind);
  if (!chosen) throw new PracticeRefused("Choose a sample Prompt, Round-up or Alert.");
  const way = await sampleWay(actor);
  // The send path would hold the message in the Outbox (practice.ts); say why instead.
  if (!(await isInstallationAdmin({ personId: actor.personId }))) throw new PracticeRefused(ADMIN_ONLY);
  const find = { prompt: samplePrompt, roundup: sampleRoundup, alert: sampleAlert }[chosen];
  const send = await find(actor, way);
  const claim = await claimSelfSend(actor.workspaceId, actor.personId, way, FAILED);
  if (!claim.ok) return { way, state: "limited", note: limitWords(claim.limit, claim.resetsAt, Date.now(), claim.perDay) };
  const { state, note } = await send();
  await audit(actor, { kind: "connector.sample_sent", details: { way, outcome: state } });
  return { way, state, note };
}
