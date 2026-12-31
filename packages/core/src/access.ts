// Who sees what in a Workspace (GLOSSARY: Share, Viewer, Editor, Group, Token, Thread). These load the facts of one
// workspace only; the decisions are made by the pure rules in visibility.ts, which ignore rows from any other one.
import { shownProvisional } from "./provisional";
import { lockedKitThings } from "./kit-lock";
import { withoutAllowedRange } from "./outsider-cut";
import { db } from "./db";
import { openRows } from "./sealed-columns";
import { cellsAmong, getItemShares } from "./hierarchy-access";
import { checkViewDesignValue } from "./view-design";
import { tokenValid } from "./tokens";
import { widgetMetricIds } from "./widget-metrics";
import { canReadThread, deckMetricIds, expandGroupShares, objectRoles, visibleMetricIdsFrom, withEveryone } from "./visibility";
import { cleanLogo } from "./theme-look";
import { withCurrentFonts } from "./themes";
import { allRows, heldPeriods, memberRows, mustRead, STRICT_WORDS, getActions, getAllSeries, getBreakdowns, getForecastSeries, getSeriesOf, getSeriesValues, withInputs, getMetrics, getOrdinaryMetrics } from "./workspace-data";
import { Forbidden, type Actor } from "./actor";
import { peopleIn, peopleToHide } from "./submissions";
import { nameHider } from "./hide-names";
import type { Action, CanvasData, Dashboard, Group, Metric, Point, Profile, Share, ShareRole, TeamTemplate, Theme, WidgetSettings } from "./types";
import { yearStartOf } from "./fiscal-year";
import { condensedFor } from "./condensed-values";
import { seenLists, unapprovedTotals, withTotalNotes } from "./total-parts";
import { memoised, workspaceSettingsOf } from "./workspace-row";
import { attainmentMethodOf, numberStyleOf } from "./workspace-settings";
import { withoutUnseenInputs } from "./formula";
import { fontSet } from "./font-sets";
import { unreachableSources } from "./what-works-here";
import { hiddenFromOutsiders } from "./derived-offered";
import { DEMO_WORKSPACE_ID } from "./team";
import { withoutLineage } from "./lineage-strip";

// What decides who sees what is asked for many times in one render: for the person looking, and on a Metric page for
// each person who could be asked. These rows are what the Workspace holds, the same whoever asks, so the web app reads
// them once per render (memoised: never kept across requests, see workspace-row.ts). The answer for a person is still
// worked out for that person every time. Strict reads, which decide a write, are never kept.
const groupsOnce = memoised("access-groups", (ws: string) => readGroups(ws, false));
const rawSharesOnce = memoised("access-shares", (ws: string) => readRawShares(ws, false));
// Handed out per person they are many (every Share with a Group once per member), so that is worked out once too: for everyone, and
// apart from it for a question about one person, so an empty person id never reads as everyone.
const sharesOnce = memoised("access-shares-everyone", (ws: string) => sharesPerPerson(ws, false));
const sharesAboutOnce = memoised("access-shares-about", (ws: string, person: string) => sharesPerPerson(ws, false, person));
const boardSharesOnce = memoised("access-board-shares", (ws: string) => boardSharesPerPerson(ws, false));
const tokensOnce = memoised("access-tokens", (ws: string) => readTokens(ws, false));
const dashboardsOnce = memoised("access-dashboards", (ws: string) => readDashboards(ws, false));
const decksOnce = memoised("access-decks", (ws: string) => readDecks(ws, false));
const widgetsOnce = memoised("access-widgets", (ws: string, ids: string) => readWidgets(ws, ids));
const deckDocumentsOnce = memoised("access-deck-documents", (ws: string, ids: string) => readDeckDocuments(ws, ids));

/** One person's role in a Workspace (null when not a member), from `memberRows`. */
const roleIn = async (ws: string, person: string, strict = false) => (await memberRows(ws, strict)).find((m) => m.user_id === person)?.role ?? null;

/** The Groups of a workspace with their members, Everyone filled in. */
export async function getGroups(ws: string, strict = false): Promise<(Group & { workspace_id: string })[]> {
  // Each caller gets rows of its own, so one that changes what it was given changes no other's.
  return strict ? readGroups(ws, true) : (await groupsOnce(ws)).map((g) => ({ ...g, members: [...g.members] }));
}

async function readGroups(ws: string, strict: boolean): Promise<(Group & { workspace_id: string })[]> {
  const [{ data: groups, error: groupsError }, members, memberships] = await Promise.all([
    // Everyone in the workspace first: it is the one most often shared with.
    db().from("groups").select("id, name, workspace_id, everyone").eq("workspace_id", ws).order("everyone", { ascending: false }).order("name"),
    // Read page by page: a dropped row would leave someone out of a Group, or of Everyone.
    allRows<{ group_id: number; user_id: string }>((from, to) => { const q = db().from("group_members").select("group_id, user_id").eq("workspace_id", ws).order("group_id").order("user_id").range(from, to); return strict ? mustRead(q, STRICT_WORDS) : q; }),
    memberRows(ws, strict),
  ]);
  // `strict`: a failed read is an error, not "no Groups" (the Offers sweep must never take a miss for a loss of sight).
  if (strict && groupsError) throw new Error(STRICT_WORDS);
  const byGroup = new Map<number, string[]>();
  for (const m of members) {
    const list = byGroup.get(m.group_id);
    if (list) list.push(m.user_id);
    else byGroup.set(m.group_id, [m.user_id]);
  }
  const stored = (groups ?? []).map((g) => ({ ...g, members: byGroup.get(g.id) ?? [] }));
  return withEveryone(ws, stored, memberships);
}

/** What a strict read says when any part of what decides who sees what could not be read. */

/** Shares as stored: to a person or to a Group. For the Share dialog. */
export async function getRawShares(ws: string, strict = false): Promise<(Share & { workspace_id: string })[]> {
  return strict ? readRawShares(ws, true) : (await rawSharesOnce(ws)).map((s) => ({ ...s }));
}

function readRawShares(ws: string, strict: boolean): Promise<(Share & { workspace_id: string })[]> {
  return allRows<Share & { workspace_id: string }>((from, to) => {
    const q = db().from("shares").select("*").eq("workspace_id", ws).order("id").range(from, to);
    return strict ? mustRead(q, STRICT_WORDS) : q;
  });
}

/** Shares per person: a share with a Group counts for each of its members (the stronger role wins). Item Access on
 * Hierarchy cells counts here as viewer Shares (hierarchy-access.ts). A caller that asks about one `person` says so:
 * Item Access is then worked out for them alone, and the result holds no other person's Item Access. */
export async function getShares(ws: string, strict = false, person?: string): Promise<(Share & { workspace_id: string })[]> {
  // A list of its own for each caller; the rows are shared for the length of the render, and nobody changes a Share it was given.
  if (strict) return sharesPerPerson(ws, true, person);
  return [...(await (person === undefined ? sharesOnce(ws) : sharesAboutOnce(ws, person)))];
}

