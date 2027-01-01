// What the web app's pages read (spec 0001: one core). Every loader takes the Actor first, reads one Workspace only,
// and returns only what that person may see; pages render it and query nothing themselves.
import { cellValueHidden } from "./cell-sight";
import { arrivalsNaming } from "./tell-arrivals";
import { metricRow } from "./workspace-data";
import { checkInSteps, scaleOf } from "./rating-scale";
import { featureAccess } from "./feature-access";
import { withoutAllowedRange } from "./outsider-cut";
import { analysesPlanOf } from "./analyses-plan";
import { choosable } from "./connectors/index";
import { track } from "./analytics";
import { mayReadMessage } from "./total-views";
import { withoutUnseenInputs } from "./formula";
import { refuseNewWorkspaceInDemoOnly } from "./demo-only";
import { withoutChecklistWords } from "./checklist";
import { withoutSnapshotAudience } from "./send-snapshot";
import { checklistAbout } from "./checklist-about";
import { openWorkflowRows } from "./workflow-rows";
import { guestWorkflowIds } from "./period-timeline";
import { feedIdsAmong } from "./feed-people";
import { db } from "./db";
import { ownWays } from "./own-ways";
import { withoutRound } from "./approval-takers";
import { openNames, openOne, openRows } from "./sealed-columns";
import { Forbidden, type Actor } from "./actor";
import { forecastApprovalThreads, readableActions, provisionalFor, systemTextFor, threadReader, getGroups, visibleDashboards, visibleDecks, visibleMetricIds, withoutHeldFigures, type DashboardAccess, HIDDEN_CORRECTION } from "./access";
import { readRecipe, recipeMetricIds, isKeptNow } from "./pinned-analysis";
import { LAST_NOTE_MAX } from "./value-notes";
import { firstSentence } from "./goal-tile";
import { isPast, noteEntries, noteThreads } from "./value-note-store";
import { getObservation, getSeriesOf, heldPeriods, getOrdinaryMetrics, getMetrics } from "./workspace-data";
import { afterAdding, lateApplyOf, lateBeforeAdding, lateRuleChanged, latestOfPeriod, type LateApply, lateBeforeWords, lateFollowUp } from "./late-values";
import { choiceOf } from "./metric-choices";
import { peopleIn, peopleToHide } from "./submissions";
import { assertSeesMetrics } from "./sharing";
import { DEMO_WORKSPACE_ID } from "./team";
import { madeBySeed } from "./demo-seeded-rows";
import { mayManageWebhooks } from "./webhooks";
import { normalizeMetric } from "./metric-row";
import { tokenValid } from "./tokens";
import { workingPeriod } from "./workflow-rules";
import { STARTER_THEME } from "./standard-themes";
import { assertInstallationAdmin, type InstallationActor } from "./installation-admins";
import { workspaceLook } from "./workspace-look";
import { publicLook } from "./brand-logo";
import { assertMayStart, createTrialWorkspace, trialSettingsInEffect, type WorkspaceWrite } from "./trials";
import { countTrialStarted } from "./trial-count";
import { organisationHasPaidPlan, settlePaidPlanOfWorkspace } from "./paid-plan";
import { assertMayOwnDefault } from "./workspace-limits";
import { stripOutsideContent, widgetWithoutOutside } from "./deck-content";
import { isDescribed } from "./deck-form";
import { snapshotAccess } from "./snapshots";
import { nameHider } from "./hide-names";
import type { Action, Metric, Period, Point, ThreadMessage, Token, Widget } from "./types";
import { periodLabel, periodStart } from "./periods";
import { askedPeriods } from "./asked-periods";
import { standingInWords } from "./stand-in-words";
import { noteFieldsOn } from "./form-submit";
import { yearStartFor, yearStartOf } from "./fiscal-year";
import { numberStyleOf } from "./workspace-settings";
import { ensureWorkspaceKey, isSealed } from "./workspace-keys";
import { resolveTagWidgets } from "./tag-widgets";
import { personBlockedIn } from "./user-block";
import { workspaceToday } from "./workspace-clock";
import { checkChosenOrganisation } from "./new-workspace-placement";
import { organisationOfNewWorkspace, withWorkspaceRoom } from "./workspace-allowance";
import { assertPeopleRoom, PEOPLE_ALLOWANCE_CODE } from "./people-allowance";
import { refuseNewWorkspaceInShowcaseOnly } from "./showcase-switch";
import { withoutLineage } from "./lineage-strip";

const inDemo = (actor: Actor) => actor.workspaceId === DEMO_WORKSPACE_ID;
const isAdmin = async (actor: Actor) => actor.role === "owner" || actor.role === "admin";

/** The latest 80 Deliveries the person may be shown, taken per person first (their own, those they sent, those about a
 * thread), so other people's messages, such as Alerts, can never push theirs out of the 80; in the demo, anyone's. */
async function recentDeliveries(actor: Actor) {
  const columns = "id, connector, recipient_id, sender_id, kind, action_id, prompt_id, answer_source, tell_arrivals, alert_metric_id, heads_up_metric_a, heads_up_metric_b, figures_metrics, total_rests, subject, body, external_ref, status, created_at, mail_state, last_error, actions(kind, status), prompts(source, answered_at, answered_source, submitter_id, metric_id, stands_in_for)";
  const base = () => db().from("deliveries").select(columns).eq("workspace_id", actor.workspaceId).order("id", { ascending: false }).limit(80);
  if (inDemo(actor)) return base();
  const [mine, sent, threads] = await Promise.all([base().eq("recipient_id", actor.personId), base().eq("sender_id", actor.personId), base().not("action_id", "is", null)]);
  const rows = new Map<number, NonNullable<typeof mine.data>[number]>();
  for (const r of [...(mine.data ?? []), ...(sent.data ?? []), ...(threads.data ?? [])]) rows.set(r.id as number, r);
  return { data: [...rows.values()].sort((a, b) => (b.id as number) - (a.id as number)).slice(0, 80) };
}

/** What a Guest was written is shown them without the other people's names: a Prompt's subject and text carry its
 * sender's, and a Guest does not see who else is in the Workspace (peopleFor, ticket #560). */
async function withoutOthersNames<T extends { subject?: unknown; body?: unknown }>(actor: Actor, rows: T[]): Promise<T[]> {
  if (actor.role !== "guest" || !rows.length) return rows;
  const hide = nameHider((await peopleToHide(actor.workspaceId)).filter((p) => p.id !== actor.personId));
  const hidden = (v: unknown) => (typeof v === "string" ? hide(v) : v);
  return rows.map((r) => ({ ...r, subject: hidden(r.subject), body: hidden(r.body) }));
}

