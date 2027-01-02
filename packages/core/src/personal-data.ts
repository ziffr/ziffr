// Download my data (GDPR Art. 15 and 20; GLOSSARY: Personal Data Download): one JSON file with what Ziffr keeps about the
// signed-in person, across every Workspace of this Installation. It covers the places `person_references` names for
// erasing a person (spec 0071); what stays out is said in the file itself.
// Security: only the person themself, never a key, an assistant, the demo or anyone on their behalf (there is no person to
// pass besides the actor). Two rules decide what a line may say:
//  1. Workspace content (names, numbers, words in a Workspace) only as far as they may see it TODAY. Otherwise the line
//     is a date and a fact.
//  2. Nothing about other people: no names, addresses or words of theirs. Messages Ziffr sent carry text only for the
//     kinds Ziffr words itself, with links, addresses and other people's names taken out. One exception to "no words of
//     theirs": a request for a number (a Prompt) may contain a question an Owner wrote, and it is part of that text.
// No secret, hash, token or link is ever selected into the file. It is built in memory and never stored.
import { Forbidden, SCOPE_LABEL, type Scope } from "./actor";
import { readableActions, visibleDashboards, visibleMetricIdsStrict } from "./access";
import { db } from "./db";
import { entryOf } from "./method-picker";
import { personBlockedIn } from "./user-block";
import { recordInstallationEventStrict } from "./installation-admins";
import { openNames, openRows, UNREADABLE_NAME, type OpenedTable } from "./sealed-columns";
import { DEMO_WORKSPACE_ID } from "./team";
import { trialStatus } from "./trial-end";
import { isSealed } from "./workspace-keys";
import { getMetrics } from "./workspace-data";

/** The most downloads one person starts in an hour: a stolen session cannot pull the record again and again. */
export const DATA_DOWNLOADS_PER_HOUR = 3;
/** The most rows of one kind in one place; the file says so where it stops. */
export const DATA_ROWS_PER_KIND = 20_000;
/** The most rows in the whole file, so its size stays bounded however many Workspaces a person has. */
export const DATA_ROWS_IN_ALL = 200_000;
const PAGE = 500;
const AUDIT_KIND = "person.data_downloaded";
const FAILED = "Ziffr could not make your file. Try again.";

/** Who may ask: a signed-in person as themself. They need no Workspace. */
export type Myself = { personId: string; key?: undefined };

/** Too many downloads in the last hour. */
export class DataDownloadLimit extends Error {
  constructor() {
    super(`Your data was downloaded ${DATA_DOWNLOADS_PER_HOUR} times in the last hour. Try again later.`);
    this.name = "DataDownloadLimit";
  }
}

type Row = Record<string, unknown>;
type Out = Record<string, unknown>;
type Query = { order: (column: string) => Query; range: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }> };

const NOT_INCLUDED = [
  { what: "The answers Ask Ziffr gave you", why: "An answer can hold figures of Metrics you may no longer see. You get the date, the chat app, the outcome, your own question and the names of the tools it used." },
  { what: "Passwords, sign-in codes, key secrets and their hashes, form links, one-time links, calendar, spreadsheet and capture addresses, Webhook addresses and secrets", why: "They are secrets. Handing them out would let whoever holds this file act as you." },
  { what: "Names, addresses and messages of other people", why: "They are their personal data, not yours. In messages Ziffr sent you, their names read as [another person]. A request Ziffr sent you may contain a question an Owner wrote; it stays in the text of that request." },
  { what: "Names and numbers of Metrics you cannot see today, and of Workspaces you are no longer in, are closed or have ended", why: "That content belongs to the Workspace. You get the date and what you did." },
  { what: "The text of messages that pass on someone else's words (questions, replies, tasks, decisions, reminders, combined requests, digests)", why: "It holds other people's words. You get the date and the channel, and the subject where you can see what it is about." },
  { what: "The content you own or can see in a Workspace (Metrics, dashboards, decks, Workflows) and the rows of a Breakdown", why: "It belongs to the Workspace. Download values from the Metrics page, or ask the Workspace's Owner for a Workspace Export." },
  { what: "Contact entries other Workspaces made for your address without linking them to your account, invitations you have not accepted, and what you receive from a Release List as a Recipient", why: "They are not part of your account. Ask the Workspace that made them." },
  { what: "The names of the things in your activity", why: "A name there may be another person's. The date and the kind of action are listed." },
  { what: "Short-lived records (message queues, rate limits, unfinished chat conversations), server logs and backups", why: "They expire by themselves and are not kept as a record about you." },
  { what: "The content of the PowerPoint files you uploaded", why: "Each is the file you uploaded. Its name and dates are listed." },
  { what: "Payment details", why: "Ziffr does not store card or bank details." },
];

/** The rows left for the whole file. */
type Budget = { left: number; cut: string[] };