async function sharesPerPerson(ws: string, strict: boolean, person?: string): Promise<(Share & { workspace_id: string })[]> {
  const groups = getGroups(ws, strict);
  const [raw, byItem, members] = await Promise.all([getRawShares(ws, strict), getItemShares(ws, strict, person === undefined ? undefined : { person, groups }), groups]);
  return expandGroupShares(ws, [...raw, ...byItem], members);
}

/** The part of `getShares` that is about one person: their own Shares, those of their Groups and their Item Access. The
 * same rule (expandGroupShares) over only the rows that can concern them, so it does not grow with the other members. */
async function sharesOfPerson(ws: string, person: string, strict: boolean): Promise<(Share & { workspace_id: string })[]> {
  const groups = strict ? readGroups(ws, true) : groupsOnce(ws);
  const [raw, byItem, all] = await Promise.all([strict ? readRawShares(ws, true) : rawSharesOnce(ws), getItemShares(ws, strict, { person, groups }), groups]);
  const theirs = all.filter((g) => g.members.includes(person)).map((g) => ({ ...g, members: [person] }));
  const ids = new Set(theirs.map((g) => g.id));
  return expandGroupShares(ws, [...raw.filter((s) => s.user_id === person || (s.group_id && ids.has(s.group_id))), ...byItem], theirs);
}

/** `getShares` for a question about dashboards and decks only: Item Access gives neither, so it is not worked out. */
export async function getBoardShares(ws: string, strict = false): Promise<(Share & { workspace_id: string })[]> {
  return strict ? boardSharesPerPerson(ws, true) : [...(await boardSharesOnce(ws))];
}

async function boardSharesPerPerson(ws: string, strict: boolean): Promise<(Share & { workspace_id: string })[]> {
  const [raw, groups] = await Promise.all([getRawShares(ws, strict), getGroups(ws, strict)]);
  return expandGroupShares(ws, raw, groups);
}

/** Periods per Metric in one state (awaiting approval, locked). */
function byMetric(rows: { metric_id: number; period_start: string; state: string }[] | null, state: string, ids: Set<number>) {
  const out: Record<number, string[]> = {};
  for (const r of rows ?? []) if (r.state === state && ids.has(r.metric_id)) (out[r.metric_id] ??= []).push(r.period_start);
  return out;
}

/** Two lists of periods per Metric as one: a Metric in both keeps the periods of each. */
function withAlso(periods: Record<number, string[]>, also: Record<number, string[]>): Record<number, string[]> {
  const out = { ...periods };
  for (const [id, more] of Object.entries(also)) out[Number(id)] = [...new Set([...(out[Number(id)] ?? []), ...more])];
  return out;
}

/** Who may read a Thread (decided by the core): the people on it, anyone else only for a Metric they see
 * (`visible`, from visibleMetricIds for the same viewer), then everyone, or only its Group's members. */
export function threadReader(viewer: string, groups: (Group & { workspace_id: string })[], metricOwner: (metricId: number) => string | undefined, ws: string, visible: ReadonlySet<number>, role?: Actor["role"]) {
  // A Checklist Task has no Metric to see: Owners, Admins and Members read it (or its Group's people), a Guest only a Task
  // they are on. Without the viewer's role nothing is assumed: only the people on it read it (spec 0045).
  return (a: Pick<Action, "asker_id" | "assignee_id" | "metric_id" | "read_group_id"> & { previous_assignee_id?: string | null; workspace_id: string }) =>
    a.metric_id === null
      ? canReadThread(ws, viewer, a, undefined, groups, role !== undefined && role !== "guest")
      : canReadThread(ws, viewer, a, metricOwner(a.metric_id), groups, visible.has(a.metric_id));
}

/** A forecast held for Approval states its value and the range in the Approval task's question (spec 0131). The question
 * outlives the hold (approved, rejected, replaced), so it is known by its own words. */
export const namesForecastFigure = (question: string | null): boolean => Boolean(question?.includes(" (a forecast): "));

/** The Threads whose Corrections a Guest is never shown, whatever came since: the Approvals of a held forecast. Its
 * Correction stays a forecast nobody vouched for after the period has its actual, when `heldPeriods` no longer holds it.
 * Takes the Actions as stored: `withoutHeldFigures` replaces the words these are known by. */
export const forecastApprovalThreads = (role: string | undefined, actions: readonly Pick<Action, "id" | "purpose" | "question">[]): Set<number> =>
  new Set(role === "guest" ? actions.filter((a) => a.purpose === "approval" && namesForecastFigure(a.question)).map((a) => a.id) : []);

/** Ziffr's question as someone who may not be shown the figure reads it: an Approval's and a Self-check's state it (spec 0131). */
export const questionWithoutFigure = (purpose: unknown, question: string): string =>
  purpose === "approval" ? "A value to approve." : purpose === "self_check" ? "A value to check." : question;

/** What someone who does not see a Hierarchy cell reads in place of another's Correction, whose words state figures too. */
export const HIDDEN_CORRECTION = "A correction was proposed.";

/** Ziffr's own question of an Approval or Self-check states a figure, so it is said without it to whoever may not have it:
 * a Guest while the period waits for approval or is rejected (spec 0107; their own Self-check keeps it, since they are
 * asked to confirm that value; a held forecast's Approval always), and anyone who does not see the Hierarchy cell it is about (spec 0131). */
export async function withoutHeldFigures<T extends Pick<Action, "metric_id" | "period_start" | "purpose" | "question" | "assignee_id">>(ws: string, viewer: string, role: string | undefined, actions: T[]): Promise<T[]> {
  const decides = (a: T) => a.metric_id !== null && (a.purpose === "approval" || a.purpose === "self_check");
  const ids = [...new Set(actions.filter(decides).map((a) => a.metric_id!))];
  if (!ids.length) return actions;
  const cells = (await getOrdinaryMetrics(ws, { ids })).filter((m) => m.hierarchy_item_id);
  const seen = cells.length ? await visibleMetricIds(ws, viewer, cells) : new Set<number>();
  const blind = new Set(cells.filter((m) => !seen.has(m.id)).map((m) => m.id));
  const guestStated = (a: T) => role === "guest" && decides(a) && (a.purpose === "approval" || a.assignee_id !== viewer);
  const held = new Map(await Promise.all([...new Set(actions.filter(guestStated).map((a) => a.metric_id!))].map(async (id) => [id, await heldPeriods(ws, id)] as const)));
  return actions.map((a) => (decides(a) && (blind.has(a.metric_id!) || (guestStated(a) && (held.get(a.metric_id!)!.has(a.period_start) || namesForecastFigure(a.question)))) ? { ...a, question: questionWithoutFigure(a.purpose, a.question) } : a));
}

/** The Actions this viewer may read. */
export async function readableActions(ws: string, viewer: string, filter?: { metricId?: number }) {
  // A Hierarchy cell is loaded only where an Action is about it (spec 0131).
  const [actions, groups, role] = await Promise.all([getActions(ws, filter), getGroups(ws), roleIn(ws, viewer)]);
  const metrics = await getOrdinaryMetrics(ws, { ids: actions.flatMap((a) => a.metric_id ?? []) });
  const owners = new Map(metrics.map((m) => [m.id, m.owner_id]));
  const can = threadReader(viewer, groups, (id) => owners.get(id), ws, await visibleMetricIds(ws, viewer, metrics), (role ?? undefined) as Actor["role"] | undefined);
  return withoutHeldFigures(ws, viewer, role ?? undefined, actions.filter((a) => can(a as Action & { workspace_id: string })));
}

