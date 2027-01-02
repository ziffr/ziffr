// Deliveries (GLOSSARY: Delivery, Delivery Preference, Prompt): which Connection a message goes through, and what it
// says. Every Delivery belongs to the Workspace of what it is about, and is recorded in the Outbox. Email ones are
// also sent once mail is set up (spec 0004, mail.ts), Slack ones once the workspace connects Slack (spec 0007,
// slack-send.ts); WhatsApp ones once it connects its own number (whatsapp-send.ts); tickets are still simulated.
import { HIDDEN_CORRECTION, questionWithoutFigure } from "./access";
import { cellValueHidden } from "./cell-sight";
import { belowOfCell } from "./hierarchy-lead-hook";
import { getOrdinaryMetrics } from "./workspace-data";
import { CHECK_IN_QUESTION, scaleOf, stepsInWords } from "./rating-scale";
import type { Actor } from "./actor";
import { featureAccess } from "./feature-access";
import { feedIdsAmong, isFedMetric } from "./feed-people";
import { nameHider } from "./hide-names";
import { peopleToHide } from "./submissions";
import { randomBytes } from "node:crypto";
import { db } from "./db";
import { isPracticeWorkspace, practiceFor } from "./practice";
import { numberIsIn } from "./period-still-asked";
import { DEMO_WORKSPACE_ID } from "./team";
import { SELF_ACTIONS_PER_WAY_PER_WINDOW, SELF_NOT_SENT } from "./test-message-words";
import { insertSealed, openNames, openOne, openRows } from "./sealed-columns";
import { firstName } from "./metric-list-words";
import { CONNECTORS, PREFERENCE_KIND, choosable, type ConnectorId, type DeliveryKind } from "./connectors/index";
import { FORM_LINK, inboundEnabled, initialMailState } from "./mail";
import { appendedLink, unlinked, mailName } from "./mail-links";
import { viaOf } from "./plain-words";
import { initialDeliveryState, sendQueuedNow } from "./outbound";
import { holdFor } from "./quiet-hours";
import { planPrompt, reachOf, stoppedWays } from "./prompt-reach";
import { ownRows } from "./own-ways";
import { slackSends } from "./slack-send";
import { telegramSends } from "./telegram-send";
import { teamsSends } from "./teams-send";
import { whatsAppSends } from "./whatsapp-send";
import { FALLBACK_WAYS, NOT_SENT, notSentReason } from "./prompt-route";
import { offeredWays, teamsOffered } from "./teams-api";
import { settingsInEffect, type Settings } from "./settings-in-effect";
import { slackEscape } from "./connectors/slack";
import type { Period, Profile, SourceId } from "./types";
import { CURRENT_PERIOD, periodLabel, periodStart } from "./periods";
import { yearStartFor } from "./fiscal-year";
import { announceNewAction } from "./action-state";
import { checklistAbout } from "./checklist-about";
import { withAddMyNumbers } from "./internal/add-my-numbers";
import { RESUME_LINK, RESUME_REF } from "./internal/delivery-send";
import { FROM_APP, type ChangeSource } from "./webhook-events";
import { announceJourney } from "./webhook-announce";
import { workspaceToday } from "./workspace-clock";

/** A path in Ziffr as a link that works outside it (in an email): ZIFFR_SITE_URL in front, when it is set. */
export const linkTo = (path: string) => `${(process.env.ZIFFR_SITE_URL ?? "").replace(/\/+$/, "")}${path}`;

/** Whether a reply to a message by this Connector comes back into Ziffr. Real email does once inbound mail is set up
 * (spec 0004, ticket #73); until then a sent email says to answer in Ziffr, so no reply is lost. */
const repliesReturn = (via: ConnectorId, workspaceId: string, settings: Settings) => via !== "email" || initialMailState(via, workspaceId, settings) === "outbox" || inboundEnabled(settings);

/** The ticket, email thread or chat a whole Action lives in on the other side. */
export const refFor = (actionId: number) => `ZIF-${actionId}`;

/** Where this person gets this kind of message: the same place as earlier messages about this Action, else their preference, else the team's. */
export async function connectorFor(ws: string, recipientId: string, kind: DeliveryKind, actionId: number | null): Promise<ConnectorId> {
  // A Practice Workspace has one place for everything: the Inbox, shown as email (spec 0129).
  if (await isPracticeWorkspace(ws)) return "email";
  if (actionId && PREFERENCE_KIND[kind] === "update") {
    const { data: earlier } = await db().from("deliveries").select("connector").eq("action_id", actionId).eq("recipient_id", recipientId).order("id").limit(1);
    // An earlier ticket sent nothing, so what follows it goes where the person is reached now. The demo keeps its examples.
    if (earlier?.[0] && (ws === DEMO_WORKSPACE_ID || choosable(earlier[0].connector))) return earlier[0].connector as ConnectorId;
  }
  return (await waysFor(ws, recipientId, kind))[0];
}

/** The ways this person gets this kind of message, in their order: their choice for this Workspace if they made one
 * here, else their account-wide choice (it applies in every Workspace they are in, existing and future), else the team's,
 * else email. Only Prompts go by more than one (GLOSSARY: Delivery Preference); every other kind has one way. An
 * account-wide way this Workspace cannot send by, or that does not reach the person here, is skipped, so the message
 * goes by the next choice and is not lost (never by a channel they have no working link for). */