/** Every row of a query, a page at a time, up to the limits; a failed read fails the whole file rather than shorten it. */
async function rows(budget: Budget, what: string, query: () => unknown, order = "id"): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const max = Math.min(DATA_ROWS_PER_KIND, out.length + budget.left);
    const { data, error } = await (query() as Query).order(order).range(from, from + PAGE - 1);
    if (error) throw new Error(FAILED);
    const page = (data ?? []) as Row[];
    const room = max - out.length;
    const taken = page.slice(0, room);
    out.push(...taken);
    budget.left -= taken.length;
    if (page.length > room) {
      if (!budget.cut.includes(what)) budget.cut.push(what);
      return out;
    }
    if (page.length < PAGE) return out;
  }
}

/** The rows with their sealed columns opened; null when the Workspace Key does not open them. */
async function opened(table: OpenedTable, ws: string, list: Row[]): Promise<Row[] | null> {
  return openRows(table, ws, list).catch(() => null);
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Takes out of a text that Ziffr or a mail program put together what is not the person's: links (they can carry codes),
 * addresses other than their own and the names of other people. */
function scrubber(others: string[], own: string[]): (text: unknown) => string | undefined {
  const mine = new Set(own.flatMap((n) => [n, ...n.split(/\s+/)]).map((n) => n.toLowerCase()));
  const names = [...new Set(others.flatMap((n) => [n, ...n.split(/\s+/)]).map((n) => n.trim()).filter((n) => n.length >= 3 && !mine.has(n.toLowerCase())))]
    .sort((a, b) => b.length - a.length);
  const pattern = names.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${names.map(escape).join("|")})(?![\\p{L}\\p{N}])`, "giu") : null;
  return (text) => {
    if (typeof text !== "string" || !text) return undefined;
    let out = text.replace(/\b(?:https?|mailto|tel):\S+/gi, "[link removed]")
      .replace(/[^\s<>()[\],;:"]+@[^\s<>()[\],;:"]+\.[^\s<>()[\],;:"]+/g, (a) => (mine.has(a.toLowerCase()) ? a : "[address removed]"));
    if (pattern) out = out.replace(pattern, "[another person]");
    return out;
  };
}

/** What the person may see in one Workspace today, or null when they may see nothing there. */
async function sightIn(ws: string, personId: string) {
  const [{ data: member, error: unread }, { data: space, error }] = await Promise.all([
    db().from("memberships").select("role, created_at").eq("workspace_id", ws).eq("user_id", personId).maybeSingle(),
    db().from("workspaces").select("name, importing_at, closed_by_admin_at, deleting_at").eq("id", ws).maybeSingle(),
  ]);
  if (unread || error) throw new Error(FAILED);
  if (!member || !space || space.importing_at || space.closed_by_admin_at || space.deleting_at) return null;
  if ((await trialStatus(ws))?.ended) return null;
  // An Organisation Block ends their sight here as a closed Workspace does: their own records stay in the file, but no current name
  // of a Metric, Dashboard or Group they merely see (or were shared after the block). Throws when the block cannot be read.
  if (await personBlockedIn(personId, ws)) return null;
  const metrics = await getMetrics(ws);
  const visible = await visibleMetricIdsStrict(ws, personId, metrics);
  const metricNames = new Map(metrics.filter((m) => visible.has(m.id)).map((m) => [m.id, m.name]));
  const threads = new Set((await readableActions(ws, personId)).map((a) => a.id));
  const dashboards = new Map((await visibleDashboards(ws, personId, undefined, true)).map((d) => [d.id as number, d.name as string]));
  return { name: space.name as string, role: member.role as string, joined: member.created_at as string, metricNames, threads, dashboards };
}

/** The names other people have or had in the person's Workspaces, to be taken out of message texts. */
async function otherNames(personId: string): Promise<Map<string, { others: string[]; complete: boolean }>> {
  const { data, error } = await db().rpc("person_version_names", { p_person: personId });
  if (error) throw new Error(FAILED);
  const places = new Map<string, { person_id: string; name: string }[]>();
  for (const r of (data ?? []) as { workspace_id: string; person_id: string; name: string }[]) {
    if (r.person_id !== personId) places.set(r.workspace_id, [...(places.get(r.workspace_id) ?? []), r]);
  }
  const out = new Map<string, { others: string[]; complete: boolean }>();
  for (const [ws, named] of places) {
    const names = await openNames(ws, named.map((r) => ({ id: r.person_id, name: r.name }))).catch(() => null);
    // A name that does not open cannot be taken out of a text, so no message text is given for that Workspace.
    out.set(ws, { others: (names ?? []).map((p) => p.name), complete: !!names && names.every((p) => p.name !== UNREADABLE_NAME && !isSealed(p.name)) });
  }
  return out;
}

/** Message kinds whose text Ziffr words itself, about the person's own figures. */
const OWN_TEXT_KINDS = new Set(["prompt", "alert", "heads_up", "filled_in", "test"]);

/** The columns of a sent message that the file and the check of what it may say need; the table also holds the sender,
 * reply codes and provider ids, which are never read. */
const DELIVERY_COLUMNS = "id, created_at, connector, kind, subject, body, combined, prompt_id, action_id, filled_in_observation_id, form_token_id, alert_metric_id, heads_up_metric_a, heads_up_metric_b, snapshot_dashboard_id, tell_workflow_id";

/** Everything about one Workspace the person is or was tied to. */
async function workspaceData(budget: Budget, ws: string, personId: string, label: string, names: { others: string[]; complete: boolean }, own: string[]): Promise<Out> {
  const sight = await sightIn(ws, personId);
  const scrub = scrubber(names.others, own);
  const mine = (table: string, column = "person_id", select = "*") => () => db().from(table).select(select).eq("workspace_id", ws).eq(column, personId);
  const either = async (what: string, table: string, a: string, b: string, select = "*") => {
    const first = await rows(budget, what, mine(table, a, select));
    const seen = new Set(first.map((r) => r.id));
    return [...first, ...(await rows(budget, what, mine(table, b, select))).filter((r) => !seen.has(r.id))];
  };
  /** The Metric's name when they see it today, else undefined. */
  const metric = (id: unknown) => (typeof id === "number" ? sight?.metricNames.get(id) : undefined);
  const hidden = (date: unknown, fact: string) => ({ date, fact });

  const values = async (table: "observations" | "observation_history" | "forecasts", at: string, fact: string) => {
    // value_source names a file's value as History does; forecasts have no such field.
    const raw = await either("values", table, "submitter_id", "entered_by", table === "forecasts" ? "*" : "*, value_source");
    const seen = raw.filter((r) => metric(r.metric_id) !== undefined);
    const open = new Map((await opened(table, ws, seen) ?? []).map((r) => [r.id, r]));
    return raw.map((r) => {
      const o = open.get(r.id);
      return o ? { date: r[at], metric: metric(r.metric_id), period: r.period_start, value: o.value, source: r.value_source ?? r.source, yourPart: r.submitter_id === personId ? "submitted by you" : "entered by you for someone else", ...(table === "forecasts" ? { forecast: true, ...(o.note && (r.entered_by ?? r.submitter_id) === personId ? { note: o.note } : {}) } : {}) }
        : hidden(r[at], fact);
    });
  };

  const noteRows = await rows(budget, "notes", mine("value_notes", "author_id"));
  const openNotes = new Map((await opened("value_notes", ws, noteRows.filter((r) => metric(r.metric_id) !== undefined && !r.erased_at)) ?? []).map((r) => [r.id, r]));

  const replyRows = await rows(budget, "replies", mine("thread_messages", "author_id"));
  const askedRows = await rows(budget, "questions", mine("actions", "asker_id"));
  const actionIds = [...new Set(replyRows.map((r) => r.action_id as number))];
  const actionMetric = new Map(askedRows.map((a) => [a.id as number, a.metric_id]));
  for (let i = 0; i < actionIds.length; i += PAGE) {
    const { data, error } = await db().from("actions").select("id, metric_id").eq("workspace_id", ws).in("id", actionIds.slice(i, i + PAGE));
    if (error) throw new Error(FAILED);
    for (const a of data ?? []) actionMetric.set(a.id as number, a.metric_id);
  }
  const readable = (id: unknown) => !!sight?.threads.has(id as number);
  const openReplies = new Map((await opened("thread_messages", ws, replyRows.filter((r) => readable(r.action_id))) ?? []).map((r) => [r.id, r]));
  const openAsked = new Map((await opened("actions", ws, askedRows.filter((r) => readable(r.id))) ?? []).map((r) => [r.id, r]));

  // Messages Ziffr sent them. Which Metrics a message is about decides whether its words may be given.
  const sent = await rows(budget, "messages from Ziffr", mine("deliveries", "recipient_id", DELIVERY_COLUMNS));
  const linked = async (table: "prompts" | "actions" | "observations" | "tokens", ids: unknown[]) => {
    const map = new Map<number, unknown>();
    const wanted = [...new Set(ids.filter((i): i is number => typeof i === "number"))];
    for (let i = 0; i < wanted.length; i += PAGE) {
      const { data, error } = await db().from(table).select("id, metric_id").eq("workspace_id", ws).in("id", wanted.slice(i, i + PAGE));
      if (error) throw new Error(FAILED);
      for (const r of data ?? []) map.set(r.id as number, r.metric_id);
    }
    return map;
  };
  const [byPrompt, byAction, byValue, byForm] = await Promise.all([
    linked("prompts", sent.map((d) => d.prompt_id)), linked("actions", sent.map((d) => d.action_id)),
    linked("observations", sent.map((d) => d.filled_in_observation_id)), linked("tokens", sent.map((d) => d.form_token_id)),
  ]);
  const about = (d: Row) => {
    const ids: unknown[] = [];
    for (const [key, map] of [["prompt_id", byPrompt], ["action_id", byAction], ["filled_in_observation_id", byValue], ["form_token_id", byForm]] as const) {
      if (d[key] !== null) ids.push(map.get(d[key] as number));
    }
    for (const key of ["alert_metric_id", "heads_up_metric_a", "heads_up_metric_b"]) if (d[key] !== null) ids.push(d[key]);
    return ids;
  };
  // Only a message whose every Metric they see today: one that cannot be told (a combined request, a digest) says nothing.
  const maySay = (d: Row) => {
    const ids = about(d);
    return !!sight && names.complete && !d.combined && d.snapshot_dashboard_id === null && d.tell_workflow_id === null && (d.kind === "test" || ids.length > 0) && ids.every((i) => metric(i) !== undefined);
  };
  const openSent = new Map((await opened("deliveries", ws, sent.filter(maySay)) ?? []).map((r) => [r.id, r]));

  const typed = await rows(budget, "messages you sent in", mine("intake_log", "sender_id"));
  const mayShowTyped = (r: Row) => !!sight && names.complete && (r.metric_id === null || metric(r.metric_id) !== undefined);
  const openTyped = new Map((await opened("intake_log", ws, typed.filter(mayShowTyped)) ?? []).map((r) => [r.id, r]));

  const kept = await rows(budget, "kept messages", mine("kept_messages"));
  const openKept = new Map((sight ? await opened("kept_messages", ws, kept) ?? [] : []).map((r) => [r.id, r]));
  const choices = await rows(budget, "remembered choices", mine("remembered_choices"));
  const openChoices = new Map((await opened("remembered_choices", ws, choices.filter((r) => metric(r.metric_id) !== undefined)) ?? []).map((r) => [r.id, r]));

  const alerts = await rows(budget, "alerts", mine("alerts"));
  const openAlerts = new Map((await opened("alerts", ws, alerts.filter((r) => metric(r.metric_id) !== undefined)) ?? []).map((r) => [r.id, r]));

  const contactRows = await rows(budget, "contact entries", mine("contacts"), "person_id");
  const contacts = await opened("contacts", ws, contactRows) ?? [];
  const whatsapp = await opened("whatsapp_links", ws, await rows(budget, "chat connections", mine("whatsapp_links"))) ?? [];
  const slack = await rows(budget, "chat connections", mine("slack_links"), "linked_at");
  const telegram = await rows(budget, "chat connections", mine("telegram_links"), "linked_at");
  const teams = await rows(budget, "chat connections", mine("teams_links"), "linked_at");

  // Own PowerPoints: the name and dates only; the content column is never read here.
  const files = await rows(budget, "PowerPoint files", mine("own_powerpoints", "person_id", "id, name, created_at, updated_at"));
  const openFiles = new Map((sight ? await opened("own_powerpoints", ws, files) ?? [] : []).map((r) => [r.id, r]));

  // Hierarchy Items the person owns and Hierarchies they made (spec 0131): the names only for someone who may see Hierarchies (an Owner or Admin).
  const seesHierarchies = sight?.role === "owner" || sight?.role === "admin";
  const items = await rows(budget, "Hierarchy Items", mine("hierarchy_items", "owner_id", "id, name, created_at"));
  const openItems = new Map((seesHierarchies ? await opened("hierarchy_items", ws, items) ?? [] : []).map((r) => [r.id, r]));
  const itemAccess = await rows(budget, "Item Access", mine("hierarchy_access", "user_id", "id, created_at"));
  const accessGiven = await rows(budget, "Item Access given", mine("hierarchy_access", "created_by", "id, created_at"));
  const numbersMade = await rows(budget, "Hierarchy Numbers", mine("hierarchy_numbers", "created_by", "id, created_at"));
  const rollUpsSet = await rows(budget, "Hierarchy roll-up settings", mine("hierarchy_rollups", "created_by", "number_id, from_period, created_at"), "number_id");
  const trees = await rows(budget, "Hierarchies", mine("hierarchies", "created_by", "id, name, created_at"));
  const openTrees = new Map((seesHierarchies ? await opened("hierarchies", ws, trees) ?? [] : []).map((r) => [r.id, r]));
  // The person's own Spreadsheet Sources: the name they gave each and when; their places are about Metrics and stay with them.
  const sources = await rows(budget, "spreadsheets", mine("spreadsheet_sources", "person_id", "id, name, created_at, last_fetched_at"));
  const openSources = new Map((sight ? await opened("spreadsheet_sources", ws, sources) ?? [] : []).map((r) => [r.id, r]));

  const groupIds = (await rows(budget, "groups", mine("group_members", "user_id"), "group_id")).map((g) => g.group_id as number);
  const groups = sight && groupIds.length ? (await rows(budget, "groups", () => db().from("groups").select("name").eq("workspace_id", ws).in("id", groupIds))).map((g) => g.name) : [];

  // Ask Ziffr (spec 0119, Privacy): the person's own questions still in the log, opened, and the counts of their days. Only their own rows.
  // Earlier answers on the Analyze page: the question, its Metrics and settings only while they see every one of those Metrics today.
  const analysed = await rows(budget, "questions on Analyze", mine("analysis_answers", "user_id", "id, question, metric_ids, slots, settings, asked_at"));
  const analysedWords = (r: Row) => {
    const ids = r.metric_ids as number[];
    if (!ids.every((i) => metric(i) !== undefined)) return hidden(r.asked_at, "You asked a question on Analyze.");
    const slots = Object.fromEntries(Object.entries(r.slots as Record<string, number[]>).map(([k, v]) => [k, v.map(metric).filter(Boolean)]));
    return { date: r.asked_at, question: entryOf(r.question)?.name ?? "One of the Workspace's Analysis Recipes", metrics: ids.map(metric), inputs: { ...slots, ...(r.settings as object) } };
  };

  const askRows = await rows(budget, "questions to Ask Ziffr", mine("ask_log"));
  const openAsk = new Map((sight && names.complete ? await opened("ask_log", ws, askRows) ?? [] : []).map((r) => [r.id, r]));
  // The person's own remembered conversation (spec 0128): the questions only, like the log; the answers may hold figures they can no longer see.
  const memoryRows = await rows(budget, "Ask Ziffr memory", mine("ask_dialog_turns"));
  // When they last said "forget this" in each app: times only.
  const forgottenRows = await rows(budget, "Ask Ziffr forget times", mine("ask_dialog_forgotten"), "app");
  const openMemory = new Map((sight && names.complete ? await opened("ask_dialog_turns", ws, memoryRows) ?? [] : []).map((r) => [r.id, r]));
  const memoryQuestion = (id: unknown) => { try { return scrub((JSON.parse(String(openMemory.get(id)?.words ?? "")) as Record<string, unknown>).question); } catch { return undefined; } };
  const askCounts = await rows(budget, "Ask Ziffr counts", mine("ask_usage_days"), "day");
  const askWords = (id: unknown) => {
    try {
      const w = JSON.parse(String(openAsk.get(id)?.words ?? "")) as Record<string, unknown>;
      // The answer is left out on purpose: it may hold figures of Metrics the person can no longer see.
      return { app: typeof w.app === "string" ? w.app.slice(0, 20) : undefined, question: scrub(w.question), toolsUsed: Array.isArray(w.tools) ? w.tools.filter((t) => typeof t === "string" && /^[a-z_]{1,64}$/.test(t)) : [], outcome: typeof w.outcome === "string" ? w.outcome.slice(0, 40) : undefined };
    } catch { return {}; }
  };

  const list = async (what: string, table: string, order: string, column = "person_id") => rows(budget, what, mine(table, column), order);
  const keys = (await rows(budget, "access keys", mine("access_keys", "created_by", "id, name, kind, scopes, created_at, expires_on, revoked_at, last_used_at, feed_id"))).filter((k) => k.feed_id === null);

  return {
    workspace: sight ? sight.name : label,
    youSeeIt: !!sight,
    ...(sight ? { yourRole: sight.role, joined: sight.joined, yourGroups: groups } : { why: "You are no longer in this Workspace, or it is closed or has ended, or your access to it is paused." }),
    contactDetails: contacts.map((c) => ({ email: c.email, phone: c.phone, slackHandle: c.slack_handle, added: c.created_at })),
    connections: [
      ...slack.map((l) => ({ channel: "Slack", yourSlackId: l.slack_user_id, email: l.email, linked: l.linked_at })),
      ...telegram.map((l) => ({ channel: "Telegram", yourTelegramId: l.telegram_user_id, linked: l.linked_at })),
      ...teams.map((l) => ({ channel: "Teams", yourTeamsId: l.teams_user_id, linked: l.linked_at })),
      ...whatsapp.map((l) => ({ channel: "WhatsApp", yourNumber: l.phone, yourWhatsAppId: l.wa_id, linked: l.linked_at, agreed: l.opted_in_at, lastMessageFromYou: l.last_inbound_at })),
    ],
    preferences: {
      yourFunction: (await list("preferences", "business_functions", "person_id")).map((r) => r.function),
      whereMessagesGo: (await list("preferences", "delivery_preferences", "id", "user_id")).map((r) => ({ for: r.kind, channel: r.connector, order: r.position })),
      quietHours: (await list("preferences", "quiet_hours", "person_id")).map((r) => ({ fromHour: r.from_hour, toHour: r.to_hour, days: r.days, timeZone: r.time_zone })),
      stopped: [
        ...(await list("preferences", "email_opt_outs", "person_id")).map((r) => ({ channel: "email", since: r.opted_out_at })),
        ...(await list("preferences", "slack_opt_outs", "person_id")).map((r) => ({ channel: "Slack", since: r.opted_out_at })),
        ...(await list("preferences", "telegram_opt_outs", "person_id")).map((r) => ({ channel: "Telegram", since: r.opted_out_at })),
        ...(await list("preferences", "teams_opt_outs", "person_id")).map((r) => ({ channel: "Teams", since: r.opted_out_at })),
        ...(await list("preferences", "whatsapp_opt_outs", "person_id")).map((r) => ({ channel: "WhatsApp", since: r.opted_out_at })),
      ],
      yourLimits: (await list("preferences", "person_settable_limits", "person_id")).map((r) => ({ alertMessages: r.alert_messages_per_person, overdueDaysBack: r.overdue_days_back, calendarDaysBack: r.calendar_days_back, calendarDaysAhead: r.calendar_days_ahead })),
      headsUps: (await list("preferences", "heads_up_settings", "person_id")).map((r) => ({ shown: r.show, byMessage: r.by_message })),
      pinnedDashboards: (await list("preferences", "pinned_dashboards", "dashboard_id")).map((r) => sight?.dashboards.get(r.dashboard_id as number)).filter(Boolean),
      pinnedMetrics: (await list("preferences", "pinned_metrics", "metric_id")).map((r) => metric(r.metric_id)).filter(Boolean),
      pinnedMetricViews: (await list("preferences", "pinned_metrics", "metric_id")).filter((r) => r.view && metric(r.metric_id)).map((r) => ({ metric: metric(r.metric_id), showAs: r.view })),
    },
    alerts: alerts.map((r) => (openAlerts.has(r.id) ? { created: r.created_at, metric: metric(r.metric_id), kind: r.kind, level: openAlerts.get(r.id)!.level, delivery: r.delivery } : hidden(r.created_at, "You set up an alert."))),
    values: [...(await values("observations", "created_at", "You submitted a value.")), ...(await values("observation_history", "recorded_at", "You submitted a value that was later changed.")), ...(await values("forecasts", "created_at", "You submitted a forecast."))],
    notesOnValues: noteRows.map((r) => (openNotes.has(r.id) ? { date: r.created_at, metric: metric(r.metric_id), period: r.period_start, text: openNotes.get(r.id)!.words } : hidden(r.created_at, "You wrote a note on a value."))),
    questionsAndTasksYouAsked: askedRows.map((r) => (openAsked.has(r.id) ? { date: r.created_at, kind: r.kind, metric: metric(actionMetric.get(r.id as number)), text: openAsked.get(r.id)!.question, status: r.status } : hidden(r.created_at, `You asked a ${r.kind}.`))),
    yourReplies: replyRows.map((r) => (openReplies.has(r.id) ? { date: r.created_at, metric: metric(actionMetric.get(r.action_id as number)), text: openReplies.get(r.id)!.body } : hidden(r.created_at, "You replied in a Thread."))),
    messagesYouSentIn: typed.map((r) => (openTyped.has(r.id) ? { date: r.at, channel: r.source, from: scrub(openTyped.get(r.id)!.sender), text: scrub(openTyped.get(r.id)!.raw), outcome: r.outcome } : hidden(r.at, "You sent a message in."))),
    keptMessages: kept.map((r) => (openKept.has(r.id) ? { date: r.kept_at, channel: r.way, text: openKept.get(r.id)!.words } : hidden(r.kept_at, "Ziffr kept a message of yours."))),
    rememberedChoices: choices.map((r) => (openChoices.has(r.id) ? { date: r.chosen_at, yourWords: openChoices.get(r.id)!.words, metric: metric(r.metric_id) } : hidden(r.chosen_at, "You chose which Metric a word of yours means."))),
    messagesFromZiffr: sent.map((r) => {
      const o = openSent.get(r.id);
      return { date: r.created_at, channel: r.connector, kind: r.kind, ...(o ? { subject: scrub(o.subject), ...(OWN_TEXT_KINDS.has(r.kind as string) ? { text: scrub(o.body) } : {}) } : {}) };
    }),
    questionsOnAnalyze: analysed.map(analysedWords),
    questionsToAskZiffr: askRows.map((r) => (openAsk.has(r.id) ? { date: r.asked_at, deletedAfter: r.delete_after, ...askWords(r.id) } : hidden(r.asked_at, "You asked Ask Ziffr a question."))),
    askZiffrForgotten: forgottenRows.map((r) => ({ app: r.app, date: r.forgotten_at })),
    askZiffrMemory: memoryRows.map((r) => (openMemory.has(r.id) ? { app: r.app, date: r.created_at, deletedAfter: r.delete_after, question: memoryQuestion(r.id) } : { app: r.app, date: r.created_at, hidden: true })),
    askZiffrCounts: askCounts.map((r) => ({ day: r.day, questions: r.questions, inputTokens: r.input_tokens, outputTokens: r.output_tokens, refusals: r.refusals })),
    hierarchyItemsYouOwn: items.map((i) => ({ ...(openItems.get(i.id)?.name ? { name: openItems.get(i.id)!.name } : {}), since: i.created_at })),
    itemAccessYouHave: itemAccess.map((a) => ({ since: a.created_at })),
    itemAccessYouGave: accessGiven.map((a) => ({ date: a.created_at })),
    hierarchyNumbersYouAdded: numbersMade.map((n) => ({ made: n.created_at })),
    hierarchyRollUpSettingsYouMade: rollUpsSet.map((r) => ({ from: r.from_period, made: r.created_at })),
    hierarchiesYouMade: trees.map((h) => ({ ...(openTrees.get(h.id)?.name ? { name: openTrees.get(h.id)!.name } : {}), made: h.created_at })),
    powerPointFiles: files.map((f) => ({ ...(openFiles.get(f.id)?.name ? { name: openFiles.get(f.id)!.name } : {}), uploaded: f.created_at, replaced: f.updated_at })),
    accessKeys: keys.map((k) => ({ ...(sight ? { name: k.name, may: ((k.scopes ?? []) as Scope[]).map((s) => SCOPE_LABEL[s] ?? s) } : {}), kind: k.kind, created: k.created_at, expires: k.expires_on, revoked: k.revoked_at, lastUsed: k.last_used_at })),
    personalWebhooks: (await rows(budget, "personal webhooks", mine("webhooks", "owner_id", "id, name, created_at, disabled_at"))).map((w) => ({ ...(sight ? { name: w.name } : {}), created: w.created_at, switchedOff: w.disabled_at })),
    calendarLinks: (await rows(budget, "calendar links", mine("calendar_links", "person_id", "id, created_at, last_fetched_at"))).map((c) => ({ created: c.created_at, lastRead: c.last_fetched_at })),
    spreadsheetLinks: (await rows(budget, "spreadsheet links", mine("spreadsheet_links", "person_id", "id, name, created_at, last_read_at"))).map((l) => ({ ...(sight ? { name: l.name } : {}), created: l.created_at, lastRead: l.last_read_at })),
    spreadsheetSources: sources.map((r) => ({ ...(openSources.get(r.id)?.name ? { name: openSources.get(r.id)!.name } : {}), created: r.created_at, lastFetched: r.last_fetched_at })),
    captureAddresses: (await rows(budget, "capture addresses", mine("capture_addresses", "person_id", "id, created_at"))).map((c) => ({ created: c.created_at })),
    accessRequests: (await list("requests", "access_requests", "id", "requester_id")).map((r) => ({ date: r.created_at, for: r.object_type, status: r.status })),
    joinRequests: (await list("requests", "join_requests", "id")).map((r) => ({ date: r.created_at, status: r.status })),
    yourActivity: (await rows(budget, "activity", mine("audit_events", "actor_id", "id, at, kind, object_type, access_key_id"))).map((e) => ({ date: e.at, action: e.kind, on: e.object_type, ...(e.access_key_id !== null ? { through: "a key or assistant of yours" } : {}) })),
  };
}

/**
 * Who may ask for their own data, or a file of their own settings (Personal Data Download, Person Move): a signed-in
 * person as themself, never a key, a Contact, a Feed, a made-up or Deleted person or the demo's people. Answers the person's profile row.
 */
export async function assertOwnAccount(me: Myself, options: { now?: Date } = {}): Promise<{ personId: string; who: Row; now: Date }> {
  const personId = String(me?.personId ?? "");
  if (!personId || personId.length > 64 || (me as { key?: unknown }).key || (me as { viaKey?: unknown }).viaKey) throw new Forbidden("Only you can download your data.");
  const { data: who, error } = await db().from("profiles").select("name, email, phone, slack_handle, color, appearance, developer_tools, auth_user_id, made_up_in, erased_at").eq("id", personId).maybeSingle();
  if (error) throw new Error(FAILED);
  const { data: demo, error: unread } = await db().from("memberships").select("user_id").eq("user_id", personId).eq("workspace_id", DEMO_WORKSPACE_ID).maybeSingle();
  if (unread) throw new Error(FAILED);
  // Only someone who signs in: never a Contact, a Feed, a made-up or a Deleted person, and never the demo's people.
  if (!who || !who.auth_user_id || who.made_up_in || who.erased_at || demo) throw new Forbidden("Only you can download your data.");
  const now = options.now ?? new Date();
  return { personId, who: who as Row, now };
}

/**
 * The person's own data as one JSON text. Checks who asks, records in the Installation's audit
 * that it happened (never what was in it), counts it against the hourly limit and only then reads.
 */
export async function downloadMyData(me: Myself, options: { now?: Date } = {}): Promise<{ filename: string; json: string }> {
  const { personId, who, now } = await assertOwnAccount(me, options);
  // Recorded before it is counted, so requests that arrive together count each other.
  await recordInstallationEventStrict(personId, AUDIT_KIND, personId);
  const { count, error: uncounted } = await db().from("installation_audit_events").select("id", { count: "exact", head: true })
    .eq("actor_id", personId).eq("kind", AUDIT_KIND).gte("at", new Date(now.getTime() - 3_600_000).toISOString());
  if (uncounted || count === null) throw new Error(FAILED);
  if (count > DATA_DOWNLOADS_PER_HOUR) throw new DataDownloadLimit();

  const budget: Budget = { left: DATA_ROWS_IN_ALL, cut: [] };
  const { data: auth } = await db().auth.admin.getUserById(who.auth_user_id as string);
  const user = auth?.user;
  const own = [who.name as string, ...(who.email ? [who.email as string] : []), ...(user?.email ? [user.email] : [])];

  const { data: places, error: unplaced } = await db().rpc("person_workspaces", { p_person: personId });
  if (unplaced) throw new Error(FAILED);
  const names = await otherNames(personId);
  const workspaces: Out[] = [];
  let former = 0;
  for (const ws of (places ?? []) as string[]) {
    if (ws === DEMO_WORKSPACE_ID) continue;
    const data = await workspaceData(budget, ws, personId, `Former Workspace ${former + 1}`, names.get(ws) ?? { others: [], complete: true }, own);
    if (!data.youSeeIt) former++;
    workspaces.push(data);
  }

  const mine = (table: string, column: string, select = "*") => () => db().from(table).select(select).eq(column, personId);
  const assistants = await rows(budget, "assistants", mine("assistant_connections", "person_id"), "created_at");
  const clientIds = [...new Set(assistants.map((a) => a.oauth_client_id as string))];
  const clients = clientIds.length ? await rows(budget, "assistants", () => db().from("oauth_clients").select("id, name").in("id", clientIds)) : [];
  const clientName = new Map(clients.map((c) => [c.id, c.name]));

  const file = {
    about: {
      file: "Your Ziffr data",
      made: now.toISOString(),
      holds: "What this Ziffr keeps about you, across every Workspace on it, as far as you may see it today.",
      notIncluded: NOT_INCLUDED,
    },
    you: {
      name: who.name, email: who.email, phone: who.phone, slackHandle: who.slack_handle, colour: who.color, appearance: who.appearance, developerTools: who.developer_tools === true,
      signIn: user ? { email: user.email, created: user.created_at, lastSignIn: user.last_sign_in_at, ways: user.app_metadata?.providers ?? [] } : null,
      // Their account-wide Delivery Preferences (no Workspace); the Workspace ones are listed under each Workspace.
      whereMessagesGoEverywhere: (await rows(budget, "preferences", () => db().from("delivery_preferences").select("kind, connector, position").eq("user_id", personId).is("workspace_id", null), "position")).map((r) => ({ for: r.kind, channel: r.connector, order: r.position })),
      installationAdmin: (await rows(budget, "admin", mine("installation_admins", "person_id"), "person_id")).length > 0,
      awayDates: (await rows(budget, "away dates", mine("away", "user_id"), "starts")).map((a) => ({ from: a.starts, to: a.ends })),
      usageDigestStopped: (await rows(budget, "preferences", mine("usage_digest_opt_outs", "person_id"), "person_id")).map((r) => r.opted_out_at),
      favouriteStarterKits: (await rows(budget, "preferences", () => db().from("kit_favourites").select("kit_id").eq("person_id", personId), "kit_id")).map((r) => r.kit_id),
      accountDeletionAsked: (await rows(budget, "account deletion", mine("account_deletions", "person_id"), "person_id")).length > 0,
    },
    connectedAssistants: assistants.map((a) => ({ name: clientName.get(a.oauth_client_id as string) ?? "An assistant", connected: a.created_at, expires: a.expires_on, ended: a.revoked_at })),
    feedbackYouSent: (await rows(budget, "feedback", mine("feedback", "person_id"), "created_at")).map((f) => ({ date: f.created_at, kind: f.kind, text: f.words, page: f.route, status: f.status })),
    workspaces,
    installationActivity: (await rows(budget, "installation activity", mine("installation_audit_events", "actor_id", "id, at, kind, network_address"))).map((e) => ({ date: e.at, action: e.kind, fromAddress: e.network_address })),
    // What an Installation Admin did about this account: the date and the kind, never who.
    doneToYourAccount: (await rows(budget, "installation activity", () => db().from("installation_audit_events").select("id, at, kind").eq("subject", personId).neq("actor_id", personId))).map((e) => ({ date: e.at, action: e.kind })),
  };
  const full = budget.cut.length ? { ...file, about: { ...file.about, cutShort: `There was more than one file holds, so these stop early: ${budget.cut.join(", ")}. Ask whoever runs this Ziffr for the rest.` } } : file;
  // Nothing still sealed leaves, whatever a read above missed.
  const json = JSON.stringify(full, (_k, v) => (typeof v === "string" && isSealed(v) ? "[could not be opened]" : v), 2);
  return { filename: `ziffr-my-data-${now.toISOString().slice(0, 10)}.json`, json };
}