/** A dashboard with the viewer's role on it. */
export type DashboardAccess = Dashboard & { role: "owner" | ShareRole };

/** Shares per person (getShares of the same workspace), loaded once by a caller that makes several decisions. */
export type ExpandedShares = readonly (Share & { workspace_id: string })[];

/** Dashboards of the current workspace the viewer owns or that were shared with them. `shares` saves reading them
 * again when the caller already has them. `includeLocked` keeps a Locked Kit's, with the same role check, only for the
 * export and for removal (they take data out or delete it; they open nothing). */
export async function visibleDashboards(ws: string, viewer: string, shares?: ExpandedShares, strict = false, includeLocked = false): Promise<DashboardAccess[]> {
  const [dashboards, all, locked] = await Promise.all([
    strict ? readDashboards(ws, true) : dashboardsOnce(ws),
    shares ?? getBoardShares(ws, strict),
    lockedKitThings(ws),
  ]);
  const allDashboardRoles = objectRoles(ws, viewer, "dashboard", dashboards, all);
  // A locked Starter Kit's Dashboards are closed to everyone (kit-lock.ts).
  const roles = new Map([...allDashboardRoles].filter(([id]) => includeLocked || !locked.dashboard.has(id)));
  // Only the introductions of dashboards the viewer sees are opened (they are sealed with the Workspace Key, spec 0028).
  return (await openRows("dashboards", ws, dashboards.filter((d) => roles.has(d.id)))).map((d) => ({ ...withoutLineage(d), role: roles.get(d.id)! }));
}

// Read page by page: above 1,000 dashboards a dropped row would hide one the viewer sees. `strict`: a failed page throws.
function readDashboards(ws: string, strict: boolean) {
  return allRows<Dashboard & { workspace_id: string }>((from, to) => { const q = db().from("dashboards").select("*").eq("workspace_id", ws).order("id").range(from, to); return strict ? mustRead(q, STRICT_WORDS) : q; });
}

/** A deck with the viewer's role on it. */
/** `archived_at` set: an Archived Deck, which lists leave out; access is unchanged. */
export type DeckAccess = { id: number; name: string; owner_id: string; updated_at: string; archived_at: string | null; role: "owner" | ShareRole };

/** Decks of the current workspace the viewer owns or that were shared with them (directly or through a Group).
 * `shares` saves reading them again when the caller already has them. */
export async function visibleDecks(ws: string, viewer: string, shares?: ExpandedShares, strict = false, includeLocked = false): Promise<DeckAccess[]> {
  const [decks, all, locked] = await Promise.all([
    strict ? readDecks(ws, true) : decksOnce(ws),
    shares ?? getBoardShares(ws, strict),
    lockedKitThings(ws),
  ]);
  const allDeckRoles = objectRoles(ws, viewer, "deck", decks, all);
  // A locked Starter Kit's Decks are closed to everyone (kit-lock.ts).
  const roles = new Map([...allDeckRoles].filter(([id]) => includeLocked || !locked.deck.has(id)));
  // Newest first; the id breaks a tie so the order is the same on every read.
  return decks.filter((d) => roles.has(d.id)).sort((a, b) => (a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : a.id - b.id)).map((d) => ({ id: d.id, name: d.name, owner_id: d.owner_id, updated_at: d.updated_at, archived_at: d.archived_at, role: roles.get(d.id)! }));
}

// Read page by page in id order (unique and never changed by an edit, so no page repeats or skips a deck while it is read;
// updated_at would move a deck between pages), then newest first in memory; `strict`: a failed page throws.
function readDecks(ws: string, strict: boolean) {
  return allRows<{ id: number; name: string; owner_id: string; updated_at: string; archived_at: string | null; workspace_id: string }>((from, to) => { const q = db().from("decks").select("id, name, owner_id, updated_at, archived_at, workspace_id").eq("workspace_id", ws).order("id").range(from, to); return strict ? mustRead(q, STRICT_WORDS) : q; });
}

/** Every Token of a workspace with what decides whether a Stand-in's is still valid. */
export async function tokenFacts(ws: string, strict = false) {
  return strict ? readTokens(ws, true) : (await tokensOnce(ws)).map((t) => ({ ...t }));
}

function readTokens(ws: string, strict: boolean) {
  return allRows<{ id: number; metric_id: number; submitter_id: string; stand_in_id: string | null; stands_in_for: string | null; expires_at: string | null; created_at: string; workspace_id: string }>((from, to) => {
    const q = db().from("tokens").select("id, metric_id, submitter_id, stand_in_id, stands_in_for, expires_at, created_at, workspace_id").eq("workspace_id", ws).order("id").range(from, to);
    return strict ? mustRead(q, STRICT_WORDS) : q;
  });
}

/** The metrics of the current workspace the viewer sees (decided by the core). */
export async function visibleMetricIds(ws: string, viewer: string, metrics: Metric[]): Promise<Set<number>> {
  return visibleMetricIdsRead(ws, viewer, metrics, false);
}

/** The same answer as `visibleMetricIds`, but any failed read throws instead of counting as "nothing there". For a caller that
 * WRITES on the strength of "this person does not see it" (the Offers sweep): a brief database error must never look like lost sight. */
export async function visibleMetricIdsStrict(ws: string, viewer: string, metrics: Metric[]): Promise<Set<number>> {
  return visibleMetricIdsRead(ws, viewer, metrics, true);
}

async function visibleMetricIdsRead(ws: string, viewer: string, metrics: Metric[], strict: boolean): Promise<Set<number>> {
  return seenWith(ws, viewer, metrics, strict, await sharesOfPerson(ws, viewer, strict));
}

/** The Metrics, dashboards and decks the viewer sees, from one read of Shares, Groups, dashboards and decks (each of the
 * three used to read them again). The same three answers as visibleMetricIds, visibleDashboards and visibleDecks. */
export async function visibleSight(ws: string, viewer: string, metrics: Metric[]): Promise<{ seen: Set<number>; dashboards: DashboardAccess[]; decks: DeckAccess[] }> {
  const shares = await sharesOfPerson(ws, viewer, false);
  const [seen, dashboards, decks] = await Promise.all([seenWith(ws, viewer, metrics, false, shares), visibleDashboards(ws, viewer, shares), visibleDecks(ws, viewer, shares)]);
  return { seen, dashboards, decks };
}

// What the boards show, by their ids joined with commas: people who see the same boards share one read in a render.
async function readWidgets(ws: string, ids: string) {
  return await db().from("widgets").select("metric_ids, settings, workspace_id").eq("workspace_id", ws).in("dashboard_id", ids.split(",").map(Number));
}
async function readDeckDocuments(ws: string, ids: string) {
  return await db().from("decks").select("document, made, workspace_id").eq("workspace_id", ws).in("id", ids.split(",").map(Number));
}