export async function waysFor(ws: string, recipientId: string, kind: DeliveryKind): Promise<ConnectorId[]> {
  if (await isPracticeWorkspace(ws)) return ["email"];
  const pk = PREFERENCE_KIND[kind];
  const [{ override, account }, { data: teams }] = await Promise.all([
    ownRows(ws, recipientId, [pk]),
    db().from("delivery_preferences").select("connector").eq("kind", pk).is("user_id", null).eq("workspace_id", ws).order("position"),
  ]);
  // A stored ticket system choice counts as not set (it never sent anything), so the next choice applies and the message
  // is not lost. The demo keeps its own: its Outbox shows ticket examples.
  const counted = (rows: { connector: unknown }[] | null) => (rows ?? []).map((r) => r.connector as ConnectorId).filter((c) => ws === DEMO_WORKSPACE_ID || choosable(c));
  let own = override.map((r) => r.connector);
  if (!own.length && account.length) {
    // Where the Workspace has no such channel at all the way is skipped. A Prompt is then planned against what reaches the
    // person (planPrompt); any other kind has one way, so it is checked against what reaches them here, too.
    const wanted = account.map((r) => r.connector);
    const reach = kind === "prompt" ? null : await reachOf(ws, recipientId, true, { slack: wanted.includes("slack"), teams: wanted.includes("teams") });
    const sends = ws === DEMO_WORKSPACE_ID ? null : await sendsOf(ws, wanted);
    own = wanted.filter((c) => (sends ? sends[c] !== false : true) && (reach ? reach[c as keyof typeof reach] !== false : true));
  }
  const list = own.length ? own : counted(teams);
  // Nobody has chosen, and the team has not either: a Prompt goes by every way that reaches the person (prompt-route.ts
  // leaves out what the Metric refuses or what does not reach them), so connecting Slack or Telegram adds it by itself. WhatsApp never does: only a person or the team chooses it.
  return list.length ? list : kind === "prompt" ? offeredWays(FALLBACK_WAYS, await teamsOffered(ws)) : ["email"];
}

/** Whether this Workspace sends by each chat channel at all (email and Tickets are not asked: email always sends). */
async function sendsOf(ws: string, ways: ConnectorId[]): Promise<Partial<Record<ConnectorId, boolean>>> {
  const ask = async (c: ConnectorId): Promise<boolean | undefined> => c === "slack" ? slackSends(ws) : c === "telegram" ? telegramSends(ws) : c === "teams" ? teamsSends(ws) : c === "whatsapp" ? whatsAppSends(ws) : undefined;
  const out: Partial<Record<ConnectorId, boolean>> = {};
  for (const c of new Set(ways)) { const r = await ask(c); if (r !== undefined) out[c] = r; }
  return out;
}

/** One figure a run is about to ask one person for, with everything its message needs, collected so that the run can put
 * several into one (GLOSSARY: Combined Prompt). `routes` are the ways it goes by: for a reminder, the first alone. */
export type Asking = {
  workspaceId: string;
  metric: { id: number; name: string; sources: SourceId[]; added_from_paste?: boolean };
  person: Profile;
  tokenId: number;
  period: string;
  periodWords: string;
  question: string;
  standsInFor: string | null;
  /** The Update Request this ask belongs to (spec 0149): its Prompt never counts as the period having been asked for. */
  updateRequestId?: number;
  senderId: string | null;
  reminder: boolean;
  queue: boolean;
  routes: Awaited<ReturnType<typeof planPrompt>>["routes"];
};

/** Where a reply by this way records the value: the way's own Source, else only the form. */
export const answerSourceFor = (r: Asking["routes"][number]): SourceId => (r.answerHere ? CONNECTORS[r.via].sourceId ?? "web_form" : "web_form");

/** Makes one Delivery. A Prompt, reminder or Alert that will be sent while its recipient is in quiet hours (GLOSSARY:
 * Quiet Hours) is given a `not_before` at their end, so the sending queue holds it until then and never drops it; this is
 * the one place quiet hours are checked. Says whether it is held, so the caller does not send it at once. */
export async function insertDelivery(ws: string, row: { recipient_id: string; kind: string; mail_state: string } & Record<string, unknown>, holdAs: string = row.kind, /** The state it is going to be in, where it is only filled in first. */ intended: string = row.mail_state): Promise<{ id: number | undefined; held: boolean }> {
  const until = intended === "queued" ? await holdFor(ws, row.recipient_id, holdAs) : null;
  const [d] = await insertSealed("deliveries", ws, [until ? { ...row, not_before: until.toISOString() } : row]) as { id: number }[];
  return { id: d?.id, held: until !== null };
}

/** Sends one Delivery about an Action. Nobody gets a message about their own doing. With `queue`, an email is
 * only queued, for the deliveries job to send. */