/** The Connections page: preferences, the Deliveries the person may read, and the Token codes that are theirs. */
export async function connectorsView(actor: Actor) {
  const ws = actor.workspaceId;
  const [{ data: prefs }, { data: deliveries }, { data: tokens }, readable] = await Promise.all([
    db().from("delivery_preferences").select("user_id, kind, connector, position").eq("workspace_id", ws).order("position"),
    // Named columns only: a Delivery's reply token answers as its recipient, and its Message-ID is for the provider's
    // logs; neither may reach a browser.
    recentDeliveries(actor),
    db().from("tokens").select("code, metric_id, submitter_id, stands_in_for").eq("workspace_id", ws),
    readableActions(ws, actor.personId),
  ]);
  const can = new Set(readable.map((a) => a.id));
  // Deliveries about a thread the person may not read stay hidden; prompts and notices are private to their sender
  // and recipient, except in the demo, where anyone plays them.
  const opened = await openRows("deliveries", ws, deliveries);
  // An Alert message (GLOSSARY: Alert) about a Metric the person can no longer see disappears from the Outbox too:
  // its subject, its text and a "not sent" reason would each confirm the Metric (AGENTS.md rule 3).
  // A Figures Message (GLOSSARY) holds values in its words, so every Metric in it is judged here too.
  const quoted = opened.flatMap((d) => [d.alert_metric_id, d.heads_up_metric_a, d.heads_up_metric_b, ...((d.figures_metrics as number[] | null) ?? [])]).filter((id): id is number => typeof id === "number");
  // Judging what a figures message quotes of a Total takes every Metric: its parts, and which Totals are open.
  const about = !quoted.length ? [] : opened.some((d) => d.figures_metrics && d.total_rests) ? await getMetrics(ws) : await getOrdinaryMetrics(ws, { ids: quoted });
  const alertMetrics = about.length ? await visibleMetricIds(ws, actor.personId, about) : new Set<number>();
  // A message that quotes a Total stays listed only while they may still read what it quotes (mayReadMessage).
  const mayRead = (d: (typeof opened)[number]) => [d.alert_metric_id, d.heads_up_metric_a, d.heads_up_metric_b].every((id) => {
    const m = about.find((x) => x.id === id);
    return !m || mayReadMessage(about, m, d.total_rests, (x) => alertMetrics.has(x));
  });
  // A message that lists several arrived values (#3510) stays listed only while they see every Metric it may name.
  const unseen = await arrivalsNaming(ws, actor.personId, opened.filter((d) => d.tell_arrivals).map((d) => d.id as number));
  // Listed only while every Metric in it is still there, seen by the reader, and readable as far as it quotes a Total.
  const figuresRead = (d: (typeof opened)[number]) => !d.figures_metrics || (d.figures_metrics as number[]).every((id) => {
    const m = about.find((x) => x.id === id);
    return !!m && alertMetrics.has(m.id) && mayReadMessage(about, m, d.total_rests, (x) => alertMetrics.has(x));
  });
  const visible = opened
    .filter((d) => inDemo(actor) || !unseen.has(d.id as number))
    .filter((d) => inDemo(actor) || figuresRead(d))
    .filter((d) => !d.alert_metric_id || inDemo(actor) || alertMetrics.has(d.alert_metric_id as number))
    // A Heads-up message is listed only while the person sees both Metrics it is about, for the same reason.
    .filter((d) => !d.heads_up_metric_a || inDemo(actor) || [d.heads_up_metric_a, d.heads_up_metric_b].every((id) => id === null || alertMetrics.has(id as number)))
    .filter((d) => inDemo(actor) || mayRead(d))
    .map((d) => ({ ...d, tell_arrivals: undefined, alert_metric_id: undefined, heads_up_metric_a: undefined, heads_up_metric_b: undefined, figures_metrics: undefined, total_rests: undefined }))
    .filter((d) => (d.action_id ? can.has(d.action_id) : inDemo(actor) || d.recipient_id === actor.personId || d.sender_id === actor.personId));
  // A Token code opens someone's submission form: only their own go to the browser, also in the demo (the demo refuses
  // the submission, but must teach the real rule for the person viewed as, ticket #609).
  const own = (tokens ?? []).filter((t) => t.submitter_id === actor.personId);
  // A form link in an older Prompt's text opens its recipient's form: only they see it.
  const shown = visible.map((d) => (d.recipient_id === actor.personId ? d : { ...d, body: String(d.body).replace(/\S*\/submit\/tk-[A-Za-z0-9_-]+/g, "[their personal form link]") }));
  // A Guest sees their own Delivery Preferences and the team default, not every member's (rule 3).
  // The viewer's own account-wide choice shows as theirs here too, where they have no override of their own for that kind.
  const mineAcross = (await ownWays(ws, actor.personId)).filter((r) => !(prefs ?? []).some((p) => p.user_id === actor.personId && p.kind === r.kind));
  const prefsShown = [...(prefs ?? []), ...mineAcross.map((r) => ({ user_id: actor.personId, kind: r.kind, connector: r.connector as string, position: r.position }))].filter((p) => choosable(p.connector) && (actor.role !== "guest" || p.user_id === null || p.user_id === actor.personId));
  return { prefs: prefsShown, deliveries: await withoutOthersNames(actor, shown), tokens: own, isAdmin: await isAdmin(actor) };
}

/** How many of the latest Prompts and incoming messages the Sources page shows. */
export const SOURCES_SHOWN = 300;

/** The Sources page: the latest Prompts and intake log of the workspace, and the form links that are the person's. */
export async function sourcesView(actor: Actor) {
  const ws = actor.workspaceId;
  // The latest SOURCES_SHOWN of each, oldest first as the page shows them; named columns only.
  let tokens = db().from("tokens").select("id, code, metric_id, submitter_id").eq("workspace_id", ws);
  // A Token code opens someone's submission form: only the person's own are read, also in the demo (ticket #609).
  tokens = tokens.eq("submitter_id", actor.personId);
  const prompts = db().from("prompts").select("id, metric_id, submitter_id, source, text, period_start, sent_at, answered_at").eq("workspace_id", ws);
  const intake = db().from("intake_log").select("id, at, source, sender, sender_id, raw, metric_id, token_code, outcome, detail, marks").eq("workspace_id", ws);
  const [{ data: asked }, { data: log }, { data: own }] = await Promise.all([
    // Who was asked what, with any note, is the person's own outside the demo, as on the Connections page.
    (inDemo(actor) ? prompts : prompts.eq("submitter_id", actor.personId)).order("sent_at", { ascending: false }).order("id", { ascending: false }).limit(SOURCES_SHOWN),
    // Incoming messages hold what a person wrote and the Token code that opens their form: outside the demo, only
    // the messages the person sent themselves (ticket #119).
    (inDemo(actor) ? intake : intake.eq("sender_id", actor.personId)).order("at", { ascending: false }).order("id", { ascending: false }).limit(SOURCES_SHOWN),
    tokens.order("id"),
  ]);
  // A message can name a Token that is not the sender's (a link someone forwarded): its code goes only to its owner.
  // On a form or API entry the sender is that code too, so it goes with it.
  const mine = new Set((own ?? []).map((t) => t.code));
  const viaCode = (source: string) => source === "web_form" || source === "api";
  const shown = (await openRows("intake_log", ws, log)).map((l) => (!l.token_code || mine.has(l.token_code) ? l : { ...l, token_code: null, sender: viaCode(l.source) ? "" : l.sender }));
  // The names of Metrics the page shows next to a line: only Metrics this person sees (their own, Shared, through a Group),
  // never the Workspace's whole list; a line about one they cannot see, or no longer see, shows no name.
  // Hierarchy cells only where the person submits to them (spec 0131).
  const all = await getOrdinaryMetrics(ws, { submits: actor.personId });
  const seen = await visibleMetricIds(ws, actor.personId, all);
  const metrics = all.filter((m) => seen.has(m.id)).map((m) => ({ id: m.id, name: String(m.name), sources: m.sources as string[] }));
  return { prompts: (await openRows("prompts", ws, asked)).reverse(), log: shown.reverse(), tokens: own ?? [], metrics };
}