/** The Metrics one person sees, given their Shares (sharesOfPerson). */
async function seenWith(ws: string, viewer: string, metrics: Metric[], strict: boolean, shares: ExpandedShares): Promise<Set<number>> {
  const [tokens, dashboards, decks] = await Promise.all(strict ? [readTokens(ws, true), readDashboards(ws, true), readDecks(ws, true)] : [tokensOnce(ws), dashboardsOnce(ws), decksOnce(ws)]);
  // Owned and shared alike: an owner sees every Metric on their own dashboard or deck (#2949).
  const dashIds = [...objectRoles(ws, viewer, "dashboard", dashboards, shares).keys()].join(",");
  const deckIds = [...objectRoles(ws, viewer, "deck", decks, shares).keys()].join(",");
  const none = { data: [], error: null };
  const [{ data: widgets, error: widgetsError }, { data: docs, error: docsError }] = await Promise.all([
    dashIds ? (strict ? readWidgets(ws, dashIds) : widgetsOnce(ws, dashIds)) : none,
    deckIds ? (strict ? readDeckDocuments(ws, deckIds) : deckDocumentsOnce(ws, deckIds)) : none,
  ]);
  if (strict && (widgetsError || docsError)) throw new Error(STRICT_WORDS);
  const seen = visibleMetricIdsFrom(ws, viewer, {
    metrics: metrics.map((m) => { const w = (m as Metric & { workspace_id?: string }).workspace_id; return w === undefined ? { ...m, workspace_id: "" } : (m as Metric & { workspace_id: string }); }),
    tokens,
    shares,
    dashboardWidgets: widgets ?? [],
    deckDocuments: docs ?? [],
  });
  // A Guest never sees a calculated Metric over offered numbers that lack Beyond members (spec 0104 ticket 5). Only narrows; fails closed.
  if (!metrics.some((m) => m.uses_offered_inputs)) return seen;
  if ((await roleIn(ws, viewer, true)) !== "guest") return seen;
  for (const id of await hiddenFromOutsiders(ws, metrics)) seen.delete(id);
  return seen;
}

/** What is not made yet, as its rows would be, under ids no stored row has (below 0): for saying who will see what
 * before it is made (a Set up from a Pack). */
export type PlannedRows = {
  metrics: Metric[];
  tokens: { metric_id: number; submitter_id: string }[];
  shares: { object_type: "metric" | "dashboard"; object_id: number; user_id: string; role: ShareRole }[];
  dashboards: { id: number; owner_id: string }[];
  widgets: { dashboard_id: number; metric_ids: number[]; settings: WidgetSettings }[];
};

/** What each of many people sees, with the facts read once: the dashboards they may open (as `visibleDashboards`)
 * and the Metrics (as `visibleMetricIds`). For saying who will not see something; decided by the same rules.
 * `planned` adds rows that are not stored, so the same rules answer for what would be made. */
export async function visibilityOfMany(ws: string, metrics: Metric[], planned?: PlannedRows, leaveOut?: { dashboards?: ReadonlySet<number>; decks?: ReadonlySet<number>; standIns?: boolean }, blank?: { dashboards?: ReadonlySet<number>; decks?: ReadonlySet<number> }): Promise<(person: string) => { dashboards: Set<number>; metrics: Set<number> }> {
  const [storedTokens, storedShares, { data: storedDashboards }, { data: allDecks }] = await Promise.all([
    tokenFacts(ws), getShares(ws),
    db().from("dashboards").select("id, owner_id, workspace_id").eq("workspace_id", ws),
    db().from("decks").select("id, owner_id, workspace_id").eq("workspace_id", ws),
  ]);
  const here = <T extends object>(rows: T[] = []) => rows.map((r) => ({ ...r, workspace_id: ws }));
  // `leaveOut.standIns`: sight that comes from a Stand-in Token alone ends with the standing in.
  const tokens = [...storedTokens.filter((t) => !(leaveOut?.standIns && t.stands_in_for)), ...here(planned?.tokens)];
  const shares = [...storedShares, ...here(planned?.shares?.map((s, i) => ({ ...s, id: -(i + 1) })))];
  // `leaveOut`: objects the person is about to own (#2958). They stay in the computation, with their Shares, Groups and Tokens intact,
  // but without an owner: the person's sight from them then comes only from what was given to them, as the hand-over leaves it (it
  // deletes only the leaver's Shares, never the successor's). Dropping the objects whole would also drop a Share of them to the person.
  const unowned = <T extends { id?: unknown; owner_id?: unknown }>(rows: T[], ids?: ReadonlySet<number>) => ids?.size ? rows.map((r) => (ids.has(r.id as number) ? { ...r, owner_id: "" } : r)) : rows;
  const dashboards = unowned([...(storedDashboards ?? []), ...here(planned?.dashboards)], leaveOut?.dashboards);
  // Every dashboard and deck: an owner sees what their own shows (#2949), not only what is shared.
  const decks = unowned(allDecks ?? [], leaveOut?.decks);
  // `blank`: boards whose contents give nobody sight (#2958): for working out what stays visible once these boards no longer show a
  // Metric. The boards themselves stay (their Shares still open them); only what they show is left out, for everyone.
  const [sharedDash, sharedDecks] = [dashboards.map((d) => d.id as number).filter((id) => !blank?.dashboards?.has(id)), decks.map((d) => d.id as number).filter((id) => !blank?.decks?.has(id))];
  const [{ data: storedWidgets }, { data: docs }] = await Promise.all([
    sharedDash.length ? db().from("widgets").select("dashboard_id, metric_ids, settings, workspace_id").eq("workspace_id", ws).in("dashboard_id", sharedDash) : Promise.resolve({ data: [] }),
    sharedDecks.length ? db().from("decks").select("id, document, made, workspace_id").eq("workspace_id", ws).in("id", sharedDecks) : Promise.resolve({ data: [] }),
  ]);
  const widgets = [...(storedWidgets ?? []), ...here(planned?.widgets)];
  const facts = { metrics: [...metrics.map((m) => ({ ...m, workspace_id: (m as Metric & { workspace_id?: string }).workspace_id ?? "" })), ...here(planned?.metrics)], tokens, shares };
  return (person) => {
    const dash = objectRoles(ws, person, "dashboard", dashboards ?? [], shares);
    const deck = objectRoles(ws, person, "deck", decks ?? [], shares);
    const sees = (roles: ReadonlyMap<number, string>, id: number) => roles.has(id);
    return {
      dashboards: new Set(dash.keys()),
      metrics: visibleMetricIdsFrom(ws, person, { ...facts, dashboardWidgets: widgets.filter((w) => sees(dash, w.dashboard_id)), deckDocuments: (docs ?? []).filter((d) => sees(deck, d.id)) }),
    };
  };
}

/** The parts of CanvasData that are per Metric and can be large: values, Breakdowns, Target Series, Projections. */
export type CanvasSeries = Pick<CanvasData, "series" | "breakdowns" | "targets" | "projections" | "condensed" | "totalLists">;

/** Which Metrics' series a page sends: some ids, or chosen from the visible Metrics (in the order they are listed). */
export type SeriesOf = number[] | ((visible: Metric[]) => number[]);

/** Most Metrics one request for series may name; a canvas asks for the few it is about to draw. */
export const MAX_SERIES_REQUEST = 200;