export async function deliver(input: { kind: DeliveryKind; actionId: number; senderId: string; recipientId: string; text?: string; correction?: number | null; via?: ConnectorId | null; queue?: boolean; source?: ChangeSource; }) {
  // A Task or Question given to someone is also told to the Webhooks, even to oneself: it is in the Workspace either way.
  if (input.kind === "question" || input.kind === "task") await announceNewAction(input.actionId, input.source ?? FROM_APP);
  const { data: found } = await db().from("actions").select("id, kind, question, period_start, due_date, workspace_id, metric_id, workflow_id, purpose, assignee_id").eq("id", input.actionId).single();
  if (!found) return;
  // Nobody gets a message about their own doing, with one exception: a Question or Task the person gives themself, and its
  // reminders, are sent like any other (owner decision 2026-12-22). "Gives themself" is an Action a person made (no purpose)
  // or a Checklist Task; the ones Ziffr makes of one's own doing (Self-check, Approval, escalation) stay unsent, except in
  // one's own Practice Workspace, where asking oneself is how the whole flow is tried. Replies and the rest are never sent.
  const toSelf = input.senderId === input.recipientId;
  if (toSelf) {
    const given = found.purpose === null || found.purpose === "checklist";
    const asked = input.kind === "question" || input.kind === "task" || (input.kind === "reminder" && given);
    if (!asked || (!given && (await practiceFor(found.workspace_id as string)) !== input.recipientId)) return;
  }
  const [a] = await openRows("actions", found.workspace_id, [found]);
  // A question that does not open (changed in the database, or under a destroyed key) is not sent at all.
  if (a.question === null) return;
  const people = await openNames(a.workspace_id, (await db().from("profiles").select("*").in("id", [input.senderId, input.recipientId])).data);
  const named = people?.find((p) => p.id === input.senderId) as Profile | undefined;
  const recipient = people?.find((p) => p.id === input.recipientId) as Profile | undefined;
  if (!named || !recipient) return;
  // A Guest does not see who else is in the Workspace (GLOSSARY: Guest), also not in what is sent to them: the message,
  // as written and kept, reads "Someone" for the sender.
  const { data: member } = await db().from("memberships").select("role").eq("workspace_id", a.workspace_id).eq("user_id", recipient.id).maybeSingle();
  const sender: Profile = member?.role === "guest" ? { ...named, name: "Someone" } : named;
  const via = input.via && (a.workspace_id === DEMO_WORKSPACE_ID || choosable(input.via)) ? input.via : await connectorFor(a.workspace_id, recipient.id, input.kind, a.id);
  const c = CONNECTORS[via];
  // The Metric's name is sealed, so it is read on its own and opened rather than embedded in the Action. A Checklist Task
  // (spec 0045) has no Metric: it is about its Workflow and period, and the message says so where a Metric's name would be.
  let about: { name: string; period: string };
  if (a.metric_id === null) {
    const w = (await checklistAbout(a.workspace_id, [{ workflow_id: a.workflow_id, period_start: a.period_start }]))(a.workflow_id, a.period_start);
    if (!w.workflow) return;
    about = { name: w.workflow.name, period: w.period };
  } else {
    const metric = await openOne("metrics", a.workspace_id, (await db().from("metrics").select("id, name, period").eq("id", a.metric_id).eq("workspace_id", a.workspace_id).maybeSingle()).data) as { name: string; period: Period } | null;
    if (!metric) return;
    about = { name: metric.name, period: periodLabel(a.period_start, metric.period, await yearStartFor(a.workspace_id, metric.period)) };
  }
  // A Hierarchy cell the recipient does not see (spec 0131): the message carries no figure of Ziffr's question or of a Correction.
  let { question } = a;
  let { text, correction } = input;
  if (a.metric_id !== null) {
    const [cell] = await getOrdinaryMetrics(a.workspace_id, { ids: [a.metric_id] });
    if (cell && (await cellValueHidden(a.workspace_id, cell, recipient.id))) {
      question = questionWithoutFigure(a.purpose, question);
      if (correction != null) [text, correction] = [HIDDEN_CORRECTION, null];
    }
  }
  const ref = refFor(a.id);
  const asksToDecide = a.kind === "task" && a.assignee_id === recipient.id && (input.kind === "task" || input.kind === "reminder");
  const { subject, body } = c.render({
    kind: input.kind,
    action: { id: a.id, kind: a.kind, question, ...(input.kind === "reminder" && viaOf(a.question) ? { via: viaOf(a.question)! } : {}), metric: about.name, period: about.period, due: a.due_date },
    sender, recipient, text, correction: correction == null ? null : String(correction),
    // An open Approval's task goes to its Approver with the Approve panel open; the id is the only thing in the path, and opening it acts on nothing.
    link: linkTo(`/actions/${a.id}${a.purpose === "approval" && input.kind === "task" && a.assignee_id === recipient.id ? "?do=approve" : ""}`), ref, repliesReturn: repliesReturn(via, a.workspace_id, await settingsInEffect()),
    approval: a.purpose !== "approval" ? undefined : asksToDecide ? "decide" : "about",
  });
  const row = { connector: via, recipient_id: recipient.id, sender_id: sender.id, kind: input.kind, action_id: a.id, subject, body, external_ref: via === "tickets" ? ref : null };
  // Messages to oneself are limited, so that an assistant or a key cannot flood. One held back is kept in the Outbox with
  // why, never dropped silently.
  const heldBack = toSelf ? await selfHeldBack(a.workspace_id, recipient.id, via) : null;
  if (heldBack) {
    await insertSealed("deliveries", a.workspace_id, [{ ...row, mail_state: "outbox", last_error: heldBack }]);
    return;
  }
  const mail_state = await initialDeliveryState(via, a.workspace_id, recipient.id);
  const d = await insertDelivery(a.workspace_id, { ...row, mail_state });
  // A queued one waits for the deliveries job (sendWaiting): a run that sends many must not wait on the mail server.
  if (!input.queue && !d.held) await sendQueuedNow(d.id, mail_state, via);
}

/** Claims a place under the limit for messages to oneself; null when this one may go, else why it is not sent. */
async function selfHeldBack(ws: string, personId: string, via: ConnectorId): Promise<string | null> {
  if (via !== "email" && via !== "slack" && via !== "telegram" && via !== "teams" && via !== "whatsapp") return SELF_NOT_SENT.way;
  // Loaded here: self-send reads ask-now, which reads this file.
  const { claimSelfSend } = await import("./internal/self-send");
  const claim = await claimSelfSend(ws, personId, via, "", SELF_ACTIONS_PER_WAY_PER_WINDOW).catch(() => null);
  if (claim?.ok) return null;
  if (!claim) return SELF_NOT_SENT.unread;
  return claim.limit === "day" ? SELF_NOT_SENT.day : SELF_NOT_SENT.window;
}

/** What became of a Prompt: the Connector it went through, and whether it left Ziffr (sent), waits to (queued), or
 * stays in the Outbox because that Connector does not really send here (outbox), or failed. */
export type PromptOutcome = { connector: ConnectorId; state: "sent" | "queued" | "outbox" | "failed"; /** Whether it went the way the person chose (else the first way the Metric allows that reaches them). */ chosen: boolean; /** Why it was not sent, when no allowed way reaches them. */ notSent?: string; /** Nothing leaves: the person stopped requests by every way this one would go. */ stopped?: true };

/** Whether the number of a Metric's current period is already in (see numberIsIn): why Ask me now may have asked nothing. */
export async function currentNumberIsIn(metricId: number): Promise<boolean> {
  const { data: m } = await db().from("metrics").select("workspace_id, period").eq("id", metricId).single();
  if (!m) return false;
  const ys = await yearStartFor(m.workspace_id, m.period as Period);
  return numberIsIn(m.workspace_id, metricId, periodStart(await workspaceToday(m.workspace_id), m.period as Period, ys));
}

const TOKEN_COLUMNS = "id, code, metric_id, submitter_id, stand_in_id, stands_in_for, expires_at";