/** The Activity page's raw material: versions and replaced values the person may see, and what labels them. */
export async function activityView(actor: Actor) {
  const ws = actor.workspaceId;
  const me = actor.personId;
  const [metrics, dashboards, { data: versions }, { data: superseded }, { data: decks }, { data: widgets }] = await Promise.all([
    getMetrics(ws), visibleDashboards(ws, me),
    db().from("versions").select("id, object_type, object_id, version, author_id, message, name, updated_at").eq("workspace_id", ws).order("updated_at", { ascending: false }).limit(200),
    db().from("observation_history").select("*").eq("workspace_id", ws).order("superseded_at", { ascending: false }).limit(100),
    db().from("decks").select("id, name, owner_id").eq("workspace_id", ws).eq("owner_id", me),
    db().from("widgets").select("id, dashboard_id, owner_id, metric_ids, title").eq("workspace_id", ws),
  ]);
  const visible = await visibleMetricIds(ws, me, metrics);
  const guestSees = await guestWorkflowIds(actor);
  const dash = new Set(dashboards.map((d) => d.id));
  const myDecks = new Set((decks ?? []).map((d) => d.id));
  const seenWidget = (id: number) => { const w = widgets?.find((x) => x.id === id); return w ? (w.dashboard_id ? dash.has(w.dashboard_id) : w.owner_id === me) : false; };
  // A Snapshot's words (spec 0013) follow its dashboard: shown ones for whoever may open it, drafts for its owner and
  // Editors, and only the Versions since it was shown for anyone else, as versionAccess and listVersions decide.
  const snapshotIds = [...new Set((versions ?? []).filter((v) => v.object_type === "snapshot").map((v) => v.object_id as number))];
  const { data: snaps } = snapshotIds.length ? await db().from("dashboard_snapshots").select("id, dashboard_id, shown_at").eq("workspace_id", ws).is("deleted_at", null).in("id", snapshotIds) : { data: [] };
  // The same rule as opening a Snapshot and listing its Versions (snapshotAccess): a draft only for owners and Editors
  // who see every Metric it kept; anyone else only the Versions since it was shown.
  const access = new Map(await Promise.all((snaps ?? []).map(async (s) => [s.id, await snapshotAccess(actor, s.id)] as const)));
  const seenSnapshot = (v: { object_id: number; updated_at: string }) => {
    const s = (snaps ?? []).find((x) => x.id === v.object_id);
    const a = access.get(v.object_id);
    if (!s || !a?.view) return false;
    if (a.edit) return true;
    return Boolean(s.shown_at) && v.updated_at >= s.shown_at;
  };
  // Only kinds that are listed here: anything new stays out until it says who may see it.
  const keep = (v: { object_type: string; object_id: number; updated_at: string }) =>
    v.object_type === "metric" ? visible.has(v.object_id)
    : v.object_type === "dashboard" ? dash.has(v.object_id)
    : v.object_type === "deck" ? myDecks.has(v.object_id)
    : v.object_type === "widget" ? seenWidget(v.object_id)
    : v.object_type === "snapshot" ? seenSnapshot(v)
    // A Guest sees only what is shared with them: of the rest, only the Workflows of their Metrics (rule 3).
    : guestSees ? v.object_type === "workflow" && guestSees.has(v.object_id)
    : ["template", "theme", "workflow", "master"].includes(v.object_type);
  const shown = (versions ?? []).filter(keep);
  const widgetIds = new Set(shown.filter((v) => v.object_type === "widget").map((v) => v.object_id));
  return {
    // A formula, a Total's list included, goes on only as far as the person sees what it names.
    metrics: seenOnly(metrics, visible),
    dashboards,
    versions: shown,
    // Replaced values are sealed with the Workspace Key; one that does not open is left out, never shown as ciphertext.
    superseded: (await openRows("observation_history", ws, superseded, "display")).filter((x) => visible.has(x.metric_id) && typeof x.value === "number"),
    decks: decks ?? [],
    // Only the titles of widgets the person may see are opened (spec 0028).
    widgets: await openRows("widgets", ws, (widgets ?? []).filter((w) => widgetIds.has(w.id))),
  };
}

/** The Metrics a person sees, as a page may be handed them: a formula names only Metrics among them, so a Total's list
 * never names one they do not see. */
function seenOnly(all: Metric[], visible: ReadonlySet<number>): Metric[] {
  const seen = all.filter((m) => visible.has(m.id));
  return withoutUnseenInputs(seen, new Set(seen.map((m) => m.slug)));
}

/** Workflows as the actor may be shown them: Webhook ids in a step only for those who manage Webhooks, no "Call a
 * Webhook" step at all for a Guest (where the numbers go is the Workspace's business), and
 * Checklist Items' words and people only where they may read them (rule 3, checklist.ts). */
function withoutWebhookIds<W extends { config: unknown }>(actor: Actor, workflows: W[]): W[] {
  if (mayManageWebhooks(actor)) return workflows;
  return workflows.map((w) => ({ ...w, config: { ...(w.config as object), steps: ((w.config as { steps?: Record<string, unknown>[] } | null)?.steps ?? []).filter((step) => actor.role !== "guest" || step.type !== "call_webhook").map((step) => Object.fromEntries(Object.entries(step).filter(([k]) => k !== "webhooks"))) } }));
}

/** The Workflows page: the workspace's Workflows and, for the Metrics the person sees, their states and submitters
 * (with the names of the Feeds among them). */
export async function workflowsView(actor: Actor) {
  const ws = actor.workspaceId;
  const [all, { data: sealedWorkflows }] = await Promise.all([getMetrics(ws), db().from("workflows").select("*").eq("workspace_id", ws).order("id")]);
  // A Guest gets only the Workflows of the Metrics shared with them, never the rest of the Workspace's (rule 3).
  const guestSees = await guestWorkflowIds(actor);
  const workflows = await openWorkflowRows(ws, guestSees ? (sealedWorkflows ?? []).filter((w) => guestSees.has(w.id as number)) : sealedWorkflows);
  const ids = [...(await visibleMetricIds(ws, actor.personId, all))];
  const [{ data: states }, { data: tokens }] = await Promise.all([
    db().from("period_states").select("*").eq("workspace_id", ws).in("metric_id", ids)
      // Newest first: a long history must not cut the current periods off the answer (the overview counts them).
      .order("period_start", { ascending: false }).then(async (r) => ({ data: (await openRows("period_states", ws, r.data)).map((state) => { const { row_key, lock_waits, finishing_since, ...rest } = state as Record<string, unknown> & { row_key?: unknown; lock_waits?: unknown; finishing_since?: unknown }; return void [row_key, lock_waits, finishing_since], rest as typeof state; }) })),
    db().from("tokens").select("metric_id, submitter_id, stand_in_id").eq("workspace_id", ws).in("metric_id", ids).is("stands_in_for", null),
  ]);
  const metrics = seenOnly(all, new Set(ids));
  // A Feed submits as a profile of its own that is no member or Contact: its name comes from the feeds table, as on
  // the Metric's page, so the page never falls back to showing its id. Only the names of these Metrics' Feeds.
  const submitterIds = [...new Set((tokens ?? []).map((t) => t.submitter_id as string))];
  const { data: feedRows } = submitterIds.length
    ? await db().from("feeds").select("person_id, name").eq("workspace_id", ws).in("person_id", submitterIds)
    : { data: [] };
  const feeds = (feedRows ?? []).map((f) => ({ id: f.person_id as string, name: f.name as string }));
  // Webhook ids in a Tell step are for those who manage Webhooks; the rest of the Workspace gets the step without them (rule 3).
  const shown = await withoutSnapshotAudience(actor, await withoutChecklistWords(actor, withoutWebhookIds(actor, workflows ?? [])));
  return { workflows: shown.map(withoutLineage), states: states ?? [], tokens: tokens ?? [], feeds, metrics, assigned: metrics.map((m) => ({ id: m.id, workflow_id: (m as Metric & { workflow_id?: number | null }).workflow_id ?? null })) };
}