/** Series, Breakdowns, Target Series and Projections of some visible Metrics, with the visible inputs of the Derived
 * ones among them (comparisons resolve through them). A Metric with no values gets an empty series, so a missing
 * key always means "not sent". Only what is asked for is read from the database. */
export async function seriesFor(ws: string, metrics: Metric[], visible: Set<number>, ids: Iterable<number>): Promise<CanvasSeries> {
  const wanted = withInputs(metrics, [...ids].filter((id) => visible.has(id))).filter((id) => visible.has(id));
  if (!wanted.length) return { series: {}, breakdowns: {}, targets: {}, projections: {}, condensed: {} };
  // Derived values are computed from all their inputs, also ones the person does not see; only visible series go out.
  // A Total is worked out for what this person sees: a period only where they see every part counted, unless it is open.
  const aims: Record<number, Point[]> = {};
  const byId = new Map(metrics.map((m) => [m.id, m]));
  const [series, breakdowns, { targets, projections }, condensed] = await Promise.all([getSeriesOf(ws, metrics, wanted, {}, { sees: (id) => visible.has(id), aims }), getBreakdowns(ws, wanted), getSeriesValues(ws, wanted), condensedFor(ws, wanted, "display")]);
  // A Total whose target is its parts' added up has that one, never a series stored under its own name.
  for (const id of wanted) if (byId.get(id)!.total?.targets === "parts") targets[id] = aims[id] ?? [];
  const sent = Object.fromEntries(wanted.map((id) => byId.get(id)!).map((m) => [m.slug, series[m.slug] ?? []]));
  // `wanted` holds visible ids only, so a list is made only for a Total this person sees.
  const totalLists = await seenLists(ws, metrics, wanted, (id) => visible.has(id), sent);
  return {
    series: sent,
    ...(Object.keys(totalLists).length ? { totalLists } : {}),
    breakdowns,
    targets,
    projections,
    // Only the visible Metrics' Condensed Values go out, like their series (`wanted` holds visible ids only).
    condensed,
  };
}

/** More series for a canvas that is open: the Metrics a person just placed or picked. Only Metrics they see; ids
 * come from a browser, so they are checked as whole numbers and capped. */
export async function canvasSeries(actor: Actor, ids: unknown): Promise<CanvasSeries> {
  if (!Array.isArray(ids) || ids.length > MAX_SERIES_REQUEST || !ids.every((id) => Number.isSafeInteger(id) && id > 0)) throw new Forbidden("Ask for at most 200 Metrics by id.");
  const ws = actor.workspaceId;
  const metrics = await getOrdinaryMetrics(ws, { ids: ids as number[] });
  const visible = await visibleMetricIds(ws, actor.personId, metrics);
  return seriesFor(ws, metrics, visible, ids as number[]);
}

/** The people a person may be shown by name. A Member, Admin or Owner: everyone in the Workspace. A Guest sees only
 * themselves: a Guest does not see who else is in the Workspace (GLOSSARY: Guest; owner decision on #549, ticket
 * #560), not even the owners of what is shared with them, so everything that names people goes through here and reads
 * "Someone" for the rest. Never anyone's email or Slack handle (peopleIn). `loaded` is the Workspace's people when the
 * caller has them already. */
export async function peopleFor(actor: Pick<Actor, "workspaceId" | "personId" | "role">, loaded?: Profile[]): Promise<Profile[]> {
  const people = loaded ?? (await peopleIn(actor.workspaceId));
  return actor.role === "guest" ? people.filter((p) => p.id === actor.personId) : people;
}

/** For a Guest, a function that hides other people's names in text Ziffr itself wrote (an approval request saying who
 * sent a late value): they read "Someone" (peopleFor, ticket #560). Anyone else gets the text as it is. */
export async function systemTextFor(actor: Pick<Actor, "workspaceId" | "personId" | "role">): Promise<(text: string, system: boolean) => string> {
  if (actor.role !== "guest") return (text) => text;
  const hide = nameHider((await peopleToHide(actor.workspaceId)).filter((p) => p.id !== actor.personId));
  return (text, system) => (system ? hide(text) : text);
}

/** Widget and slide templates as the canvas offers them: one a Pack installed carries the Pack's name, and nothing else
 * of the install. Only for people who are not Guests; the name is what the Pack's installer saw and confirmed. */
async function underPackNames(ws: string, rows: (TeamTemplate & { pack_install_id: number | null })[]): Promise<TeamTemplate[]> {
  const ids = [...new Set(rows.flatMap((r) => (r.pack_install_id === null ? [] : [r.pack_install_id])))];
  const { data } = ids.length ? await db().from("pack_installs").select("id, manifest").eq("workspace_id", ws).in("id", ids) : { data: [] };
  const names = new Map((data ?? []).map((i) => [Number(i.id), String((i.manifest as { name?: unknown } | null)?.name ?? "")]));
  return rows.map(({ pack_install_id, ...t }) => {
    const pack = pack_install_id === null ? undefined : names.get(Number(pack_install_id));
    return (pack ? { ...t, pack } : t) as TeamTemplate;
  });
}

/** The note extract of each visible Rating's latest period, by Metric id; none when no Rating is visible. Each entry keeps its period and the
 * note's id (a Snapshot keeps the words with both, so erasing the note for good can find them). The reading is `liveGoalNotes`'. */
async function goalNotes(actor: Actor, visible: Metric[], series: CanvasData["series"]): Promise<CanvasData["goals"] | undefined> {
  const { ratedValues, isNotApplicable } = await import("./rating-reader");
  const ratings = visible.filter((m) => m.kind === "rating");
  if (!ratings.length) return undefined;
  // The series leave Not applicable out (rating-reader.ts), so a Rating whose latest answer is one would read as "no check-in" or show an earlier Step. The latest
  // observation is read for the Ratings the viewer sees only (the list is already sight-checked; a period waiting for approval or rejected is not read either)
  // and, when it is Not applicable and not older than the series, the entry says so (`na`) and takes that period, so its note is the note of that period.
  const { getRecentObservations } = await import("./workspace-data");
  const latest = new Map<number, { period: string; value: number }>();
  for (const o of await getRecentObservations(actor.workspaceId, 1, ratings.map((m) => m.id))) {
    const had = latest.get(o.metric_id);
    if (!had || o.period_start > had.period) latest.set(o.metric_id, { period: o.period_start, value: o.value });
  }
  const entries: NonNullable<CanvasData["goals"]> = {};
  for (const m of ratings) {
    const step = ratedValues(series[m.slug] ?? []).at(-1)?.period;
    const a = latest.get(m.id);
    if (a && isNotApplicable(a.value) && a.period >= (series[m.slug]?.at(-1)?.period ?? "")) entries[m.id] = { note: null, period: a.period, na: true };
    else if (step) entries[m.id] = { note: null, period: step };
  }
  if (!Object.keys(entries).length) return undefined;
  return liveGoalNotes(actor, entries);
}

/** How many Goal entries are looked up for a note at one time; the rest keep their Step and period and show no note. */
export const GOAL_NOTE_LOOKUPS = 200;