/** The Stand-in Token of `person` for `standsInFor` on a Metric, made or given two more weeks. Throws when it cannot be. */
async function standInToken(metricId: number, person: string, standsInFor: string, expires: string) {
  const extend = () => db().from("tokens").update({ expires_at: expires }).eq("metric_id", metricId).eq("submitter_id", person).eq("stands_in_for", standsInFor).select(TOKEN_COLUMNS).maybeSingle();
  const failed = "The request to the Stand-in could not be sent.";
  const held = await extend();
  if (held.error) throw new Error(failed);
  if (held.data) return held.data;
  const made = await db().from("tokens").insert({ code: `tk-${randomBytes(18).toString("base64url")}`, metric_id: metricId, submitter_id: person, stands_in_for: standsInFor, expires_at: expires }).select(TOKEN_COLUMNS).single();
  if (!made.error) return made.data;
  // Made by another run in the meantime (unique violation): that one is taken.
  const theirs = made.error.code === "23505" ? await extend() : null;
  if (!theirs?.data) throw new Error(failed);
  return theirs.data;
}

/** The first name of whom a Stand-in is asked for, as `recipient` may read it: a Contact who is no member reads "a colleague"
 * (as in a Combined Prompt). Null for a Guest, whose answer is recorded as their own (fill-in-check.ts). */
async function absentName(ws: string, recipient: string, absent: string): Promise<string | null> {
  const [{ data: member }, { data: rows }] = await Promise.all([
    db().from("memberships").select("role").eq("workspace_id", ws).eq("user_id", recipient).maybeSingle(),
    db().from("profiles").select("id, name").eq("id", absent),
  ]);
  if (member?.role === "guest") return null;
  if (!member) return "a colleague";
  const [them] = await openNames(ws, rows);
  return firstName(them?.name) || "a colleague";
}

/** Asks a submitter for a value through their reminder Connection (GLOSSARY: Prompt). Returns false if nobody was asked
 * (no Token, a Feed, a Derived or Archived Metric, or a fed Metric nobody pressed for), else what became of the Prompt, read back after sending.
 * With `queue`, an email is only queued, for the deliveries job to send. */
