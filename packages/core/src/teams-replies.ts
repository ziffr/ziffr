// What comes back from Microsoft Teams to a message Ziffr sent (spec 0076 "Receiving", ticket #1511; GLOSSARY:
// Delivery, Connector): a card's button, and a typed number. Any other typed message may be a value sent unasked
// (spec 0077; teams-capture.ts). The Bot Connector's token does not sign the body, so who
// the body names proves nothing about a person. An answer counts only from the account the Delivery was sent to and
// that is the person's now; every message goes to the service address the token names, and only after asking whether
// the Workspace holds it back. Nothing here goes into the HTTP answer.
import { channelTestThanks, takeChannelTestReply } from "./channel-test";
import { combinedAsItStands } from "./internal/combined-delivery";
import { db } from "./db";
import { tellOwnersOfStop } from "./email-opt-out";
import { yearStartFor } from "./fiscal-year";
import { OPT_OUT_KINDS } from "./mail";
import { NUMBER_STYLE_MARKS } from "./number-style";
import { periodLabel } from "./periods";
import { heldBack, wayClosed } from "./practice";
import { repliesAllowed } from "./prompt-reply";
import { routeReply, type RepliedDelivery, type RouteOutcome } from "./reply-routing";
import { openRows } from "./sealed-columns";
import { submissionEffects, type SubmissionEffects } from "./submissions";
import type { TeamsEvent } from "./teams-activity";
import { routeWords } from "./chat-router";
import { cancelWaitingTeams, takeUnaskedTeams, takeWorkspaceCommandTeams, teamsLinksOf, sendersOf as teamsSendersOf, type TeamsLink } from "./teams-capture";
import { teamsTenantOf } from "./teams-confirm";
import { explainTeamsToPerson, explainTeamsToStranger } from "./teams-explain";
import type { TeamsRequest } from "./teams-inbound";
import { teamsAccountFor } from "./teams-people";
import { replaceTeamsCard } from "./teams-replace";
import { sendTeams, teamsToldEnough, teamsWords, type TeamsFrom } from "./teams-say";
import { trialEnded } from "./trials";
import type { Period } from "./types";
import { sendingHeldBack, personBlockedIn } from "./user-block";
import { approve } from "./workflow-engine";
import { numberStyleOf } from "./workspace-settings";

/** How long after a message was made it can still be answered in Teams, in days. */
export const TEAMS_REPLY_DAYS = 30;

/** Card answers taken for one Delivery; a Combined Prompt takes more (repliesAllowed). */
export const TEAMS_REPLIES_PER_DELIVERY = 20;

/** What the bot says to a button on a message older than 30 days, or of an ended trial. */
export const TEAMS_TOO_OLD = "This message is too old to act on.";

/** What the bot says to anything typed that it does not take. It names no Workspace and no Metric. */
export const TEAMS_TYPED_HINT = "I take a plain number only while exactly one request for a number is open for you. Please answer with the fields on the request’s card.";

/** What the app says to words it cannot make anything of. */
export const TEAMS_NOT_UNDERSTOOD = "I didn’t understand that. Type help to see what I can do.";

/** What the bot says once someone stopped these messages. */
export const TEAMS_STOPPED = "Stopped: no more requests for numbers or reminders in Teams from this workspace. Turn them on again on the Connections page in Ziffr.";

/** What the bot says to an approval that is no longer open. */
export const TEAMS_APPROVAL_DONE = "This approval is done already.";

/** What the bot says to a button pressed with its field empty. */
export const TEAMS_EMPTY = "Nothing was recorded: fill in the field first.";

/** What the bot says when taking an answer failed part way. */
export const TEAMS_NOT_TAKEN = "That could not be completed. Open Ziffr to see what was recorded.";