/** The goals with the note extract of each entry's period read now, for this person only: the sight-checked Value Notes (a Guest reads no
 * other person's name in them; a note erased for good or removed is gone). What a live Dashboard or Deck shows, and what a new Snapshot copies. One query finds which Ratings have any note in their period; only
 * those are read (in parallel). An entry without a period gets none and does not use up a place; entries beyond `GOAL_NOTE_LOOKUPS` are kept
 * without a note, never dropped. */
export async function liveGoalNotes(actor: Actor, goals: NonNullable<CanvasData["goals"]>): Promise<NonNullable<CanvasData["goals"]>> {
  const { currentValueNotes } = await import("./value-notes");
  const { firstSentence } = await import("./goal-tile");
  const out: NonNullable<CanvasData["goals"]> = {};
  const withPeriod: [number, string][] = [];
  for (const [key, g] of Object.entries(goals)) {
    const id = Number(key);
    out[id] = { note: null, ...(g.period ? { period: g.period } : {}), ...(g.na ? { na: true as const } : {}) };
    if (g.period && withPeriod.length < GOAL_NOTE_LOOKUPS) withPeriod.push([id, g.period]);
  }
  if (!withPeriod.length) return out;
  const { data, error } = await db().from("value_notes").select("metric_id, period_start").eq("workspace_id", actor.workspaceId)
    .in("metric_id", withPeriod.map(([id]) => id)).in("period_start", [...new Set(withPeriod.map(([, p]) => p))]).is("note_id", null).is("proposal", null);
  if (error) throw new Error("The notes could not be read.");
  const has = new Set((data ?? []).map((r) => `${r.metric_id}:${r.period_start}`));
  await Promise.all(withPeriod.filter(([id, p]) => has.has(`${id}:${p}`)).map(async ([id, p]) => {
    const notes = (await currentValueNotes(actor, id, [p]))[p] ?? [];
    const note = firstSentence(notes[0]?.words);
    out[id] = { note, period: p, ...(goals[id]?.na ? { na: true as const } : {}), ...(note ? { noteId: notes[0].id } : {}) };
  }));
  return out;
}

// The chat mark is an extra: a count that fails is logged and left out, the page is drawn without it.
async function noteCounts(reader: Actor, metricIds: number[], series: Record<string, Point[]>): Promise<Record<number, number> | undefined> {
  try {
    const { countNotesOfMetrics } = await import("./value-notes");
    return await countNotesOfMetrics(reader, metricIds, series);
  } catch (error) {
    console.error("The notes could not be counted:", error instanceof Error ? error.message : "unknown");
    return undefined;
  }
}

/** Visible metrics + people + the series of the Metrics the page draws: everything a canvas starts from.
 * `keepNoteId` keeps each Goal note's id for the code that makes a stored copy; every other reader leaves it out. Without
 * `seriesOf` every visible Metric's series is sent; pages pass the ones they show, and fetch more with canvasSeries.
 * `noteCounts` adds `openNotes`, for the pages whose Widgets draw the chat mark (Dashboard, presenting, Home) and no copy. */
export async function getCanvasData(ws: string, viewer: string, opts: { seriesOf?: SeriesOf; keepNoteId?: boolean; cells?: readonly number[]; noteCounts?: boolean } = {}): Promise<CanvasData> {
  const [metrics, people, actions, tokens, { data: templates }, { data: themes }, myRole, groups, { data: states }, yearStart, numberStyle, attainmentMethod, { data: designRows }, look] = await Promise.all([
    getOrdinaryMetrics(ws, { ids: [...(opts.cells ?? []), ...(Array.isArray(opts.seriesOf) ? opts.seriesOf : [])] }), peopleIn(ws),
    // The canvas only counts the Actions still open; who may read which is decided below. A Checklist Task has no Metric and counts nowhere.
    getActions(ws).then((all) => (all as (Action & { workspace_id: string })[]).filter((a) => a.metric_id !== null && a.status !== "closed")),
    tokenFacts(ws),
    // Dashboard Templates stay out: a canvas never uses them, and their widgets can be large.
    db().from("team_templates").select("id, owner_id, kind, name, description, view, slots, body, w, h, updated_at, pack_install_id").eq("workspace_id", ws).in("kind", ["widget", "slide"]).order("name"),
    db().from("themes").select("id, owner_id, name, tokens, slides, is_default, updated_at").eq("workspace_id", ws).order("id"),
    roleIn(ws, viewer),
    getGroups(ws),
    db().from("period_states").select("metric_id, period_start, state, so_far").eq("workspace_id", ws).in("state", ["approval", "locked", "submitted"]),
    yearStartOf(ws),
    numberStyleOf(ws),
    attainmentMethodOf(ws),
    // The Workspace's View Designs to choose from (spec 0024): names and checked files, no values.
    db().from("view_designs").select("id, name, body").eq("workspace_id", ws).order("id"),
    workspaceSettingsOf(ws),
  ]);
  const teamFontSet = fontSet(look?.font_set)?.key;
  const ids = await visibleMetricIds(ws, viewer, metrics);
  const guest = !myRole || myRole === "guest";
  // A Guest is never given the Allowed range (spec 0107): cut here, so no Dashboard, Deck or Snapshot made from this carries it.
  const visible = metrics.filter((m) => ids.has(m.id)).map((m) => (guest ? withoutAllowedRange(m) : m));
  // A Guest's canvas names only themselves (peopleFor), not the Workspace.
  const named = await peopleFor({ workspaceId: ws, personId: viewer, role: guest ? "guest" : "member" }, people);
  const wanted = opts.seriesOf === undefined ? [...ids] : typeof opts.seriesOf === "function" ? opts.seriesOf(visible) : opts.seriesOf;
  const { series, breakdowns, targets, projections, condensed, totalLists } = await seriesFor(ws, metrics, ids, wanted);
  // The Goal tiles' note lines: the first sentence of the latest standing note of each Rating the viewer sees (spec 0122), read through the sight-checked Value Notes.
  const reader = { workspaceId: ws, personId: viewer, role: guest ? "guest" : ((myRole as Actor["role"] | null) ?? "member") } as Actor;
  const [goals, openNotes, unapproved, provisional] = await Promise.all([
    goalNotes(reader, visible, series),
    // Only of the Metrics drawn, and only those this viewer reads.
    opts.noteCounts ? noteCounts(reader, wanted.filter((id) => ids.has(id)), series) : undefined,
    // A Total's period is not approved yet while one of its parts' is not (spec 0058).
    unapprovedTotals(ws, visible.map((metric) => ({ metric, points: series[metric.slug] ?? [] }))),
    // Everyone who can see the numbers sees provisional ones too (spec 0149): only of the Metrics this viewer sees.
    shownProvisional(ws, [...ids], false, (id) => ids.has(id)),
  ]);
  // A running total is not final either, and reads "so far" (spec 0077). Only of the Metrics the viewer sees.
  const soFar = byMetric((states ?? []).filter((r) => r.so_far), "submitted", ids);
  const waiting = byMetric(states, "approval", ids);
  for (const [id, periods] of Object.entries(soFar)) waiting[Number(id)] = [...(waiting[Number(id)] ?? []), ...periods];
  const owners = new Map(metrics.map((m) => [m.id, m.owner_id]));
  const canRead = threadReader(viewer, groups, (id) => owners.get(id), ws, ids);
  const openActions: Record<number, number> = {};
  for (const a of actions) if (a.metric_id !== null && ids.has(a.metric_id) && canRead(a)) openActions[a.metric_id] = (openActions[a.metric_id] ?? 0) + 1;
  return {
    viewer,
    notSetUp: [...(await unreachableSources({ workspaceId: ws }))],
    ...(ws === DEMO_WORKSPACE_ID ? { ticketsOffered: true } : {}),
    // A formula goes to the browser only to someone who sees every Metric it names.
    // A Total that shows this person no number says why.
    metrics: await withTotalNotes(ws, withoutUnseenInputs(visible, new Set(visible.map((m) => m.slug))), (id) => ids.has(id)),
    series,
    people: named,
    openActions,
    ...(openNotes ? { openNotes } : {}),
    breakdowns,
    targets,
    projections,
    condensed,
    ...(totalLists ? { totalLists } : {}),
    templates: guest ? [] : await underPackNames(ws, (templates ?? []) as (TeamTemplate & { pack_install_id: number | null })[]),
    // Guests place nothing; a row that no longer passes the checks is never sent.
    designs: myRole && myRole !== "guest" ? (designRows ?? []).flatMap((r) => { const c = checkViewDesignValue(r.body); return c.ok ? [{ id: Number(r.id), name: String(r.name), body: c.design }] : []; }) : [],
    // A stored logo that fails today's logo checks is shown as no logo (never deleted): the canvas draws it in an img.
    // Font ids as they are offered today, so the Theme editor shows and saves what is drawn.
    themes: ((themes ?? []) as Theme[]).map((t) => ({ ...t, tokens: withCurrentFonts(t.tokens), ...(t.slides?.logo ? { slides: { ...t.slides, logo: cleanLogo(t.slides.logo) } } : {}) })),
    // Only a key Ziffr knows, and nothing where none is set (GLOSSARY: Font Set).
    ...(teamFontSet ? { teamFontSet } : {}),
    // Owners and admins manage themes (GLOSSARY: Workspace Role).
    canEditThemes: myRole === "owner" || myRole === "admin",
    // A Guest shares nothing (GLOSSARY: Workspace Role), so of the Groups they get only the ones they are in, and of
    // their members only themselves: never who else is in which (AGENTS.md rule 3).
    groups: guest ? groups.filter((g) => g.members.includes(viewer)).map((g) => ({ ...g, members: [viewer] })) : groups,
    // A Total may wait for its own periods and for periods of its parts: both are kept.
    pending: withAlso(waiting, unapproved),
    ...(Object.keys(soFar).length ? { soFar } : {}),
    ...(Object.keys(provisional).length ? { provisional } : {}),
    locked: byMetric(states, "locked", ids),
    yearStart,
    numberStyle,
    attainmentMethod,
    // What the plan includes of the paid Analyses and Recipes: the same for everyone, so a saved paid result can be drawn dated and a Recipe left unrun (spec 0116).
    plan: await (await import("./analyses-plan")).analysesPlanOf(ws),
    ...(goals ? { goals: opts.keepNoteId ? goals : Object.fromEntries(Object.entries(goals).map(([id, g]) => { const rest = { ...g }; delete rest.noteId; return [id, rest]; })) } : {}), // the note id only for what makes a copy (Snapshot, frozen View Link): a page never gets it. lazy: Feature Access reaches the Prompt code, and a static import would load that too early
    // Who submits, only for the Metrics the viewer sees: another Metric's id and its people are not theirs to know, and a Guest sees only themselves.
    submitters: (tokens ?? []).filter((t) => ids.has(t.metric_id) && (!guest || t.submitter_id === viewer)).reduce<Record<number, string[]>>((acc, t) => (((acc[t.metric_id] ??= []).includes(t.submitter_id) || acc[t.metric_id].push(t.submitter_id)), acc), {}),
  };
}