/** The Metric Catalog as this Workspace has it: the entries every Workspace has, and its own part, from the Packs it
 * installed (spec 0030). The entry of a Derived Metric or a Total is left out: it names other entries of its Pack,
 * which only setting the Pack up (#277) turns into Metrics. Never another Workspace's entries. */
export async function metricCatalog(actor: Pick<Actor, "workspaceId">) {
  const cols = "id, category, name, description, calculation_note, unit, unit_position, format, decimals, period, submission_rule, polarity, target_min, target_max, sources, aggregation, industries, segments, tags, pack_install_id, ask_note, hidden_from_lists";
  // A Rating entry is left out too: the new-Metric form would make a Number of it. Setting its Pack up makes it.
  const [shared, own] = await Promise.all([
    db().from("catalog_metrics").select(cols).eq("kind", "number").is("workspace_id", null).is("formula", null).is("total", null).order("category").order("id"),
    db().from("catalog_metrics").select(cols).eq("kind", "number").eq("workspace_id", actor.workspaceId).is("formula", null).is("total", null).order("category").order("id"),
  ]);
  return [...(shared.data ?? []), ...(own.data ?? [])];
}

/** What a Metric's page adds for someone who sees it: its Submitters, the workspace's Workflows, this period's state,
 * and the periods whose values wait for Approval. */
export async function metricExtras(actor: Actor, metricId: number, period: Period) {
  await assertSeesMetrics(actor, [metricId]);
  const ws = actor.workspaceId;
  const today = await workspaceToday(ws);
  const current = workingPeriod(today, period, await yearStartFor(ws, period));
  const [{ data: tokens }, { data: workflows }, { data: row }, { data: state }, { data: waiting }] = await Promise.all([
    db().from("tokens").select("id, code, metric_id, submitter_id, stand_in_id, stands_in_for").eq("workspace_id", ws).eq("metric_id", metricId),
    db().from("workflows").select("*").eq("workspace_id", ws).order("id").then(async (r) => ({ data: await openWorkflowRows(ws, r.data) })),
    metricRow(ws, metricId),
    db().from("period_states").select("*").eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", current).maybeSingle().then(async (r) => ({ data: r.data ? (({ row_key, lock_waits, finishing_since, ...rest }) => (void [row_key, lock_waits, finishing_since], rest))((await openRows("period_states", ws, [r.data]))[0] as Record<string, unknown> & { row_key?: unknown; lock_waits?: unknown; finishing_since?: unknown }) : null })),
    // Every period whose value waits for Approval, not only the Workflow's: the page marks those values as not
    // approved yet, as widgets do (GLOSSARY: Approval).
    db().from("period_states").select("period_start, state, so_far").eq("workspace_id", ws).eq("metric_id", metricId).in("state", ["approval", "submitted"]),
  ]);
  // A Token code opens someone's submission form, so a code goes to the browser only for the person's own Tokens, or
  // to the Metric's owner and admins, who hand the links out (also in the demo, for the person viewed as). Everyone else sees who submits.
  const allCodes = row?.owner_id === actor.personId || (await isAdmin(actor));
  // A Feed's Token is never handed out: a Feed presents its key, and its Token opens no form (spec 0012).
  const { data: feeds } = await db().from("feeds").select("person_id").eq("workspace_id", ws).in("person_id", (tokens ?? []).map((t) => t.submitter_id));
  const feedIds = new Set((feeds ?? []).map((f) => f.person_id as string));
  const shown = (tokens ?? []).map((t) => ({ ...t, feed: feedIds.has(t.submitter_id), code: !feedIds.has(t.submitter_id) && (allCodes || t.submitter_id === actor.personId) ? t.code : null }));
  // Not final: waiting for Approval, or a running total (`soFar`, which reads "so far").
  const soFar = (waiting ?? []).filter((p) => p.state === "submitted" && p.so_far).map((p) => p.period_start as string);
  const pending = [...(waiting ?? []).filter((p) => p.state === "approval").map((p) => p.period_start as string), ...soFar];
  // A Guest is shown only the Workflows of Metrics shared with them, not every Workflow's steps and people (rule 3).
  const guestSees = await guestWorkflowIds(actor);
  return { tokens: shown, workflows: (await withoutSnapshotAudience(actor, await withoutChecklistWords(actor, withoutWebhookIds(actor, (workflows ?? []).filter((w) => !guestSees || guestSees.has(w.id as number)))))).map(withoutLineage), workflowId: (row?.workflow_id as number | null) ?? null, state, period: current, pending, soFar, provisional: (await provisionalFor(actor, [metricId]))[metricId] };
}

/** The actor's saved widgets (their Pool). */
export async function savedWidgets(actor: Actor): Promise<Widget[]> {
  const { data } = await db().from("widgets").select("*").eq("workspace_id", actor.workspaceId).eq("owner_id", actor.personId).eq("saved", true).order("id");
  return resolveTagWidgets(actor, await withoutOutsideFor(actor, ((await openRows("widgets", actor.workspaceId, data)) as Widget[]).map(withoutLineage)), true);
}

/** The widgets as they may be shown to `actor`: nothing from other sites, and a pinned analysis's saved result only to the person who saved it,
 * only once the plan has lapsed, and only while they still see EVERY Metric it was worked out over (rule 3: losing sight of one ends it, so
 * the saver then gets the plan sentence like anyone else; spec 0116 decision 4). */
async function withoutOutsideFor(actor: Actor, widgets: Widget[]): Promise<Widget[]> {
  const holdsKept = (w: Widget) => (w.settings as { analysis?: object } | null | undefined)?.analysis !== undefined && "kept" in ((w.settings as { analysis: object }).analysis);
  const plan = widgets.some(holdsKept) ? await analysesPlanOf(actor.workspaceId) : null;
  const recipeOf = (w: Widget) => readRecipe((w.settings as { analysis?: unknown } | null | undefined)?.analysis);
  const lapsed = !!plan && widgets.some((w) => { const r = holdsKept(w) ? recipeOf(w) : null; return !!r && isKeptNow(r, plan); });
  let seen: Set<number> | null = null;
  if (lapsed) { const all = await getMetrics(actor.workspaceId); seen = await visibleMetricIds(actor.workspaceId, actor.personId, all); }
  return widgets.map((w) => {
    const recipe = seen ? recipeOf(w) : null;
    const sees = !!recipe && !!seen && !!plan && isKeptNow(recipe, plan) && recipeMetricIds(recipe).every((id) => seen.has(id));
    return widgetWithoutOutside(w, sees ? actor.personId : undefined);
  });
}

/** A deck's slides as the slide editor and the decks list get them. A made deck's description never leaves here: it holds
 * headlines and answers about Metrics this person may not see, and only readDeck cuts it to them (spec 0069). */
const editorDocument = (document: unknown) => (isDescribed(document) ? null : stripOutsideContent(document));