export async function deliverPrompt(input: { metricId: number; submitterId: string; senderId?: string | null; via?: ConnectorId | null; period?: string; note?: string; /** Ziffr asks `submitterId` in this person's place: the Prompt is a Stand-in's, whatever other Tokens they hold (spec 0046). */ standingInFor?: string; queue?: boolean; /** A reminder goes only by the first of the person's ways, so several ways never ping three times. */ reminder?: boolean; /** Takes the figure to be sent with others of the same run, instead of sending it now (GLOSSARY: Combined Prompt). One no way reaches is still kept as "Not sent" at once. */ into?: (asking: Asking) => void; /** A figure only added to a reminder: when no way reaches the person, nothing is kept or told again. */ quietly?: boolean; /** With `into`: a figure that cannot be combined is not sent by itself; this hears of it instead. */ onlyCombined?: () => void; /** Takes the owner's "was not asked" notice instead of sending it. */ tellNotSent?: (notice: Parameters<typeof deliverNotice>[1]) => unknown; /** The Update Request this ask belongs to (spec 0149). */ updateRequestId?: number; /** A person pressed for this ask (Ask me now, an Update Request). Without it a fed Metric asks nobody. */ requested?: boolean }): Promise<false | PromptOutcome> {
  // A Feed is a program (spec 0012): it is never asked, and its form link must never go out in a message.
  if ((await feedIdsAmong([input.submitterId])).size) return false;
  // Here, before any Stand-in Token is made, so every automatic way to ask meets the one check.
  if (!input.requested && (await isFedMetric(input.metricId, input.standingInFor ?? input.submitterId))) return false;
  const [{ data: metricRow }, { data: person }, { data: tokens, error: unread }] = await Promise.all([
    db().from("metrics").select("id, name, slug, owner_id, period, sources, formula, workspace_id, archived_at, kind, scale, added_from_paste").eq("id", input.metricId).single(),
    // A Contact is reached by the details this workspace keeps for them; a member by their own.
    db().from("profiles").select("*").eq("id", input.submitterId).single().then(async (r) => {
      if (!r.data) return r;
      const { data: m } = await db().from("metrics").select("workspace_id").eq("id", input.metricId).single();
      const { data: found } = m ? await db().from("contacts").select("person_id, email, slack_handle, phone").eq("workspace_id", m.workspace_id).eq("person_id", input.submitterId).maybeSingle() : { data: null };
      if (!found || !m) return r;
      // A Contact's details and name are sealed (spec 0028).
      const [[c], [person]] = await Promise.all([openRows("contacts", m.workspace_id, [found]), openNames(m.workspace_id, [r.data])]);
      return { ...r, data: { ...person, email: c.email ?? "", slack_handle: c.slack_handle ?? "", phone: c.phone } };
    }),
    db().from("tokens").select("id, code, metric_id, submitter_id, stand_in_id, stands_in_for, expires_at").eq("metric_id", input.metricId),
  ]);
  // The person's own Token. A Stand-in gets one of their own, marked as standing in: never the submitter's.
  // Asking a stand-in (re)opens their own Token for 14 days; it lapses as soon as they stop being the stand-in.
  if (unread) throw new Error("The request could not be sent.");
  const expires = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
  // Asked in someone's place: only while they are that person's Stand-in, and by the Stand-in's Token, even when they
  // hold one of their own for the Metric (the answer then records under the right name, spec 0046).
  if (input.standingInFor && !tokens?.some((t) => t.submitter_id === input.standingInFor && t.stand_in_id === input.submitterId && !t.stands_in_for)) return false;
  let token = input.standingInFor ? undefined : tokens?.find((t) => t.submitter_id === input.submitterId && !t.stands_in_for);
  // Whom the Prompt stands in for, remembered on it: the answer is recorded for them, never guessed from the Tokens.
  let promptStandsInFor: string | null = null;
  if (!token) {
    const standsInFor = input.standingInFor ?? tokens?.find((t) => t.stand_in_id === input.submitterId && !t.stands_in_for)?.submitter_id;
    if (!standsInFor) return false;
    promptStandsInFor = standsInFor;
    // One Token a Metric, person and whom they stand in for: their own stays their own, and one for each absent person
    // ends on its own (ticket #3652). A failed write is never passed over: it would read as asked, or as nobody to ask.
    token = await standInToken(input.metricId, input.submitterId, standsInFor, expires);
  }
  if (!token) return false;
  // The Metric's name is sealed (ticket #248).
  const metric = await openOne("metrics", metricRow?.workspace_id ?? "", metricRow);
  // A Derived Metric is computed and an Archived Metric asks for nothing: neither is ever prompted for.
  if (!metric || !person || !token || metric.formula || metric.archived_at) return false;
  const ys = await yearStartFor(metric.workspace_id, metric.period as Period);
  const current = periodStart(await workspaceToday(metric.workspace_id), metric.period as Period, ys);
  const period = input.period ?? current;
  // A number already in (a value, one waiting for Approval too) is never asked for again, by Ask me now, a Combined Prompt or a
  // reminder alike. Only a value counts here: a locked period without one may still be asked for a late value.
  if (await numberIsIn(metric.workspace_id, metric.id, period)) return false;
  const label = period !== current ? `for ${periodLabel(period, metric.period as Period, ys)}` : CURRENT_PERIOD[metric.period as Period];
  // A Rating (Goal check-in) asks how it is going and offers its Steps in order; after a lapse no Prompt is sent for it (it takes no new value).
  const ratingScale = metric.kind === "rating" ? scaleOf(metric.scale) : null;
  if (metric.kind === "rating" && (!ratingScale || (await featureAccess({ workspaceId: metric.workspace_id } as Actor, "goals_ratings")).value === false)) return false;
  // A Prompt in someone's place says for whom, in every message of it (ticket #3652): the first ask, a reminder and an Escalation.
  const absent = promptStandsInFor ? await absentName(metric.workspace_id, person.id, promptStandsInFor) : null;
  const forWhom = absent ? `, for ${absent}` : "";
  const question = ratingScale
    ? `${input.note ? `${input.note} ` : ""}${CHECK_IN_QUESTION} ${metric.name} ${label}${forWhom}: reply with one of ${stepsInWords(ratingScale)}.`
    : `${input.note ? `${input.note} ` : ""}What’s the number for ${metric.name} ${label}${forWhom}?`;
  // The person's chosen ways count only where the Metric accepts answers; else the first way both allow that reaches
  // them (prompt-route.ts). With none, the Prompt waits in the Outbox and the owner is told, never sent elsewhere.
  // An explicit way (ask me now) is one way; the person's list is every way they chose, at once.
  const chosen = input.via && (metric.workspace_id === DEMO_WORKSPACE_ID || choosable(input.via)) ? [input.via] : await waysFor(metric.workspace_id, person.id, "prompt");
  const accepts = offeredWays(metric.sources as SourceId[], await teamsOffered(metric.workspace_id));
  const plan = await planPrompt(metric.workspace_id, person.id, accepts, chosen, true);
  if (!plan.routes.length) return input.quietly ? false : keepNotSent({ metric: { id: metric.id, name: metric.name, slug: metric.slug as string, ownerId: metric.owner_id as string, workspaceId: metric.workspace_id }, person: person as Profile, tokenId: token.id, chosen: chosen[0], question, reason: notSentReason(accepts, plan.mailReplies, plan.reach), tell: input.tellNotSent });
  // A reminder goes only by the first way; the first Prompt, by all of them.
  const routes = input.reminder ? plan.routes.slice(0, 1) : plan.routes;
  const asking: Asking = {
    workspaceId: metric.workspace_id, metric: { id: metric.id, name: metric.name, sources: accepts, added_from_paste: Boolean(metric.added_from_paste) }, person: person as Profile, tokenId: token.id,
    period, periodWords: periodLabel(period, metric.period as Period, ys), question, standsInFor: promptStandsInFor,
    senderId: input.senderId ?? null, reminder: Boolean(input.reminder), queue: Boolean(input.queue), routes, ...(input.updateRequestId ? { updateRequestId: input.updateRequestId } : {}),
  };
  // A way they stopped still gets its message, which the sender holds back with the reason; the answer here says so,
  // so nobody is told a request is on its way.
  const stops = (await stoppedWays(metric.workspace_id, [person.id])).get(person.id);
  const stopped: PromptOutcome = { connector: routes[0].via, chosen: routes[0].chosen, state: "failed", stopped: true };
  // A question with a sum below it goes by itself: a Combined Prompt's words are stored, and the sum never is.
  const alone = input.into ? await belowOfCell({ workspaceId: metric.workspace_id, metricId: metric.id, period }) : null;
  if (alone && input.onlyCombined) {
    input.onlyCombined();
    return false;
  }
  if (input.into && !alone) {
    input.into(asking);
    const open = routes.find((r) => !stops?.has(r.via));
    return open ? { connector: open.via, chosen: open.chosen, state: "queued" } : stopped;
  }
  const promptId = await insertPromptRow(asking);
  let first: PromptOutcome | null = null;
  try {
    for (const route of routes) {
      const state = await sendSingle(asking, promptId, route);
      if (!stops?.has(route.via)) first ??= { connector: route.via, chosen: route.chosen, state };
    }
  } catch (e) {
    // A Prompt no message was made for counts as never asked, so that a later run asks (workflow-engine.ts).
    if (promptId) {
      const { data: made } = await db().from("deliveries").select("id").eq("prompt_id", promptId).limit(1);
      if (made && !made.length) await db().from("prompts").delete().eq("id", promptId);
    }
    throw e;
  }
  return first ?? stopped;
}

/** The Prompt of one figure: one however many ways it goes by, so the first answer on any of them closes it for all
 * (prompt-ways.ts). The question names the Metric, so it is sealed with the Workspace Key (spec 0028). */
