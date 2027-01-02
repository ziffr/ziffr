// Steps every Connection's send of a Delivery shares (GLOSSARY: Delivery, Connection): email (mail.ts), Slack
// (slack-send.ts), Teams (teams-send.ts) and Telegram (telegram-send.ts). Internal to the core: these check no Actor and no claim, so only a
// sender that has read the queued Delivery itself, and claimed it before it adds the link, calls them. The app never
// imports from core/internal (.github/scripts/app-db-access.mjs).
import { composeTellArrivals } from "../tell-arrivals";
import { createHash, randomBytes } from "node:crypto";
import { mayReadMessage } from "../total-views";
import { restsOnTotal } from "../totals";
import { db } from "../db";
import { openRows } from "../sealed-columns";
import { ARCHIVED_BEFORE_SENT } from "../archived-metrics";
import { numberIsIn } from "../period-still-asked";
import { visibleDashboards, visibleMetricIds } from "../access";
import { getMetrics } from "../workspace-data";
import { anyHeld, mayTellOfOffered, readServedOffer } from "../offered-served";
import { approvalsStand } from "../approval-digest";
import { composeAtSend, withCombinedLink } from "./combined-delivery";
import { sendingLimit } from "../sending-limit";
import { withBelow } from "../hierarchy-lead-hook";
import { slackEscape } from "../connectors/slack";
import { lateNoticeStands } from "../expected-feeds";

/** Stands in a Prompt's stored text for the recipient's personal form link, which is added only when it is sent. */
export const FORM_LINK = "[your personal form link]";

/** The queued Delivery of a chat Connector that this send is about, its sealed words opened; null where it is no longer queued
 * or has used up its attempts. Only the columns a chat send needs. */
export async function queuedChatDelivery(id: number, connector: "slack" | "telegram" | "teams" | "whatsapp", maxAttempts: number) {
  const { data: found } = await db().from("deliveries").select("id, workspace_id, recipient_id, kind, action_id, body, attempts, created_at, form_token_id, prompt_id, alert_id, alert_metric_id, heads_up_metric_a, heads_up_metric_b, heads_up_key, heads_up_told_id, tell_workflow_id, snapshot_dashboard_id, sender_id, filled_in_observation_id, total_rests, combined, tell_arrivals, figures_metrics")
    .eq("id", id).eq("connector", connector).eq("mail_state", "queued").lt("attempts", maxAttempts).maybeSingle();
  if (!found) return null;
  const [d] = await openRows("deliveries", found.workspace_id, [found]);
  return d;
}

/** The start of every chat send: the queued Delivery and the attempts allowed, or `done`, the answer when there is nothing
 * to send ("skipped": no longer queued) or what never goes out was marked failed for good. */
export async function startChatSend(id: number, connector: "slack" | "telegram" | "teams" | "whatsapp"): Promise<{ done: "skipped" | "failed" } | { d: NonNullable<Awaited<ReturnType<typeof queuedChatDelivery>>>; maxAttempts: number }> {
  const maxAttempts = await sendingLimit("sendAttempts");
  const d = await queuedChatDelivery(id, connector, maxAttempts);
  if (!d) return { done: "skipped" as const };
  const gone = await neverGoesOut(id, d);
  return gone ? { done: "failed" } : { d, maxAttempts };
}

/** What never goes out, whatever the limits, marks the queued Delivery failed for good and answers "failed": words that do
 * not open (changed in the database, or under a destroyed key) never go out, not even as "null", and nothing goes out for
 * an Archived Metric, also when it was archived after this was queued. Null where nothing stands in the way. */
export async function neverGoesOut(id: number, d: { body: string | null } & Parameters<typeof archivedMetricHolds>[0]) {
  if (d.body === null) return failForGood(id, "Its text cannot be read any more.");
  const archived = await archivedMetricHolds(d);
  return archived ? failForGood(id, archived) : null;
}

/** Marks a queued Delivery failed for good: what never goes out, whatever the limits. One no longer queued stays as it is. */
export async function failForGood(id: number, why: string) {
  await db().from("deliveries").update({ mail_state: "failed", last_error: why }).eq("id", id).eq("mail_state", "queued");
  return "failed" as const;
}

/** A Delivery's text with the recipient's personal form link put in where FORM_LINK stands, only as it is sent, so the
 * body the Outbox shows its sender never holds the link. Without the token, the link is the site's front page. A
 * Combined Prompt gets the link to its combined form instead. */