/** A deck of the workspace with the actor's role on it; for one not shared with them, only who to ask. */
export async function deckView(actor: Actor, id: number) {
  // An address that is no deck id (the column is a 32-bit integer) names no deck; the database would call it an error.
  if (!Number.isInteger(id) || Math.abs(id) > 2147483647) return null;
  // A failed read is an error to try again, never "there is no such deck" (#2240). Both reads run for every id, so the
  // error is the same for a deck that is there and one that is not.
  const [{ data: deck, error }, decks] = await Promise.all([
    db().from("decks").select("*").eq("id", id).eq("workspace_id", actor.workspaceId).maybeSingle(),
    visibleDecks(actor.workspaceId, actor.personId, undefined, true),
  ]);
  if (error) throw new Error("The deck could not be read.");
  if (!deck) return null;
  const role = decks.find((d) => d.id === id)?.role ?? null;
  if (!role) {
    // Whom to ask: not told to a Guest, who does not see who else is in the Workspace (peopleFor).
    const { data: owner } = actor.role === "guest" ? { data: null } : await db().from("profiles").select("name").eq("id", deck.owner_id).single();
    return { role: null, ownerFirstName: (owner?.name as string | undefined)?.split(" ")[0] ?? "the owner", deck: null };
  }
  // Saved before content from other sites was refused, a deck still loads nothing from them (spec 0009).
  return { role, ownerFirstName: null, deck: { ...withoutLineage(deck), document: editorDocument(deck.document) } };
}

/** The documents of the decks the actor sees, for the decks list, each with whether Ziffr makes its slides. */
export async function deckDocuments(actor: Actor) {
  const ids = (await visibleDecks(actor.workspaceId, actor.personId)).map((d) => d.id);
  if (!ids.length) return [];
  const { data } = await db().from("decks").select("id, document, made").eq("workspace_id", actor.workspaceId).in("id", ids);
  return (data ?? []).map((d) => ({ id: d.id, made: d.made === true, document: editorDocument(d.document) }));
}

/** The widgets of a dashboard the actor sees, in reading order; Forbidden otherwise. */
export async function dashboardWidgets(actor: Actor, dashboardId: number, known?: readonly DashboardAccess[]): Promise<Widget[]> {
  // `known`: this actor's own switchableDashboards, when the caller has them already (a page reads them once, not per check).
  const dash = (known ?? (await visibleDashboards(actor.workspaceId, actor.personId))).find((d) => d.id === dashboardId);
  if (!dash) throw new Forbidden();
  const { data } = await db().from("widgets").select("*").eq("workspace_id", actor.workspaceId).eq("dashboard_id", dashboardId).order("y").order("x");
  // A widget of "all Metrics tagged X" draws what this viewer sees on their own, not what the dashboard's Share opens (spec 0038).
  return resolveTagWidgets(actor, await withoutOutsideFor(actor, ((await openRows("widgets", actor.workspaceId, data)) as Widget[]).map(withoutLineage)), dash.role === "owner" || dash.role === "editor");
}

/** For a dashboard of the workspace that is not shared with the actor: whom to ask. Null when there is none here. */
export async function closedDashboardOwner(actor: Actor, dashboardId: number): Promise<string | null> {
  const { data: d } = await db().from("dashboards").select("owner_id").eq("id", dashboardId).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (!d) return null;
  // Not told to a Guest, who does not see who else is in the Workspace (peopleFor).
  const { data: p } = actor.role === "guest" ? { data: null } : await db().from("profiles").select("name").eq("id", d.owner_id).single();
  return (p?.name as string | undefined)?.split(" ")[0] ?? "the owner";
}

/** The Team page's facts: everyone's role, domain joining, and the away dates of the workspace's people. Refused to a
 * Guest, who only sees what is shared with them: not who else is here, their roles, Groups or days away. */
export async function teamView(actor: Actor) {
  if (actor.role === "guest") throw new Forbidden("Guests see what is shared with them, not the Workspace's members and Groups.");
  const ws = actor.workspaceId;
  const people = await peopleIn(ws);
  const [{ data: roles }, { data: space }, { data: away }] = await Promise.all([
    db().from("memberships").select("user_id, role").eq("workspace_id", ws),
    db().from("workspaces").select("join_domain").eq("id", ws).single(),
    db().from("away").select("user_id, starts, ends").in("user_id", people.map((p) => p.id)),
  ]);
  return { roles: roles ?? [], joinDomain: (space?.join_domain as string | null) ?? null, away: away ?? [] };
}

/** What the action page names of an Action's Metric for anyone on it: what its question names anyway, and how to
 * write its value. */
export type ActionMetric = Pick<Metric, "id" | "name" | "slug" | "period" | "owner_id" | "decimals" | "unit" | "unit_position">;

/** How many periods the action page's chart shows before and after the Action's one: daily Metrics more. */
const CHART_AROUND = { day: { before: 20, after: 10 }, other: { before: 8, after: 4 } } as const;

/** An Action with its Thread and Deliveries, if the actor may read it; null otherwise. Also its Metric (name, unit and
 * period, which its question names anyway), the value it is about, and the periods around it for a chart, but those
 * only for a viewer who sees the Metric (ticket 323): an Assignee or asker who does not, such as an Approver it was
 * never shared with, gets the task and its value, never the Metric's history. */