export async function insertPromptRow(a: Asking): Promise<number | undefined> {
  const [prompt] = await insertSealed("prompts", a.workspaceId, [{ metric_id: a.metric.id, submitter_id: a.person.id, source: answerSourceFor(a.routes[0]), text: a.question, period_start: a.period, stands_in_for: a.standsInFor, ...(a.updateRequestId ? { update_request_id: a.updateRequestId } : {}) }]) as { id: number }[];
  if (prompt) await announceJourney(a.reminder ? "value.reminded" : "value.asked", a.metric.id, a.period, { source: { type: "workflow" }, personId: a.person.id, once: a.reminder ? undefined : "period" });
  return prompt?.id;
}

/** The message of one figure by one way, made and (unless queued or held) sent. Returns what became of it. */
export async function sendSingle(a: Asking, promptId: number | undefined, route: Asking["routes"][number]): Promise<PromptOutcome["state"]> {
  const via: ConnectorId = route.via;
  const written = CONNECTORS[via].renderPrompt!({ recipient: a.person, metric: a.metric.name, question: a.question, period: a.periodWords, answerHere: route.answerHere, formLink: route.formLink ? FORM_LINK : "" });
  const { subject } = written;
  const body = via === "email" && a.metric.added_from_paste ? await withAddMyNumbers(written.body, a.workspaceId, a.person.id) : written.body;
  const mail_state = await initialDeliveryState(via, a.workspaceId, a.person.id);
  const d = await insertDelivery(a.workspaceId, { connector: via, recipient_id: a.person.id, sender_id: a.senderId, kind: "prompt", prompt_id: promptId ?? null, subject, body, mail_state, form_token_id: a.tokenId, answer_source: answerSourceFor(route) });
  if (!a.queue && !d.held) await sendQueuedNow(d.id, mail_state, via);
  // What really happened is read back: a send that failed leaves the Delivery in another state than it started in.
  const now = d.id && mail_state === "queued" && !a.queue && !d.held ? (await db().from("deliveries").select("mail_state").eq("id", d.id).maybeSingle()).data?.mail_state : mail_state;
  return (now === "sending" ? "queued" : ["sent", "queued", "outbox", "failed"].includes(now) ? now : mail_state) as PromptOutcome["state"];
}

/** A Prompt no allowed way reaches the person with: one Delivery that stays in the Outbox as "Not sent: …" (the reason
 * holds no names: Metric names are sealed), and the Metric's owner told, once until a Prompt goes again. It carries no
 * form link and no Prompt, so nothing can be answered from it; it is tied to the Metric by the person's Token only. */
async function keepNotSent(n: { metric: { id: number; name: string; slug: string; ownerId: string; workspaceId: string }; person: Profile; tokenId: number; chosen: ConnectorId; question: string; reason: string; tell?: (notice: Parameters<typeof deliverNotice>[1]) => unknown }): Promise<PromptOutcome> {
  const ws = n.metric.workspaceId;
  const connector: ConnectorId = CONNECTORS[n.chosen].renderPrompt ? n.chosen : "email";
  const { data: last } = await db().from("deliveries").select("last_error").eq("workspace_id", ws).eq("recipient_id", n.person.id).eq("kind", "prompt").eq("form_token_id", n.tokenId).order("id", { ascending: false }).limit(1);
  const told = String(last?.[0]?.last_error ?? "").startsWith(NOT_SENT);
  await insertSealed("deliveries", ws, [{ connector, recipient_id: n.person.id, sender_id: null, kind: "prompt", prompt_id: null, subject: `${n.metric.name}: not sent`, body: n.question, mail_state: "outbox", form_token_id: n.tokenId, last_error: n.reason }]);
  const tell = n.tell ?? ((notice: Parameters<typeof deliverNotice>[1]) => deliverNotice(ws, notice));
  if (!told) await tell({ recipientId: n.metric.ownerId, senderId: null, subject: `${mailName(n.person.name)} was not asked for ${n.metric.name}`, text: `${mailName(n.person.name)} was not asked for ${n.metric.name}, and the request waits in the Outbox. ${n.reason}`, link: `/metrics/${n.metric.slug}` });
  return { connector, chosen: false, state: "outbox", notSent: n.reason };
}

/** A plain notice through someone's Connector, not about a question or task (e.g. an access request). A null sender
 * is Ziffr itself, such as when an automatic Snapshot is ready to write up. */
export async function deliverNotice(ws: string, input: { recipientId: string; senderId: string | null; subject: string; text: string; /** Null for a message with nothing to open. */ link: string | null; via?: ConnectorId; /** Waits for the recipient's Quiet Hours to end, as a reminder does. */ quiet?: boolean; /** Marks what kind of notice it is (the external reference). */ ref?: string; /** Sent by the deliveries job, not while the caller waits. */ queue?: boolean; /** Set only by Show me, after it took a slot of the limit for messages to oneself: a made-up person's notice to the person of their own Practice Workspace. */ shownInPractice?: true }) {
  // Not to oneself; only Show me, in the person's own Practice Workspace, may (owner decision 2026-12-21; practice.ts still guards the send).
  if (input.senderId !== null && input.recipientId === input.senderId && !(input.shownInPractice && (await practiceFor(ws)) === input.recipientId)) return;
  await deliverPlain(ws, "notice", input);
}

/** An Upload Reminder's or a Late Notice's message (GLOSSARY: Upload Reminder, Late Notice). It goes as a reminder, so every sender holds it back from
 * someone who stopped reminders and gives it the stop link or button, and it names its Metrics as a Figures Message does,
 * so sight of each is asked again as it leaves. It has no Action and no Prompt. Queued, and waits for Quiet Hours. */
export async function deliverUploadReminder(ws: string, input: { recipientId: string; via: ConnectorId; subject: string; text: string; link: string; metricIds: number[]; /** What kind of notice it is (the external reference). */ ref?: string }): Promise<void> {
  await deliverPlain(ws, "reminder", { ...input, senderId: null, quiet: true, queue: true, figuresMetrics: input.metricIds });
}

/** A Figures Message to someone in the Workspace (spec 0134, section 6): a notice from the sender through the recipient's
 * Delivery Preference, sent at once. The caller has checked, a moment before, that the recipient may see every Metric in it,
 * and writes fixed words. Returns the Delivery's id. */