/** The Workspace's Metrics and series (getAllSeries) as one person reads them: each Total worked out for what they see,
 * with its added-up targets where it takes them, and why it shows them no number. A Total's list names only the Metrics
 * they see. */
export async function allSeriesFor(actor: Actor, opts: { points?: number; slugs?: readonly string[]; ids?: readonly number[] } = {}) {
  const out = await allSeriesRead(actor, opts);
  // A Guest is never given the Allowed range (spec 0107), here at the source of every page that reads Metrics and series.
  return actor.role === "guest" ? { ...out, metrics: out.metrics.map(withoutAllowedRange) } : out;
}

async function allSeriesRead(actor: Actor, opts: { points?: number; slugs?: readonly string[]; ids?: readonly number[] }) {
  const ws = actor.workspaceId;
  const metrics = await getOrdinaryMetrics(ws, { slugs: opts.slugs, ids: opts.ids });
  if (!metrics.some((m) => m.total)) return getAllSeries(ws, opts);
  const seen = await visibleMetricIds(ws, actor.personId, metrics);
  const sees = (id: number) => seen.has(id);
  const aims: Record<number, Point[]> = {};
  const out = await getAllSeries(ws, { ...opts, reader: { sees, aims } });
  // A Total's formula only names its Metrics for the core's rules: those the person does not see leave it here.
  const slugs = new Set(out.metrics.filter((m) => sees(m.id)).map((m) => m.slug));
  const named = out.metrics.map((m) => (m.total ? withoutUnseenInputs([m], slugs)[0] : m));
  return { ...out, metrics: await withTotalNotes(ws, named, sees), targets: { ...out.targets, ...aims } };
}

/** What one Metric's page reads (allSeriesFor, by the same rules): every Metric of the Workspace, but series, targets and
 * Condensed Values only of this one and what it is computed from. Like allSeriesFor it does not say whether the person
 * sees the Metric: the page asks visibleMetricIds before it shows a number. */
export async function metricSeriesFor(actor: Actor, slug: string) {
  return allSeriesFor(actor, { slugs: [slug] });
}

/** The forecasts (GLOSSARY: Forecast) of one Metric, for its chart: none unless the person sees the Metric. */
export async function forecastsFor(actor: Actor, slug: string): Promise<Point[]> {
  const metrics = await getMetrics(actor.workspaceId);
  const metric = metrics.find((m) => m.slug === slug);
  if (!metric || !(await visibleMetricIds(actor.workspaceId, actor.personId, metrics)).has(metric.id)) return [];
  return (await getForecastSeries(actor.workspaceId, metrics, [metric.id]))[slug] ?? [];
}

/** The Provisional values (spec 0149) of those of these Metrics the person sees; nothing is told of any other. */
export async function provisionalFor(actor: Actor, ids: readonly number[]) {
  const wanted = new Set(ids);
  if (!wanted.size) return {};
  const metrics = await getMetrics(actor.workspaceId);
  const seen = await visibleMetricIds(actor.workspaceId, actor.personId, metrics);
  return shownProvisional(actor.workspaceId, [...wanted].filter((id) => seen.has(id)), false, (id) => seen.has(id));
}

/** What sharing these metrics would show each person or Group that they cannot see on their own: they don't
 * own them, don't submit to them, and they were not shared with them directly. Keys: person id, or "g<id>". */