export async function actionThread(actor: Actor, id: number) {
  const ws = actor.workspaceId;
  const { data: found } = await db().from("actions").select("*").eq("id", id).eq("workspace_id", ws).maybeSingle();
  if (!found) return null;
  const [opened] = (await openRows("actions", ws, [found])) as Action[];
  const hideSystem = await systemTextFor(actor);
  const [shown] = await withoutHeldFigures(ws, actor.personId, actor.role, [opened]);
  const action = { ...withoutRound(shown), question: hideSystem(shown.question, Boolean(shown.purpose)) } as Action;
  const [groups, metrics] = await Promise.all([getGroups(ws), getOrdinaryMetrics(ws, { ids: action.metric_id === null ? [] : [action.metric_id] })]);
  const visible = await visibleMetricIds(ws, actor.personId, metrics);
  const can = threadReader(actor.personId, groups, (m) => metrics.find((x) => x.id === m)?.owner_id, ws, visible, actor.role);
  if (!can(action as Action & { workspace_id: string })) return null;
  // A Checklist Task has no Metric (spec 0045): no chart and no value, only the Workflow and the period it is about.
  if (action.metric_id === null) {
    const about = (await checklistAbout(ws, [{ workflow_id: action.workflow_id, period_start: action.period_start }]))(action.workflow_id, action.period_start);
    const [{ data: messages }, { data: deliveries }] = await Promise.all([
      db().from("thread_messages").select("*").eq("workspace_id", ws).eq("action_id", id).order("created_at"),
      db().from("deliveries").select("id, connector, recipient_id, kind, external_ref, created_at").eq("workspace_id", ws).eq("action_id", id).order("id"),
    ]);
    return { action, metric: null, about, chartMetric: null, seesMetric: false, observation: null, late: null, chart: [] as Point[], messages: withoutKeptRows(await openRows("thread_messages", ws, messages)), deliveries: deliveries ?? [], externalLinks: [] as { system: string; url: string | null }[] };
  }
  const metric = metrics.find((m) => m.id === action.metric_id);
  if (!metric) return null;
  const seesMetric = visible.has(metric.id);
  const [{ data: messages }, { data: deliveries }, observation, series, { data: links }] = await Promise.all([
    db().from("thread_messages").select("*").eq("workspace_id", ws).eq("action_id", id).order("created_at"),
    db().from("deliveries").select("id, connector, recipient_id, kind, external_ref, created_at").eq("workspace_id", ws).eq("action_id", id).order("id"),
    getObservation(ws, action.observation_id),
    seesMetric ? getSeriesOf(ws, metrics, [metric.id]) : Promise.resolve({} as Record<string, Point[]>),
    db().from("webhook_external_ids").select("id, system, url").eq("workspace_id", ws).eq("action_id", id).order("created_at").limit(10),
  ]);
  // "Also in Microsoft To Do" (spec 0034): the system's label and an https address a Webhook's recipe gave; never the external id.
  const externalLinks = (await openRows("webhook_external_ids", ws, (links ?? []) as Record<string, unknown>[])).map((l) => ({ system: String(l.system), url: typeof l.url === "string" && /^https:\/\//.test(l.url) ? l.url : null }));
  const around = metric.period === "day" ? CHART_AROUND.day : CHART_AROUND.other;
  const pts = series[metric.slug] ?? [];
  const at = pts.findIndex((p) => p.period === action.period_start);
  const chart = seesMetric ? pts.slice(Math.max(0, at - around.before), at + around.after) : [];
  // The value is only the one this Action is about, and only of its own Metric.
  // A Guest is shown no figure of a period waiting for approval or rejected (rule 3), except the one their own Self-check
  // asks them to confirm.
  const hideValues = actor.role === "guest" && !(action.purpose === "self_check" && action.assignee_id === actor.personId) && (await heldPeriods(ws, metric.id)).has(action.period_start);
  // A Hierarchy cell (spec 0131): whoever does not see it gets neither the value this Action is about nor another's
  // proposal; their own proposed figure stays.
  const blindCell = !seesMetric && Boolean(metric.hierarchy_item_id);
  const value = !hideValues && !blindCell && observation && observation.metric_id === metric.id ? observation : null;
  // Security: someone on the Action who does not see its Metric gets only these few fields of it, never its
  // description, settings or Workflow; the whole Metric, for the chart, only goes to a viewer who sees it.
  const named: ActionMetric = { id: metric.id, name: metric.name, slug: metric.slug, period: metric.period, owner_id: metric.owner_id, decimals: metric.decimals, unit: metric.unit, unit_position: metric.unit_position };
  const everyMessage = withoutKeptRows(await openRows("thread_messages", ws, messages));
  // Another's Correction to a blind reader: its words state figures too, so neither goes. A Guest is shown no figure of a held forecast's Approval either.
  const noCorrections = hideValues || forecastApprovalThreads(actor.role, [opened]).size > 0;
  const thread = everyMessage.map((m) => (blindCell && m.author_id !== actor.personId && m.correction_value !== null ? { ...m, body: HIDDEN_CORRECTION, correction_value: null } : noCorrections ? { ...m, correction_value: null } : m));
  // Security: what accepting a late addition does holds the period's total, so it is worked out for the Metric Owner alone.
  const late = actor.personId === metric.owner_id ? await lateForOwner(ws, metric, action, thread) : null;
  return { action, metric: named, about: null, chartMetric: seesMetric ? seenOnly(metrics, visible).find((m) => m.id === metric.id)! : null, seesMetric, observation: value, late, chart, messages: thread, deliveries: deliveries ?? [], externalLinks };
}

/** What a list of Questions and tasks shows when one is opened in place (GLOSSARY: Action, Thread). Null when the actor may
 * not read the Action. */
export async function actionThreadLines(actor: Actor, id: number) {
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  // Security: who may read it, and what is held back from them, is exactly what the Action's page decides (actionThread);
  // only these fields go on to the browser, none of the value, chart, Deliveries or external links.
  const found = await actionThread(actor, id);
  if (!found) return null;
  const { action: a, metric } = found;
  return {
    status: a.status, kind: a.kind, askerId: a.asker_id, assigneeId: a.assignee_id, createdAt: a.created_at,
    // Whether the reply field is offered, as on the Action's page; the core checks again when the reply is sent.
    mayReply: a.status !== "closed" && [a.asker_id, a.assignee_id, metric?.owner_id].includes(actor.personId),
    unit: metric ? { decimals: metric.decimals, unit: metric.unit, unit_position: metric.unit_position } : null,
    messages: (found.messages as ThreadMessage[]).map((m) => ({ id: m.id, authorId: m.author_id, body: m.body, createdAt: m.created_at, via: m.via ?? null, correction: m.correction_value === null ? null : { value: Number(m.correction_value), status: m.correction_status, apply: m.correction_apply ?? null } })),
  };
}

// A Thread's messages without the rows a late value keeps until it is accepted: no page shows them.
function withoutKeptRows<T extends object>(messages: T[]): T[] {
  return messages.map((m) => ({ ...m, correction_rows: undefined }));
}

// What the Metric Owner is shown on a Thread with a late addition: the period's value now, and for each one still open
// what accepting it makes of that value, or why it cannot be accepted.
async function lateForOwner(ws: string, metric: { id: number; submission_rule: Metric["submission_rule"]; in_period_aggregation?: Metric["in_period_aggregation"] }, action: Action, messages: object[]) {
  const choice = choiceOf(metric);
  const thread = messages as ThreadMessage[];
  const first = thread.reduce<ThreadMessage | null>((f, m) => (f === null || m.id < f.id ? m : f), null);
  const earlier = first?.correction_status === "proposed" && lateBeforeAdding(choice, action, first) ? first : null;
  const followUp = (m: ThreadMessage) => m !== earlier && m.correction_value !== null && !m.correction_apply && lateFollowUp(choice, action);
  const open = thread.filter((m) => m.correction_apply || m === earlier || followUp(m));
  if (!open.length) return null;
  const latest = await latestOfPeriod(ws, metric.id, action.period_start, "display");
  const accepting = Object.fromEntries(open.filter((m) => m.correction_status === "proposed").map((m) => {
    if (m === earlier) return [m.id, { refused: lateBeforeWords(choice), change: null }];
    const apply = (m.correction_apply ?? "one_more") as LateApply;
    const refused = lateApplyOf(choice) === apply ? null : lateRuleChanged(apply);
    return [m.id, { refused, change: apply === "add" ? afterAdding(latest, Number(m.correction_value), m.author_id) : null }];
  }));
  // Where all values are kept, a figure proposed in this Thread replaces none of them, so none is shown beside it.
  return { current: metric.submission_rule === "keep_both" ? null : (latest?.value ?? null), accepting };
}

/** The note line of a form link holder's own last check-in, for the link's page, which has no signed-in person. Security: `token` must already be a
 * verified Token row (read by the loader from its code, never built from browser ids); the holder is told only what they wrote themselves, about a value
 * they sent themselves. Each check, in order, ends with null (no note):
 *  1. the value (`row`) is the holder's own, of the Token's Metric and period: a row of another Submitter never counts;
 *  2. the period is not held for Approval (or rejected, or locked): `heldPeriods`, the rule that keeps such a value from the holder's own page, too;
 *  3. the note stands: not removed, not replaced with its value, not deleted for good (`isPast`);
 *  4. the note is about that very value and its current words were written by the holder: a note by anyone else, or one the Metric Owner corrected, is not shown;
 *  5. the words opened (a sealed text that did not open is null, never its ciphertext).
 * Whatever goes wrong reading is also null. Only one sentence, plain text, cut to LAST_NOTE_MAX. */
async function ownLastCheckInNote(token: { workspace_id: unknown; submitter_id: unknown }, metricId: number, row: { id: number; period_start: string }): Promise<string | null> {
  try {
    const ws = String(token.workspace_id); const submitterId = String(token.submitter_id); const period = row.period_start;
    const { data: own } = await db().from("observations").select("id").eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", period).eq("id", row.id).eq("submitter_id", submitterId).maybeSingle();
    if (!own) return null; // 1
    if ((await heldPeriods(ws, metricId)).has(period)) return null; // 2
    const mine = noteThreads(await noteEntries(ws, metricId, period)).find((t) => !isPast(t) && t.first.observation_id === row.id && t.first.author_id === submitterId && t.latest.author_id === submitterId); // 3, 4
    const words = mine?.latest.words;
    return typeof words === "string" && !isSealed(words) ? firstSentence(words, LAST_NOTE_MAX) : null; // 5
  } catch {
    return null;
  }
}

/** A personal form link's page, for anyone holding the code: the Metric, whose form it is, this period's value, and
 * the periods asked of this Token that still wait (asked-periods.ts). Security: of those, only the periods and their
 * names go out, never a value. Null when the code is unknown or a stand-in's link no longer works. `demoVisit` says whether the request carries a demo visit's
 * cookie: a form of the demo Workspace opens only with one (spec 0051), because a visitor's Metric name and description would
 * otherwise be shown in large type, on the demo's own domain, to anyone holding the link (a phishing page). */
export async function submissionForm(code: string, demoVisit = false) {
  if (!/^[A-Za-z0-9_-]{4,80}$/.test(String(code))) return null;
  const { data: token } = await db().from("tokens").select("*, metrics(*), profiles!tokens_submitter_id_fkey(id, name)").eq("code", code).maybeSingle();
  if (!token) return null;
  // In the demo only a Metric the seed made has a form link, and only for a request with a visit's cookie. A visit's id is free to mint,
  // so the cookie alone proves little: the link of a Metric a visitor made (their words, in large type, on the demo's domain) is never
  // a page for anyone else, whoever holds it.
  if (token.workspace_id === DEMO_WORKSPACE_ID && (!demoVisit || !(await madeBySeed("metrics", Number(token.metric_id))))) return null;
  // A Feed's Token opens no form: a Feed presents its key, and its form would show the period's value (spec 0012).
  if ((await feedIdsAmong([token.submitter_id as string])).size) return null;
  // Nor does the link of a Blocked User (spec 0066).
  if (await personBlockedIn(token.submitter_id as string, token.workspace_id as string)) return null;
  if (token.stands_in_for) {
    const { data: theirs } = await db().from("tokens").select("metric_id, submitter_id, stand_in_id, stands_in_for, expires_at").eq("metric_id", token.metric_id);
    if (!tokenValid(token, theirs ?? [])) return null;
  }
  // The form shows the description; how it is calculated is for those the Metric is shared with, so it stays here (spec 0060).
  // The Allowed range is not sent to a link holder either: fail closed, the form does not show it (spec 0107).
  const metric = withoutAllowedRange({ ...(normalizeMetric((await openOne("metrics", String(token.workspace_id), token.metrics)) as Metric) as Metric), calculation_note: null });
  const [yearStart, numberStyle] = await Promise.all([yearStartOf(String(token.workspace_id)), numberStyleOf(String(token.workspace_id))]);
  const period = periodStart(await workspaceToday(String(token.workspace_id)), metric.period, yearStart);
  const { data: existingRows } = await db().from("observations").select("id, value, value_sealed").eq("workspace_id", String(token.workspace_id)).eq("metric_id", metric.id).eq("period_start", period).order("created_at", { ascending: false }).limit(1);
  const [existing] = await openRows("observations", String(token.workspace_id), (existingRows ?? []) as Record<string, unknown>[], "display");
  // On a Hierarchy cell the link's holder is told only that a value is there, unless they sent it or see the number (spec 0131).
  const currentHidden = typeof existing?.value === "number" && (await cellValueHidden(String(token.workspace_id), metric, token.submitter_id as string));
  const [person] = await openNames(String(token.workspace_id), [token.profiles as { id: string; name: string }]);
  // A Rating's form shows the Step answered before, to answer relative to it. Only the link holder's own answers count (never another Submitter's), a period whose
  // value is held back (waiting for Approval, locked) is left out, and a value that cannot be opened is no answer: the link holder never learns more than they sent.
  const lastRows = metric.kind === "rating" ? (await db().from("observations").select("id, value, value_sealed, period_start").eq("workspace_id", String(token.workspace_id)).eq("metric_id", metric.id).eq("submitter_id", token.submitter_id as string).lt("period_start", period).order("period_start", { ascending: false }).order("created_at", { ascending: false }).limit(12)).data : null;
  const held = lastRows?.length ? await heldPeriods(String(token.workspace_id), metric.id) : new Set<string>();
  const lastRow = lastRows ? (await openRows("observations", String(token.workspace_id), lastRows as Record<string, unknown>[], "display")).find((r) => !held.has(String(r.period_start)) && typeof r.value === "number") : undefined;
  // The note of that check-in (ownLastCheckInNote checks, one by one, that it is the holder's own, not held, not erased and opened; null otherwise).
  const lastNote = lastRow ? await ownLastCheckInNote(token, metric.id, { id: Number(lastRow.id), period_start: String(lastRow.period_start) }) : null;
  const last = lastRow ? { period: String(lastRow.period_start), value: lastRow.value as number, note: lastNote } : null;
  const standingInFor = await standingInWords(String(token.workspace_id), token as Token);
  // A request that went by several ways and was answered on one says so on the others' form link (#613): the first answer
  // counted, and a new value follows the Metric's rule. Only the Source, never the value of someone else's answer.
  const { data: answered } = await db().from("prompts").select("answered_source").eq("workspace_id", String(token.workspace_id)).eq("metric_id", metric.id).eq("submitter_id", token.submitter_id as string).eq("period_start", period).not("answered_at", "is", null).not("answered_source", "is", null).neq("answered_source", "web_form").order("answered_at", { ascending: false }).limit(1);
  // The page wears the Workspace's Theme (ticket #542): only its look (name, logo, colours, fonts) goes to the browser.
  const look = publicLook(String(token.workspace_id), await workspaceLook(String(token.workspace_id)));
  const asked = (await askedPeriods(String(token.workspace_id), metric, token as Token, period, yearStart)).map((start) => ({ start, label: periodLabel(start, metric.period, yearStart) }));
  return { metric, person, period, yearStart, numberStyle, current: typeof existing?.value === "number" && !currentHidden ? existing.value : null, currentHidden, asked, answeredOn: answered?.[0] ? String(answered[0].answered_source) : null, look, standingInFor, notes: noteFieldsOn(String(token.workspace_id)), steps: await checkInStepsOf(metric, String(token.workspace_id)), last };
}

/** The Steps a Rating's form link offers (Goal check-in), or null for a Number Metric and for a Rating whose plan has lapsed (it takes no new value then).
 * Only the Steps' words and numbers go to the browser of the link's holder, who answers for this Metric; nothing else of the Scale. */
async function checkInStepsOf(metric: Metric, workspaceId: string): Promise<{ label: string; value: number }[] | null> {
  if (metric.kind !== "rating") return null;
  const scale = scaleOf(metric.scale);
  if (!scale || (await featureAccess({ workspaceId } as Actor, "goals_ratings")).value === false) return null;
  return checkInSteps(scale);
}

/** A signed-in person creates a workspace and becomes its Owner; it starts with the Theme Ziffr ships with. */
export async function createWorkspace(personId: string, name: string, organisationId?: string, write?: WorkspaceWrite, onMade?: (workspaceId: string) => Promise<void>): Promise<string> {
  refuseNewWorkspaceInDemoOnly();
  refuseNewWorkspaceInShowcaseOnly();
  const title = String(name ?? "").trim().slice(0, 80);
  if (!title) throw new Error("Give the workspace a name.");
  // On an Installation that offers trials, every workspace is a Trial Workspace (spec 0021).
  const trials = await trialSettingsInEffect();
  // A chosen Organisation must be one the person administers: checked here on the server, the browser is never trusted (#2105).
  const chosen = organisationId ? await checkChosenOrganisation(personId, organisationId) : undefined;
  // Except in an Organisation with a paid plan (#2133): there it is an ordinary one, within the Workspace Allowance.
  const joins = trials ? (chosen ?? (await organisationOfNewWorkspace(personId))) : null;
  const paid = joins ? await organisationHasPaidPlan(joins) : false;
  const trial = paid ? null : trials;
  const ws = trial ? { id: await createTrialWorkspace(personId, title, trial, chosen, write) } : await plainWorkspace(personId, title, chosen ?? joins ?? undefined, paid, write);
  // For a caller that notes what it made (a Kit Solution install), before the slower steps below.
  await onMade?.(ws.id);
  // The plan may have become paid while the trial was being made.
  if (trial) await settlePaidPlanOfWorkspace(ws.id);
  // Hosted Ziffr counts started trials in its own statistics (never awaited: it must not slow or fail making a Workspace).
  if (trial) void countTrialStarted();
  // Its Workspace Key before anything is written to it (spec 0028). A key that cannot be made now is made when first
  // needed, so the workspace is not refused for it.
  try {
    await ensureWorkspaceKey(ws.id);
  } catch (e) {
    console.error("The Workspace Key could not be made yet:", (e as Error).message);
  }
  // Never a copy of another workspace's Theme (logo, footer).
  await db().from("themes").insert({ ...STARTER_THEME, owner_id: personId, is_default: true, workspace_id: ws.id });
  if (trial) {
    // A trial starts without Metrics or dashboards (#1292): only its ways of sending and the Setup Guide.
    // Loaded here, not at the top: the seed uses the operations that themselves read this module. A step that fails
    // leaves the trial as it is, not none.
    const { startTrialWorkspace } = await import("./trial-seed");
    try {
      await startTrialWorkspace({ personId, workspaceId: ws.id, role: "owner" });
    } catch (e) {
      console.error("The trial could not be prepared:", (e as Error).message);
    }
  }
  track({ personId, workspaceId: ws.id as string }, "workspace_created");
  return ws.id as string;
}

/** Makes the Installation Admin's own Workspace for Ziffr operations (GLOSSARY: Operations Workspace). It carries the mark
 * that keeps it out of the Workspace Allowance, set here and nowhere else, so the Installation Admin check is here too and
 * no caller can leave it out. Never a Trial Workspace: it is the operator's, on an Installation that offers trials as well. */
export async function createOperationsWorkspace(admin: InstallationActor, title: string): Promise<string> {
  refuseNewWorkspaceInDemoOnly();
  refuseNewWorkspaceInShowcaseOnly();
  await assertInstallationAdmin(admin);
  const name = String(title ?? "").trim().slice(0, 80);
  if (!name) throw new Error("Give the workspace a name.");
  const org = await organisationOfNewWorkspace(admin.personId);
  if (org) await assertPeopleRoom(org, { personId: admin.personId });
  const { data: ws, error } = await db().from("workspaces").insert({ name, operations_workspace: true, ...(org ? { organisation_id: org } : {}) }).select("id").single();
  if (error || !ws) throw new Error("The workspace could not be created.");
  const joined = await db().from("memberships").insert({ workspace_id: ws.id, user_id: admin.personId, role: "owner" });
  if (joined.error) {
    await db().from("workspaces").delete().eq("id", ws.id);
    throw new Error("The workspace could not be created. Try again.");
  }
  try {
    await ensureWorkspaceKey(ws.id as string);
  } catch (e) {
    console.error("The Workspace Key could not be made yet:", (e as Error).message);
  }
  await db().from("themes").insert({ ...STARTER_THEME, owner_id: admin.personId, is_default: true, workspace_id: ws.id });
  track({ personId: admin.personId, workspaceId: ws.id as string }, "workspace_created");
  return ws.id as string;
}

/** An ordinary workspace with its Owner. */
async function plainWorkspace(personId: string, title: string, chosen?: string, paid = false, write?: WorkspaceWrite): Promise<{ id: string }> {
  // One Workspace on the default limit per person where the Installation says so (spec 0029); a trial is checked
  // by create_trial_workspace, which keeps a trial's own limit of three. A paid plan has the Workspace Allowance instead.
  if (!paid) await assertMayOwnDefault(personId);
  // The Workspace Allowance (spec 0087 D9): checked before, and again by the database guard at the insert.
  const org = chosen ?? (await organisationOfNewWorkspace(personId));
  // Where trials are kept, a running trial's place counts too.
  if (org && !paid) await assertMayStart(org);
  const insert = write
    ? async () => {
        const made = await write({ name: title, org: org ?? null, trial: null, allowance: null });
        return { data: typeof made.data === "string" && made.data.startsWith("ok:") ? { id: made.data.slice(3) } : null, error: made.error };
      }
    : () => db().from("workspaces").insert(org ? { name: title, organisation_id: org } : { name: title }).select("id").single();
  // The People Allowance (spec 0087 D9): the Owner is counted only if new to the Organisation; checked before the Workspace is made.
  if (org) await assertPeopleRoom(org, { personId });
  const { data: ws, error } = org ? await withWorkspaceRoom(org, insert) : await insert();
  // With a write of its own the Owner is in it already, and a refusal at the last moment left nothing behind.
  if (write && error?.code === PEOPLE_ALLOWANCE_CODE) await assertPeopleRoom(org as string, { personId });
  if (error || !ws) throw new Error("The workspace could not be created.");
  if (write) return { id: ws.id as string };
  const joined = await db().from("memberships").insert({ workspace_id: ws.id, user_id: personId, role: "owner" });
  // Refused by the database at the last moment (someone else took the place): the empty Workspace goes, as at an import.
  if (joined.error?.code === PEOPLE_ALLOWANCE_CODE) {
    await db().from("workspaces").delete().eq("id", ws.id);
    await assertPeopleRoom(org as string, { personId });
    throw new Error("The workspace could not be created. Try again.");
  }
  // A Workspace nobody owns is one nobody can reach or delete: it goes.
  if (joined.error) {
    await db().from("workspaces").delete().eq("id", ws.id);
    throw new Error("The workspace could not be created. Try again.");
  }
  return { id: ws.id as string };
}

/** Whether a person is a member of a workspace (for switching to it). */
export async function isMemberOf(personId: string, workspaceId: string): Promise<boolean> {
  const { data } = await db().from("memberships").select("workspace_id").eq("user_id", personId).eq("workspace_id", workspaceId).maybeSingle();
  return Boolean(data);
}