export async function deliverFigures(ws: string, input: { recipientId: string; senderId: string; subject: string; text: string; /** The Metrics in it, and what the Totals it quotes counted: asked again as it leaves. */ metricIds: number[]; totalRests: unknown }): Promise<number | null> {
  return deliverPlain(ws, "notice", { ...input, link: "/", figuresMetrics: input.metricIds });
}

/** The notice that an Installation Admin ends a trial now (spec 0084 B9): by the person's way and, when that did not leave,
 * by email. It goes beyond the trial's daily message limit, since it is the last message the Workspace can send. Answers
 * whether one of the two left. */
export async function deliverEndingNotice(ws: string, input: { recipientId: string; subject: string; text: string; link: string }): Promise<boolean> {
  const send = async (via?: ConnectorId) => {
    const id = await deliverPlain(ws, "notice", { ...input, senderId: null, via, beyondTrialLimit: true });
    if (!id) return { id, sent: false, connector: null };
    const { data } = await db().from("deliveries").select("mail_state, connector").eq("id", id).maybeSingle();
    return { id, sent: data?.mail_state === "sent", connector: (data?.connector as string | undefined) ?? null };
  };
  const first = await send();
  if (first.sent || first.connector === "email") return first.sent;
  const second = await send("email");
  // Sent by email instead: the first must not leave later as a second copy.
  if (second.sent && first.id) await db().from("deliveries").update({ mail_state: "outbox", last_error: "Sent by email instead." }).eq("id", first.id).eq("mail_state", "queued");
  return second.sent;
}

/** A notice from Ziffr itself by email, whatever the person's Delivery Preference, sent at once when email goes out here
 * (with `queue`, by the deliveries job). Returns the Delivery's id, so the caller can say what became of it. `ref` marks
 * what kind of notice it is (the external reference). */
export async function deliverEmailNotice(ws: string, input: { recipientId: string; subject: string; text: string; link: string | null; ref?: string; queue?: boolean }): Promise<number | null> {
  return deliverPlain(ws, "notice", { ...input, senderId: null, via: "email" });
}

/** An Alert's message (GLOSSARY: Alert) through the person's Connection: the same path as a notice, with its own kind so
 * that nothing can answer it. It has no Action, no Prompt and no reference, and the email carries no reply address
 * (mail.ts), so a reply to it records nothing (reply-routing.ts). Returns the Delivery's id. The caller has checked, a
 * moment before, that the person may still see the Metric; `text` holds nothing of any other Metric. */
export async function deliverAlert(ws: string, input: { recipientId: string; subject: string; text: string; link: string; via?: ConnectorId; metricId: number | null; alertId: number | null; tellWorkflowId?: number; /** A Tell message of arrived values (#3510): its kind, and the moment it may leave at the earliest. */ tellArrivals?: "arrives" | "all_in"; tellNamed?: number[]; notBefore?: Date; /** What a quoted Total counted (restsOfMessage). */ totalRests?: unknown }): Promise<number | null> {
  return deliverPlain(ws, "alert", { ...input, senderId: null, alertMetricId: input.metricId, alertId: input.alertId, tellWorkflowId: input.tellWorkflowId, queue: true });
}

/** A Heads-up's message (GLOSSARY: Heads-up) through the person's Connection, by their Delivery Preference for updates: the same
 * path as an Alert, with its own kind, so nothing can answer it. It is about one or two Metrics, named here so that it is checked
 * again at the moment it leaves: the person must still see ALL of them (internal/delivery-send.ts). The caller has checked, a
 * moment before, that they do, and `text` holds nothing of any Metric the person may not see. Returns the Delivery's id. */
export async function deliverHeadsUp(ws: string, input: { recipientId: string; subject: string; text: string; link: string; metricIds: readonly [number] | readonly [number, number]; key: string; toldId: number }): Promise<number | null> {
  return deliverPlain(ws, "heads_up", { recipientId: input.recipientId, senderId: null, subject: input.subject, text: input.text, link: input.link, headsUpMetrics: input.metricIds, headsUpKey: input.key, headsUpToldId: input.toldId, queue: true });
}

/** A Checklist Item's message (GLOSSARY: Checklist Item; spec 0045) from its Workflow's owner, through the person's
 * Connector: a plain message of its own kind that waits out Quiet Hours and that nothing can answer (no reply address,
 * as for an Alert). `tell_workflow_id` names the Workflow whose "stop telling me" applies to it. `text` is the owner's
 * words and a link; it holds no value and no Metric name. Returns the Delivery's id. */
export async function deliverChecklist(ws: string, input: { recipientId: string; senderId: string; subject: string; text: string; link: string; workflowId: number; /** The dashboard the link opens: checked again when the message leaves. */ dashboardId?: number }): Promise<number | null> {
  return deliverPlain(ws, "checklist", { recipientId: input.recipientId, senderId: input.senderId, subject: input.subject, text: input.text, link: input.link, tellWorkflowId: input.workflowId, snapshotDashboardId: input.dashboardId, queue: true });
}

/** The message that tells a submitter someone entered a value for them (GLOSSARY: Filled-in Value; spec 0046): its own kind,
 * held by Quiet Hours, never answerable. `text` holds the value and, where the recipient may read it, who entered it; it is
 * about one Metric, named here so that it is checked again at the moment it leaves (internal/delivery-send.ts). A Contact
 * has no sign-in: `formTokenId` is their own Token, whose personal form link is put in only as it is sent. */
export async function deliverFilledIn(ws: string, input: { recipientId: string; senderId: string | null; observationId: number; subject: string; text: string; link: string; metricId: number; formTokenId: number | null }): Promise<number | null> {
  return deliverPlain(ws, "filled_in", { recipientId: input.recipientId, senderId: input.senderId, filledInObservationId: input.observationId || undefined, subject: input.subject, text: input.text, link: input.link, alertMetricId: input.metricId, formTokenId: input.formTokenId, queue: true });
}

/** A Test Message (GLOSSARY: Test Message; spec 0052) to the person themself, by the one Connection they test: its own kind, sent at
 * once, held by no Quiet Hours, never answerable (no reply address, no buttons). The recipient is the caller's own person id;
 * `text` is fixed words (test-message.ts), `keep` the reason it cannot go out when Ziffr knows that already. Returns the Delivery's id. */