export async function withFormLink(body: string, d: { id: number; workspace_id: string; form_token_id: number | null; combined?: boolean | null }, siteUrl: string) {
  if (d.combined) return withCombinedLink(body, d, siteUrl);
  if (!body.includes(FORM_LINK)) return body;
  const { data: token } = d.form_token_id ? await db().from("tokens").select("code").eq("id", d.form_token_id).eq("workspace_id", d.workspace_id).maybeSingle() : { data: null };
  const site = siteUrl.replace(/\/+$/, "");
  return body.split(FORM_LINK).join(token ? `${site}/submit/${token.code}` : `${site}/`);
}


/** Marks, as its external reference, the notice that asks whether someone wants requests by email again. */
export const RESUME_REF = "email_resume";
/** Stands in that notice's stored text for the link that switches them back on, which is made only as it is sent. */
export const RESUME_LINK = "[the link only they get]";
/** How long that link works. */
export const RESUME_DAYS = 7;
/** Why that notice does not go out once there is nothing to ask, or its address is not the one they stopped from. */
export const RESUME_NOT_SENT = "Not sent: they get these emails again, or their address changed.";

/** A link's secret or a mailbox as it is kept: its SHA-256, so the database never holds the thing itself. */
export const hashed = (value: string) => createHash("sha256").update(value).digest("hex");

/** Whether someone who stopped requests by email may be asked at the mailbox with this mark: they are still stopped,
 * and it is the mailbox they stopped from. With no mark kept (a stop made before marks), only a member, whose address
 * they proved at sign-in, never a Contact, whose address someone typed. */
export async function mayAskToResume(ws: string, personId: string, mark: string): Promise<boolean> {
  const { data: stop } = await db().from("email_opt_outs").select("address_hash").eq("workspace_id", ws).eq("person_id", personId).maybeSingle();
  if (!stop) return false;
  if (stop.address_hash) return stop.address_hash === mark;
  const { data: contact, error } = await db().from("contacts").select("person_id").eq("workspace_id", ws).eq("person_id", personId).maybeSingle();
  return !error && !contact;
}

/** The notice's text with a new link put where RESUME_LINK stands, only as it is sent: its hash, its end and the mailbox
 * it goes to are kept with the stop, and a link made before stops working. Null when the stop is gone meanwhile. */
export async function withResumeLink(body: string, d: { workspace_id: string; recipient_id: string }, mark: string, siteUrl: string): Promise<string | null> {
  const secret = randomBytes(32).toString("base64url");
  const { data } = await db().from("email_opt_outs").update({ resume_hash: hashed(secret), resume_until: new Date(Date.now() + RESUME_DAYS * 86_400_000).toISOString(), address_hash: mark })
    .eq("workspace_id", d.workspace_id).eq("person_id", d.recipient_id).select("person_id");
  return data?.length ? body.split(RESUME_LINK).join(`${siteUrl.replace(/\/+$/, "")}/api/unsubscribe/again/${secret}`) : null;
}

/** Why a Delivery of an already answered Prompt is not sent. */
export const PROMPT_ANSWERED = "Not sent: the request was answered another way first.";
/** Why a Delivery of a Prompt is not sent when its number came in some other way (a Feed's, say) after it was queued. */
export const NUMBER_ALREADY_IN = "Not sent: the number is already in.";

/** What a Delivery is about, as far as its Metric goes. */
type AboutMetric = { id: number; alert_id?: number | null; workspace_id: string; kind: string; recipient_id?: string; alert_metric_id?: number | null; heads_up_metric_a?: number | null; heads_up_metric_b?: number | null; heads_up_key?: string | null; heads_up_told_id?: number | null; tell_workflow_id?: number | null; snapshot_dashboard_id?: number | null; prompt_id?: number | null; form_token_id?: number | null; action_id?: number | null; sender_id?: string | null; filled_in_observation_id?: number | null; total_rests?: unknown; /** A Figures Message: the Metrics in it. */ figures_metrics?: number[] | null; /** A Combined Prompt, with the words read from the row: they are written anew as it leaves. */ combined?: boolean | null; /** A message of "a value arrives" or "all values are in": written anew as it leaves. */ tell_arrivals?: string | null; subject?: unknown; body?: unknown };

/** Why a message of a Workflow's (a Tell or a Checklist Item) must not go out: its recipient said "stop telling me" after it was queued. Null otherwise. */
async function toldStop(d: AboutMetric): Promise<string | null> {
  if (!d.tell_workflow_id || !d.recipient_id) return null;
  const { data: stopped } = await db().from("tell_stops").select("person_id").eq("workflow_id", d.tell_workflow_id).eq("person_id", d.recipient_id).eq("workspace_id", d.workspace_id).maybeSingle();
  return stopped ? "Not sent: the person asked not to be told by this Workflow." : null;
}