/** A number typed by itself, with the marks people group digits with. */
const PLAIN_NUMBER = /^[-+−]?(?:\d|\d[\d.,'’   ]{0,30}\d)(?:\s?[kKM])?$/u;

type Delivery = RepliedDelivery & { provider_id: string | null; created_at: string };

const COLUMNS = "id, workspace_id, recipient_id, kind, action_id, prompt_id, combined, created_at, provider_id";

/** Whether a Delivery was sent to this account, and the account is still the person's in this private chat. */
async function itsOwn(d: Delivery, from: TeamsFrom): Promise<boolean> {
  const { data: sent, error } = await db().from("teams_sends").select("recipient_key").eq("delivery_id", d.id).eq("workspace_id", d.workspace_id).order("id", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error("The Teams message could not be read.");
  if (sent?.recipient_key !== `${from.tenantId}:${from.userId}`) return false;
  if ((await teamsTenantOf(d.workspace_id)) !== from.tenantId) return false;
  const now = await teamsAccountFor(d.workspace_id, d.recipient_id);
  return now.userId === from.userId && now.tenantId === from.tenantId && now.conversationId === from.conversationId;
}

/** Whether a message can no longer be answered: it is older than 30 days, or its Workspace's trial ended. */
const tooOld = async (d: Delivery) => Date.now() - new Date(d.created_at).getTime() > TEAMS_REPLY_DAYS * 86_400_000 || (await trialEnded(d.workspace_id));

/** Counts this activity as an answer to its Delivery, and says whether it is within the limit. The claim is marked
 * before counting, so answers sent at once cannot all be counted as the last one allowed. */
async function turn(activityKey: string, deliveryId: number): Promise<boolean> {
  const { error } = await db().from("teams_activities").update({ delivery_id: deliveryId }).eq("activity_key", activityKey);
  if (error) throw new Error("The Teams activity could not be counted.");
  const { count, error: unread } = await db().from("teams_activities").select("activity_key", { count: "exact", head: true }).eq("delivery_id", deliveryId);
  if (unread || count === null) throw new Error("The Teams activity could not be counted.");
  return count <= (await repliesAllowed(deliveryId, TEAMS_REPLIES_PER_DELIVERY));
}

/** One message about a Workspace to the account that wrote; nothing where the Workspace holds messages back. */
async function say(request: TeamsRequest, d: Delivery, from: TeamsFrom, text: string): Promise<void> {
  const destination = `${from.tenantId}:${from.userId}`;
  if ((await heldBack(d.workspace_id, "teams", { recipientId: d.recipient_id, destination })) || (await sendingHeldBack(d.workspace_id, d.recipient_id))) return;
  await sendTeams(request, from.conversationId, teamsWords(text));
}

/** Shows what came of an answer: the card is replaced by it, or, where that does not work, it is sent as a message. */
async function close(request: TeamsRequest, d: Delivery, from: TeamsFrom, text: string): Promise<void> {
  if (!(await replaceTeamsCard(d.workspace_id, d, text, request.serviceUrl))) await say(request, d, from, text);
}

/** Whether an approval is what a task asks for and it is still open. */
async function openApproval(d: Delivery): Promise<boolean> {
  if (d.kind !== "task" || !d.action_id) return false;
  const { data } = await db().from("actions").select("purpose, status").eq("id", d.action_id).eq("workspace_id", d.workspace_id).maybeSingle();
  return data?.purpose === "approval" && data.status === "open";
}

/** Routes one answer as every Source's reply is, and says what came of it and in which words. */
async function route(d: Delivery, from: TeamsFrom, reply: string, effects: SubmissionEffects): Promise<{ outcome: RouteOutcome; words: string }> {
  const answers: string[] = [];
  const outcome = await routeReply(d, reply, {
    source: "teams", sender: `teams:${from.tenantId}:${from.userId}`, provenPersonId: d.recipient_id,
    answer: async (subject, detail, _link, how) => { answers.push(how?.bare ? detail : `${subject}: ${detail}`); },
  }, effects, "none");
  const shown = reply.trim().slice(0, 500);
  if (outcome === "replied") return { outcome, words: `Added to the Thread: ${shown}` };
  if (outcome === "corrected") return { outcome, words: `Proposed as a Correction in the Thread: ${shown}` };
  return { outcome, words: answers.join("\n\n") || (outcome === "empty" ? TEAMS_EMPTY : "") };
}

/** Whether an answer leaves nothing more to do with the card. */
async function finished(d: Delivery, outcome: RouteOutcome): Promise<boolean> {
  if (outcome === "recorded") return !d.combined || Boolean((await combinedAsItStands(d.workspace_id, d.id, () => "another way"))?.allAnswered);
  // A comment on an approval leaves its Approve button to use.
  if (outcome === "replied" || outcome === "corrected") return !(await openApproval(d));
  return outcome === "closed";
}

/** A number field's text, which has a point for its decimal mark whatever the Workspace writes, in the Workspace's
 * Number Style, so it is read as the number that was typed. */
async function inStyle(workspaceId: string, value: string): Promise<string> {
  if (!/^-?\d+\.\d+$/.test(value)) return value;
  return value.replace(".", NUMBER_STYLE_MARKS[await numberStyleOf(workspaceId)].decimal);
}

/** What one pressed button does, once it is known to be taken. */
async function act(request: TeamsRequest, d: Delivery, event: Extract<TeamsEvent, { kind: "card" }>, effects: SubmissionEffects): Promise<void> {
  if (event.verb === "stop") {
    if (!OPT_OUT_KINDS.includes(d.kind)) return;
    const { data: added, error } = await db().from("teams_opt_outs").upsert({ workspace_id: d.workspace_id, person_id: d.recipient_id }, { onConflict: "workspace_id,person_id", ignoreDuplicates: true }).select("person_id");
    if (error) throw new Error("The stop could not be saved.");
    if (added?.length) await tellOwnersOfStop(d.workspace_id, d.recipient_id, "teams");
    return say(request, d, event, TEAMS_STOPPED);
  }
  if (event.verb === "approve") {
    if (d.kind !== "task" || !d.action_id) return;
    // The same path as in Ziffr, which checks the person is this approval's approver and it is still open.
    try {
      await approve(d.workspace_id, d.action_id, d.recipient_id, { type: "teams" });
    } catch {
      return say(request, d, event, TEAMS_APPROVAL_DONE);
    }
    await db().from("deliveries").update({ status: "answered" }).eq("id", d.id).eq("workspace_id", d.workspace_id);
    return close(request, d, event, "Approved.");
  }
  // Only the field the card had is read: a number for one figure, words for anything else.
  const reply = d.kind === "prompt" && !d.combined ? await inStyle(d.workspace_id, event.value) : event.text.trim();
  if (!reply) return say(request, d, event, TEAMS_EMPTY);
  const { outcome, words } = await route(d, event, reply, effects);
  if (!words) return;
  return (await finished(d, outcome)) ? close(request, d, event, words) : say(request, d, event, words);
}

/** A button on a card. It names the Delivery and the action only, and is taken only from the account that Delivery went
 * to, within 30 days and 20 times. Anything else gets no answer. */
export async function takeTeamsCard(request: TeamsRequest, event: Extract<TeamsEvent, { kind: "card" }>, activityKey: string, effects: SubmissionEffects = submissionEffects): Promise<void> {
  const { data, error } = await db().from("deliveries").select(COLUMNS).eq("id", event.deliveryId).eq("connector", "teams").eq("mail_state", "sent").maybeSingle();
  if (error) throw new Error("The Teams message could not be read.");
  const d = data as Delivery | null;
  // A button on a card ends a waiting change like any message (a press is never a typed yes).
  await cancelWaitingTeams(event, "");
  // A Blocked User changes nothing and is not answered (spec 0066).
  if (!d || !(await itsOwn(d, event)) || (await personBlockedIn(d.recipient_id, d.workspace_id))) return;
  if (!(await turn(activityKey, d.id))) return;
  if (await tooOld(d)) return say(request, d, event, TEAMS_TOO_OLD);
  try {
    await act(request, d, event, effects);
  } catch (e) {
    await say(request, d, event, TEAMS_NOT_TAKEN).catch(() => {});
    throw e;
  }
}

/** The Prompt a typed number answers: the only one open for the people this account is linked to, across their
 * Workspaces, with its sent Teams Delivery. Null when there is none, several, or no such Delivery. */
async function onlyOpen(links: TeamsLink[]): Promise<{ delivery: Delivery; metricId: number; period: string } | null> {
  const people = [...new Set(links.map((l) => l.person_id))];
  const { data: open, error } = await db().from("prompts").select("id, workspace_id, submitter_id, metric_id, period_start").in("submitter_id", people).is("answered_at", null).limit(2);
  if (error) throw new Error("The open requests could not be read.");
  const p = open?.length === 1 ? open[0] : null;
  if (!p || !links.some((l) => l.workspace_id === p.workspace_id && l.person_id === p.submitter_id)) return null;
  const { data: d, error: unread } = await db().from("deliveries").select(COLUMNS).eq("workspace_id", p.workspace_id).eq("recipient_id", p.submitter_id).eq("prompt_id", p.id)
    .eq("connector", "teams").eq("kind", "prompt").eq("mail_state", "sent").order("id", { ascending: false }).limit(1).maybeSingle();
  if (unread) throw new Error("The Teams message could not be read.");
  return d ? { delivery: d as Delivery, metricId: p.metric_id as number, period: p.period_start as string } : null;
}

/** The Workspace, Metric and period an answer is about, as the person reads them. */
async function about(ws: string, metricId: number, period: string): Promise<string> {
  const [{ data: w }, { data: rows }] = await Promise.all([
    db().from("workspaces").select("name").eq("id", ws).maybeSingle(),
    db().from("metrics").select("id, name, period").eq("workspace_id", ws).eq("id", metricId),
  ]);
  const [metric] = await openRows("metrics", ws, (rows ?? []) as { id: number; name: string; period: Period }[]);
  const when = metric ? periodLabel(period, metric.period, await yearStartFor(ws, metric.period)) : period;
  return [w?.name, metric?.name, when].filter(Boolean).join(", ");
}

/** Anything typed to the bot that is no command. An account nobody is linked to, and a greeting or call for help, get
 * an explanation. A plain number is taken as the answer when exactly one request is
 * open for the person, and the answer names the Workspace, Metric and period. Anything else from a linked account is a
 * value sent unasked where a Workspace takes one; otherwise the account is asked to use the card. */
export async function takeTeamsTyped(request: TeamsRequest, event: Extract<TeamsEvent, { kind: "typed" }>, activityKey: string, effects: SubmissionEffects = submissionEffects): Promise<void> {
  const links = await teamsLinksOf(event);
  // Every typed message ends a waiting change first (a yes alone keeps it), whichever path answers it below.
  await cancelWaitingTeams(event, event.text);
  // An account nobody is linked to is told only what to do about that.
  if (!links.length) return explainTeamsToStranger(request, event, activityKey, event.text);
  // A message right after the person's own Channel Test is its reply (spec 0129; a Teams chat has no threads): thanked once, read no further.
  // Only the accounts proven as for any capture (tenant, account and chat as linked now, not blocked): sendersOf.
  for (const a of await teamsSendersOf(links, event)) {
    const l = { workspace_id: a.workspaceId, person_id: a.personId };
    if (!(await takeChannelTestReply({ workspaceId: l.workspace_id, personId: l.person_id, channel: "teams" }))) continue;
    const destination = `${event.tenantId}:${event.userId}`;
    if (!(await heldBack(l.workspace_id, "teams", { recipientId: l.person_id, destination })) && !(await sendingHeldBack(l.workspace_id, l.person_id))) {
      await sendTeams(request, event.conversationId, teamsWords(await channelTestThanks(l.workspace_id))).catch(() => undefined);
    }
    return;
  }
  // /workspace (or the word): which Workspace the next value goes to, for an account linked in several (spec 0112).
  // The router (chat-router.ts) decides the order for every chat app: a command, a greeting, then what Quick add takes.
  const routed = routeWords("teams", event.text, false);
  if (routed.step === 2 && routed.command === "workspace" && (await takeWorkspaceCommandTeams(request, event, links, activityKey, routed.argument))) return;
  // Before capture: a greeting is no value, and is answered with what the app does (teams-explain.ts).
  if (routed.step === 2 && (routed.command === "greeting" || routed.command === "help")) return explainTeamsToPerson(request, event, activityKey, links);
  // Own words without a single digit hold no value: they are no value, so the router answers them (a question, a shape,
  // the fixed reply) where a Workspace takes words unasked, and else they are said not to be understood.
  if (event.own && !/\p{Nd}/u.test(event.text)) {
    if (await takeUnaskedTeams(request, event, links, activityKey, effects)) return;
    return hint(request, event, activityKey, links, TEAMS_NOT_UNDERSTOOD);
  }
  const found = PLAIN_NUMBER.test(event.text) ? await onlyOpen(links) : null;
  if (!found || !(await itsOwn(found.delivery, event)) || (await personBlockedIn(found.delivery.recipient_id, found.delivery.workspace_id))) {
    if (await takeUnaskedTeams(request, event, links, activityKey, effects)) return;
    return hint(request, event, activityKey, links);
  }
  const d = found.delivery;
  if (!(await turn(activityKey, d.id))) return;
  if (await tooOld(d)) return say(request, d, event, TEAMS_TOO_OLD);
  const name = await about(d.workspace_id, found.metricId, found.period);
  const { outcome, words } = await route(d, event, event.text, effects);
  if (!words) return;
  const answer = `${name}\n${words}`;
  if (await finished(d, outcome)) await replaceTeamsCard(d.workspace_id, d, answer, request.serviceUrl);
  await say(request, d, event, answer);
}

/** Tells a linked account why nothing was taken (to use the card, unless told otherwise), at most ten times a minute, and only while one of its Workspaces sends. */
async function hint(request: TeamsRequest, from: TeamsFrom, activityKey: string, links: TeamsLink[], words: string = TEAMS_TYPED_HINT): Promise<void> {
  if (await teamsToldEnough(activityKey, from)) return;
  for (const l of links) {
    if ((await teamsTenantOf(l.workspace_id)) !== from.tenantId) continue;
    if ((await wayClosed(l.workspace_id, "teams", l.person_id as string)) || (await sendingHeldBack(l.workspace_id, l.person_id))) continue;
    return sendTeams(request, from.conversationId, teamsWords(words));
  }
}