export async function revealedBy(ws: string, metricIds: number[], ownerId: string): Promise<Record<string, string[]>> {
  metricIds = metricIds.filter(Number.isInteger); // a malformed marker names no Metric
  const [people, groups, raw, tokens, all] = await Promise.all([peopleIn(ws), getGroups(ws), getRawShares(ws), tokenFacts(ws), getMetrics(ws)]);
  // Only the ones asked about; getMetrics has opened the sealed names.
  const metrics = all.filter((m) => metricIds.includes(m.id));
  const shares = expandGroupShares(ws, raw, groups);
  // Who sees each Metric on their own, collected once and looked up per person and Metric: searching every Token and
  // share for each pair took people × Metrics × (Tokens + shares) steps.
  const key = (person: string, metricId: number) => `${metricId}\u0000${person}`;
  const seen = new Set<string>();
  for (const t of tokens) if (tokenValid(t, tokens)) seen.add(key(t.submitter_id, t.metric_id));
  for (const s of shares) if (s.object_type === "metric") seen.add(key(s.user_id, s.object_id));
  const own = (person: string, m: { id: number; owner_id: string }) => m.owner_id === person || seen.has(key(person, m.id));
  const out: Record<string, string[]> = {};
  for (const p of people) if (p.id !== ownerId) out[p.id] = metrics.filter((m) => !own(p.id, m)).map((m) => m.name as string);
  for (const g of groups) out[`g${g.id}`] = metrics.filter((m) => g.members.some((u) => u !== ownerId && !own(u, m))).map((m) => m.name);
  return out;
}

/** What can be shared and asked about. */
export type ObjectType = "metric" | "dashboard" | "deck";
/** Who can see something, and why. */
export type Audience = { person: string; how: string[] }[];

/** Everyone who can see a metric, dashboard or deck, and why (GLOSSARY: Share, Group, Token). */
export async function audience(ws: string, type: ObjectType, id: number, viewer: string, role?: Actor["role"]): Promise<{ owner: string; people: Audience } | null> {
  const table = type === "metric" ? "metrics" : type === "deck" ? "decks" : "dashboards";
  const { data: obj } = await db().from(table).select("owner_id").eq("workspace_id", ws).eq("id", id).maybeSingle();
  if (!obj) return null;
  const [people, groups, stored, byItem, tokens] = await Promise.all([peopleIn(ws), getGroups(ws), getRawShares(ws), type === "metric" ? getItemShares(ws, false, { metricId: id }) : [], tokenFacts(ws)]);
  const raw = [...stored, ...byItem];
  const how = new Map<string, string[]>(people.map((p) => [p.id, []]));
  const add = (person: string, why: string) => how.get(person)?.push(why);
  add(obj.owner_id, "owner");
  const roleWord = (r: string) => (r === "editor" ? "Editor" : "Viewer");
  const sharesOf = (t: string, oid: number) => raw.filter((s) => s.object_type === t && s.object_id === oid);
  for (const s of sharesOf(type, id)) {
    if (s.user_id) add(s.user_id, `shared as ${roleWord(s.role)}`);
    if (s.group_id) {
      const g = groups.find((x) => x.id === s.group_id);
      for (const u of g?.members ?? []) add(u, `${roleWord(s.role)} through ${g!.name}`);
    }
  }
  // A Token, a dashboard or a deck gives no sight of a Hierarchy cell (visibility.ts), so none of them is named for one.
  if (type === "metric" && !(await cellsAmong(ws, [id])).has(id)) {
    for (const t of tokens ?? []) if (t.metric_id === id && tokenValid(t, tokens ?? [])) add(t.submitter_id, t.stands_in_for ? "stand-in" : "submits values");
    // Dashboards and decks that show it, and whoever they are shared with.
    // Page by page in id order: a plain read stops at 1,000 rows, and a missing row would make a person look as if they had less access.
    // A failed page throws (mustRead) instead of reading as an empty one.
    const [widgetRows, dashboards, decks] = await Promise.all([
      allRows<{ dashboard_id: number | null; metric_ids: number[]; settings: Parameters<typeof widgetMetricIds>[1] }>((from, to) => mustRead(db().from("widgets").select("dashboard_id, metric_ids, settings").eq("workspace_id", ws).not("dashboard_id", "is", null).order("id").range(from, to), STRICT_WORDS)),
      allRows<{ id: number; name: string; owner_id: string }>((from, to) => mustRead(db().from("dashboards").select("id, name, owner_id").eq("workspace_id", ws).order("id").range(from, to), STRICT_WORDS)),
      allRows<{ id: number; name: string; owner_id: string; document: unknown; made: unknown }>((from, to) => mustRead(db().from("decks").select("id, name, owner_id, document, made").eq("workspace_id", ws).order("id").range(from, to), STRICT_WORDS)),
    ]);
    // Only dashboards and decks the viewer can see are named.
    const [myDash, myDecks] = await Promise.all([visibleDashboards(ws, viewer), visibleDecks(ws, viewer)]);
    const via = (t: "dashboard" | "deck", oid: number, name: string, ownerId: string) => {
      const known = t === "dashboard" ? myDash.some((d) => d.id === oid) : myDecks.some((d) => d.id === oid);
      const label = known ? `on the ${t} ${name}` : `on a ${t} you can't see`;
      add(ownerId, label);
      for (const s of sharesOf(t, oid)) {
        if (s.user_id) add(s.user_id, label);
        if (s.group_id) for (const u of groups.find((x) => x.id === s.group_id)?.members ?? []) add(u, label);
      }
    };
    for (const d of dashboards) if (widgetRows.some((w) => w.dashboard_id === d.id && widgetMetricIds(w.metric_ids, w.settings).includes(id))) via("dashboard", d.id, d.name, d.owner_id);
    for (const d of decks) if (deckMetricIds(d.document, d.made).includes(id)) via("deck", d.id, d.name, d.owner_id);
  }
  // A Guest does not see who else is in the Workspace (peopleFor): of the audience only their own line, and the owner
  // is not named (the viewer's own id when it is theirs, otherwise none).
  const guest = role === "guest";
  return { owner: guest && obj.owner_id !== viewer ? "" : obj.owner_id, people: [...how.entries()].filter(([person]) => !guest || person === viewer).map(([person, h]) => ({ person, how: [...new Set(h)] })) };
}

/** What this actor is served of these Metrics: a person on screen what they see, a key or an assistant (`viaKey`) only what a program may. */
export async function visibleToActor(actor: { workspaceId: string; personId: string; viaKey?: boolean }, metrics: Metric[]): Promise<Set<number>> {
  return (actor.viaKey ? visibleToPrograms : visibleMetricIds)(actor.workspaceId, actor.personId, metrics);
}

/** The Metrics a program may read (an Access Key, MCP, a Personal Webhook): what the person sees, less calculated Metrics over offered
 * numbers whose Offers lack Beyond members (spec 0104 decision 4). The one helper every key path uses instead of `visibleMetricIds`. Fails closed. */
export async function visibleToPrograms(ws: string, personId: string, metrics: Metric[]): Promise<Set<number>> {
  const seen = await visibleMetricIds(ws, personId, metrics);
  for (const id of await hiddenFromOutsiders(ws, metrics)) seen.delete(id);
  return seen;
}