/** Whether a queued message of an Alert on an Offered Metric may still leave: its Alert is still there, running, in this
 * Workspace, for this recipient and this Metric, neither the source nor this Workspace is held back (closed or still being
 * imported), and the Offer is still served to them as a member who is no Guest. A "not in" message also stays once the
 * period's value is served. Anything else (an Alert deleted since, a Metric of another Workspace with no such Alert, a
 * failed read) is "no": fails closed. */
async function offeredAlertStands(d: AboutMetric & { alert_id?: number | null }): Promise<boolean> {
  if (!d.alert_id || !d.alert_metric_id || !d.recipient_id) return false;
  const { data } = await db().from("alerts").select("source_workspace_id, kind, fired_period").eq("id", d.alert_id).eq("workspace_id", d.workspace_id).eq("person_id", d.recipient_id).eq("metric_id", d.alert_metric_id).not("source_workspace_id", "is", null).eq("paused_by_person", false).is("paused", null).maybeSingle();
  if (!data || (await anyHeld([d.workspace_id, data.source_workspace_id as string]))) return false;
  const read = await readServedOffer(d.workspace_id, d.recipient_id, d.alert_metric_id);
  if (read.state !== "served") return false;
  return data.kind !== "missing_after_due" || !read.offered.series.some((p) => p.period === data.fired_period);
}

/** Whether a queued Figures Message (spec 0134) may still leave: its recipient is still in the Workspace and sees every
 * Metric in it, none is archived or gone, and a Total closed meanwhile still tells nothing they may not see. */
async function figuresStand(d: AboutMetric): Promise<boolean> {
  const ws = d.workspace_id;
  const who = d.recipient_id;
  if (!who || !d.figures_metrics?.length) return false;
  const { data: member } = await db().from("memberships").select("user_id").eq("workspace_id", ws).eq("user_id", who).maybeSingle();
  if (!member) return false;
  const metrics = await getMetrics(ws);
  const sight = await visibleMetricIds(ws, who, metrics);
  return d.figures_metrics.every((id) => {
    const m = metrics.find((x) => x.id === Number(id));
    return !!m && !m.archived_at && sight.has(m.id) && mayReadMessage(metrics, m, d.total_rests, (x) => sight.has(x));
  });
}

/** Puts what is below a Hierarchy cell into its Prompt's words, on the row the sender holds only: never stored, so the
 * Outbox never shows it, and checked for this recipient at the moment the message leaves (rule 3). */
async function addBelow(d: AboutMetric) {
  if ((d.kind !== "prompt" && d.kind !== "reminder") || !d.prompt_id || !d.recipient_id || typeof d.body !== "string") return;
  const [{ data: p }, { data: way }] = await Promise.all([
    db().from("prompts").select("metric_id, period_start").eq("id", d.prompt_id).eq("workspace_id", d.workspace_id).maybeSingle(),
    db().from("deliveries").select("connector").eq("id", d.id).eq("workspace_id", d.workspace_id).maybeSingle(),
  ]);
  if (!p || !way) return;
  d.body = await withBelow(d.body, { workspaceId: d.workspace_id, personId: d.recipient_id, metricId: p.metric_id as number, period: p.period_start as string, escape: way.connector === "slack" ? slackEscape : undefined });
}

/** Why a Delivery must not go out because its Metric is archived (GLOSSARY: Archived Metric), or null. Checked when it
 * is sent, not only when it was queued: a Prompt checked just before the archive and queued just after, or one put
 * back in the queue after a stopped send, would otherwise still ask. Prompts by their Prompt or form link, task
 * reminders and Escalations by their task; other messages about a Metric (a question someone asks) still go. */