export async function deliverTest(ws: string, input: { recipientId: string; subject: string; text: string; via: ConnectorId; keep?: string }): Promise<number | null> {
  return deliverPlain(ws, "test", { recipientId: input.recipientId, senderId: null, subject: input.subject, text: input.text, link: "/", via: input.via, keep: input.keep });
}

/** The message that asks someone who stopped requests by email whether they want them again (email-resume.ts), from the
 * Metric's owner: a notice by email only. The link that switches them back on is put in only as it is sent, to the
 * recipient, and is never stored with the Delivery, which its sender reads in the Outbox. */
export async function deliverResumeAsk(ws: string, input: { recipientId: string; senderId: string; subject: string; text: string }): Promise<number | null> {
  return deliverPlain(ws, "notice", { ...input, link: RESUME_LINK, via: "email", ref: RESUME_REF });
}

/** A Screen Link (GLOSSARY: Screen Link; spec 0055) to the person themself: a notice by email only, sent at once. The
 * recipient is the caller's own person id; `text` is fixed words and `link` a path of the fixed list (desktop-screens.ts). */
export async function deliverScreenLink(ws: string, input: { recipientId: string; subject: string; text: string; link: string; keep?: string }): Promise<number | null> {
  return deliverPlain(ws, "notice", { ...input, senderId: null, via: "email" });
}

/** The words of a plain message and its link, which comes last: a path in Ziffr, or FORM_LINK for a Contact, whose own
 * personal form link is put in only as it is sent and so is never stored. With no link, the words alone. */
export function plainBody(via: ConnectorId, text: string, link: string | null): string {
  // A message holds people's and things' names: on Slack they are escaped, so none can become a link or a mention.
  const words = via === "slack" ? slackEscape(text) : text;
  // An email's button is read from the last line (mail-links.ts, appendedLink): where Ziffr adds no link, words that
  // would pass for one there are broken.
  if (link === null) return appendedLink(words, [linkTo("")]) ? unlinked(words) : words;
  if (link === FORM_LINK) return `${words}\nOpen your form: ${FORM_LINK}`;
  // As the form link: put in only as it is sent (email-resume.ts), so nobody but the recipient ever reads it.
  if (link === RESUME_LINK) return `${words}\nOpen: ${RESUME_LINK}`;
  if (via === "slack") return `${words}\n<${linkTo(link)}|Open in Ziffr>`;
  return `${words}\n${CONNECTORS[via].label === "Ticket system" ? "Ziffr" : "Open"}: ${linkTo(link)}`;
}

/** One plain message of a kind that is not about an Action: a notice, an Alert, a Heads-up, a Checklist Item, a Filled-in Value or a Test Message. */
async function deliverPlain(ws: string, kind: "reminder" | "notice" | "alert" | "heads_up" | "checklist" | "filled_in" | "test", input: { keep?: string; recipientId: string; senderId: string | null; subject: string; text: string; link: string | null; via?: ConnectorId; quiet?: boolean; alertMetricId?: number | null; alertId?: number | null; tellWorkflowId?: number; tellArrivals?: "arrives" | "all_in"; tellNamed?: number[]; notBefore?: Date; snapshotDashboardId?: number; totalRests?: unknown; figuresMetrics?: number[]; queue?: boolean; ref?: string; headsUpMetrics?: readonly number[]; headsUpKey?: string; headsUpToldId?: number; formTokenId?: number | null; filledInObservationId?: number; /** Takes its slot in the trial's daily message limit before the limit is asked (deliverEndingNotice). */ beyondTrialLimit?: boolean }): Promise<number | null> {
  const via = input.via ?? await connectorFor(ws, input.recipientId, "reply", null);
  // A Guest does not see who else is in the Workspace: a notice's text names no one else to them.
  const { data: member } = await db().from("memberships").select("role").eq("workspace_id", ws).eq("user_id", input.recipientId).maybeSingle();
  if (member?.role === "guest") {
    const hide = nameHider((await peopleToHide(ws)).filter((p) => p.id !== input.recipientId));
    input = { ...input, subject: hide(input.subject), text: hide(input.text) };
  }
  // `keep`: Ziffr already knows this one cannot go out, so it stays in the Outbox with that reason (a Test Message to a way not set up).
  const mail_state = input.keep ? "outbox" : await initialDeliveryState(via, ws, input.recipientId);
  const d = await insertDelivery(ws, {
    last_error: input.keep ?? null, external_ref: input.ref ?? null,
    connector: via, recipient_id: input.recipientId, sender_id: input.senderId, kind,
    subject: input.subject, body: plainBody(via, input.text, input.link), mail_state, form_token_id: input.formTokenId ?? null, filled_in_observation_id: input.filledInObservationId ?? null, alert_metric_id: input.alertMetricId ?? null, alert_id: input.alertId ?? null, tell_workflow_id: input.tellWorkflowId ?? null, ...(input.tellArrivals ? { tell_arrivals: input.tellArrivals, tell_named: input.tellNamed ?? null } : {}), ...(input.notBefore ? { not_before: input.notBefore.toISOString() } : {}), snapshot_dashboard_id: input.snapshotDashboardId ?? null,
    total_rests: input.totalRests ?? null,
    ...(input.figuresMetrics ? { figures_metrics: input.figuresMetrics } : {}),
    heads_up_metric_a: input.headsUpMetrics?.[0] ?? null, heads_up_metric_b: input.headsUpMetrics?.[1] ?? null, heads_up_key: input.headsUpKey ?? null, heads_up_told_id: input.headsUpToldId ?? null,
  }, input.quiet ? "reminder" : kind);
  // An Alert is only queued, for the deliveries job to send: the value that caused it must not wait on the mail server.
  // The Connector's claim_trial_send answers "ok" for a Delivery that already has its slot.
  if (input.beyondTrialLimit && d.id && mail_state === "queued") await db().from("trial_sends").insert({ delivery_id: d.id, workspace_id: ws });
  if (!input.queue && !d.held) await sendQueuedNow(d.id, mail_state, via);
  return d.id ?? null;
}