export async function archivedMetricHolds(d: AboutMetric): Promise<string | null> {
  // A Combined Prompt (spec 0064) says only what is still open and allowed at this moment: its words are written now.
  if (d.combined) return composeAtSend(d);
  // "A value arrives" and "all values are in" (#3510): the same, from what the recipient may see now, stops included.
  if (d.tell_arrivals) return composeTellArrivals(d);
  if (d.figures_metrics) {
    if (!(await figuresStand(d))) return "Not sent.";
    // A late notice (GLOSSARY: Late Notice) also asks again whether it is still wanted and the number still missing.
    return d.kind !== "reminder" || (await lateNoticeStands(d.workspace_id, d.id, d.recipient_id!, Number(d.figures_metrics[0]))) ? null : "Not sent.";
  }
  // The question to the lead of an upper Hierarchy item says what is below (spec 0131), to those who may see it.
  await addBelow(d);
  const ws = d.workspace_id;
  // A Checklist Item's message (spec 0045) stops when the person said "stop telling me" after it was queued; it names no Metric.
  if (d.kind === "checklist") {
    // Nor does it leave for someone who has left the Workspace since it was queued.
    if (!d.recipient_id || !(await db().from("memberships").select("user_id").eq("workspace_id", ws).eq("user_id", d.recipient_id).maybeSingle()).data) return "Not sent: the person is no longer in the Workspace.";
    // Every such message names its Workflow; the name is gone (set null) once the Workflow is deleted, and then nothing of it leaves.
    if (d.tell_workflow_id === null) return "Not sent: the Workflow was deleted.";
    // A Send Snapshot message (spec 0045) leaves only while its recipient may still open the dashboard it links to: asked
    // again here, when it is sent, not only when it was queued (rule 3).
    if (d.snapshot_dashboard_id && !(await visibleDashboards(ws, d.recipient_id)).some((x) => x.id === d.snapshot_dashboard_id)) return "Not sent.";
    return toldStop(d);
  }
  // The message that a value was entered for someone (GLOSSARY: Filled-in Value; spec 0046) leaves only while its recipient
  // still holds their own Token for the Metric, still sees it (a Contact has no sign-in and no Shares: the Token is
  // theirs) and it is in use: asked again here, when it is sent, as it was when it was queued (AGENTS.md rule 3).
  // The message that lists an Approver's values leaves only while every line still stands for its person (spec 0080 ticket 16).
  if (d.kind === "approvals") return d.recipient_id && (await approvalsStand(ws, d.id, d.recipient_id)) ? null : "Not sent.";
  if (d.kind === "filled_in") {
    if (!d.alert_metric_id || !d.recipient_id) return "Not sent.";
    const metrics = await getMetrics(ws);
    const m = metrics.find((x) => x.id === d.alert_metric_id);
    if (!m || m.archived_at) return "Not sent.";
    const [{ data: token }, { data: member }] = await Promise.all([
      db().from("tokens").select("id").eq("workspace_id", ws).eq("metric_id", m.id).eq("submitter_id", d.recipient_id).is("stands_in_for", null).limit(1),
      db().from("memberships").select("user_id, role").eq("workspace_id", ws).eq("user_id", d.recipient_id).maybeSingle(),
    ]);
    if (!token?.length) return "Not sent.";
    if (member && !(await visibleMetricIds(ws, d.recipient_id, metrics)).has(m.id)) return "Not sent.";
    // It is about a value that still has someone who entered it (the submitter may have replaced it meanwhile), and one that
    // names who entered it does not go to someone who is a Guest by now: a Guest reads no names.
    const { data: obs } = d.filled_in_observation_id ? await db().from("observations").select("entered_by").eq("id", d.filled_in_observation_id).eq("workspace_id", ws).maybeSingle() : { data: null };
    // A forecast is no observation: it stands while this recipient has one that someone else entered.
    const ahead = !d.filled_in_observation_id && d.alert_metric_id && d.recipient_id ? (await db().from("forecasts").select("id").eq("workspace_id", ws).eq("metric_id", d.alert_metric_id).eq("submitter_id", d.recipient_id).not("entered_by", "is", null).limit(1)).data : null;
    if (!obs?.entered_by && !ahead?.length) return "Not sent.";
    if (d.sender_id && (member as { role?: string } | null)?.role === "guest") return "Not sent.";
    return null;
  }
  // An Alert message (GLOSSARY: Alert) leaves only while its recipient may still see its Metric and it is in use: asked
  // again here, when it is sent, not only when it was queued (AGENTS.md rule 3). The words say nothing about which.
  if (d.kind === "alert" && d.alert_metric_id) {
    const metrics = await getMetrics(ws);
    const m = metrics.find((x) => x.id === d.alert_metric_id);
    // Not a Metric of this Workspace: only an Alert on an Offered Metric may name one (spec 0088 ticket 8). Its Offer, the
    // maker's right, the target's acceptance and the person's membership as a non-Guest are asked again here.
    if (!m && d.alert_metric_id && d.recipient_id) return (await offeredAlertStands(d)) ? toldStop(d) : "Not sent.";
    if (!m || m.archived_at || !d.recipient_id) return "Not sent.";
    const sight = await visibleMetricIds(ws, d.recipient_id, metrics);
    // A Total closed while the message waited tells its numbers to no one who may not see every Metric they counted.
    if (!sight.has(m.id) || !mayReadMessage(metrics, m, d.total_rests, (id) => sight.has(id))) return "Not sent.";
    // A Tell message (GLOSSARY: Tell) also stops when the person said "stop telling me" after it was queued.
    return toldStop(d);
  }
  // A Heads-up message (GLOSSARY: Heads-up) leaves only while its recipient may still see EVERY Metric it is about and none is
  // archived: asked again here, when it is sent (AGENTS.md rule 3). One that names no Metric does not go at all.
  if (d.kind === "heads_up") {
    const about = [d.heads_up_metric_a, d.heads_up_metric_b].filter((id): id is number => typeof id === "number");
    if (!about.length || !d.recipient_id) return "Not sent.";
    const metrics = await getMetrics(ws);
    const seen = await visibleMetricIds(ws, d.recipient_id, metrics);
    // It leaves only while the Heads-up it was made for still stands (its "told" row is open): one that ended while it waited is
    // not sent hours later. A message that does not go gives its place back by itself (a trigger on a failed Delivery).
    const { data: told } = d.heads_up_told_id ? await db().from("heads_up_told").select("id").eq("id", d.heads_up_told_id).eq("workspace_id", ws).eq("person_id", d.recipient_id).is("ended_at", null).maybeSingle() : { data: null };
    if (!told) return "Not sent.";
    // Nor about a Metric that rests on a Total by now: a Heads-up looks back over many periods, so none is sent.
    // A Metric that is not this Workspace's is an Offered Metric: its Offer is asked again instead of sight.
    const own = about.filter((id) => metrics.some((m) => m.id === id));
    if (!own.every((id) => seen.has(id) && metrics.some((m) => m.id === id && !m.archived_at && !m.inputs_withheld && !restsOnTotal(m)))) return "Not sent.";
    if (!(await mayTellOfOffered(ws, d.recipient_id, about.filter((id) => !own.includes(id))))) return "Not sent.";
    // The person's own choices made while it waited: switched off, a Metric muted, or this Heads-up marked Not useful.
    const [{ data: set }, { data: mutes }, { data: no }] = await Promise.all([
      db().from("heads_up_settings").select("show, by_message").eq("workspace_id", ws).eq("person_id", d.recipient_id).maybeSingle(),
      db().from("heads_up_mutes").select("metric_id").eq("workspace_id", ws).eq("person_id", d.recipient_id).in("metric_id", about),
      d.heads_up_key ? db().from("heads_up_dismissed").select("key").eq("workspace_id", ws).eq("person_id", d.recipient_id).eq("key", d.heads_up_key) : Promise.resolve({ data: [] as unknown[] }),
    ]);
    return set?.show && set?.by_message && !mutes?.length && !no?.length ? null : "Not sent.";
  }
  let metricId: number | null = null;
  if (d.kind === "prompt") {
    const [{ data: p }, { data: t }] = await Promise.all([
      d.prompt_id ? db().from("prompts").select("metric_id, answered_at, period_start").eq("id", d.prompt_id).eq("workspace_id", ws).maybeSingle() : Promise.resolve({ data: null }),
      d.form_token_id ? db().from("tokens").select("metric_id").eq("id", d.form_token_id).eq("workspace_id", ws).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    // A Prompt that goes by several ways, answered on one while another waits (quiet hours, a limit, a retry), asks no more
    // (#613): the waiting Delivery is not sent.
    if (p?.answered_at) return PROMPT_ANSWERED;
    // The number came in some other way (a Feed's) after this was queued: it asks for nothing. Kept as "Not sent" with its
    // reason, like an archived Metric's; not a failure of the send.
    if (p?.metric_id && await numberIsIn(ws, p.metric_id as number, p.period_start as string)) return NUMBER_ALREADY_IN;
    metricId = (p?.metric_id ?? t?.metric_id ?? null) as number | null;
  } else if ((d.kind === "reminder" || d.kind === "question") && d.action_id) {
    const { data: a } = await db().from("actions").select("metric_id, kind, purpose").eq("id", d.action_id).eq("workspace_id", ws).maybeSingle();
    // A reminder of a task, or an Escalation; a person's own question about a value is theirs to send.
    if (a && (d.kind === "reminder" || a.purpose === "escalation")) metricId = a.metric_id as number | null;
  }
  if (metricId === null) return null;
  const { data: m } = await db().from("metrics").select("archived_at").eq("id", metricId).eq("workspace_id", ws).maybeSingle();
  return m?.archived_at ? ARCHIVED_BEFORE_SENT : null;
}
