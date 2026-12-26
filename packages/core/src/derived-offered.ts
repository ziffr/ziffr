// A Derived Metric over offered inputs (GLOSSARY: Derived Metric, Offered Metric, Offer; spec 0104 ticket 2): which offered numbers a formula
// may read, who may see the result, and the limits. The inputs are written {offered:12}, the Metric's id in the Workspace that offered it.
//
// Only here is it decided: (1) an offered input is accepted where the Offer to this Workspace is live and "Allow use in calculated Metrics"
// is on, every other id gets one answer that names nothing; (2) the audience of the result is the strictest of its inputs (`calculatedAudience`,
// pure); (3) a Share beyond the target's members, a View Link, is refused while an offered input lacks Beyond members
// (`assertOutsidersMayReceive`). Its values are stored by calculated-values.ts (ticket 3); the write-side gates (`assertSharedMayShow`,
// `assertGuestMayHold`) and the read-side hide (`hiddenFromOutsiders`) all rest on `closedForOutsiders` and `outsidersHold` (ticket 5).
import { offeredKey } from "./offered-overlay";
import { Refused, type Actor } from "./actor";
import { offersAreOn } from "./accepts-offers";
import { audit, recordAudit } from "./audit-log";
import { db } from "./db";
import { cellsAmong } from "./hierarchy-access";
import { refuseInDemo } from "./demo";
import { openOne } from "./sealed-columns";
import { deckMetricIds } from "./visibility";
import { widgetMetricIds } from "./widget-metrics";
import { offeredInputIds, type FormulaInput } from "./formula";
import { isOrdinaryWorkspace, readOfferedMetrics, sourceHeld, workspaceRows } from "./offered-metrics";
import type { Metric } from "./types";

/** Most offered inputs one calculated Metric reads (spec 0104 decision 5), a safeguard. */
export const MAX_OFFERED_INPUTS = 10;
/** Most calculated Metrics over offered inputs one Workspace holds (a safeguard, adjustable). */
export const MAX_CALCULATED_OVER_OFFERED = 200;

/** One input of a calculated Metric as the audience rule sees it. */
export type AudienceInput = { source: "own" } | { source: "offered"; beyondMembers: boolean; allowCalculations: boolean };
/** Who may see a calculated Metric: `own` (no offered input: the usual rules of its owner's Shares), `members` (target members only, never a
 * Guest, link, key or webhook), `beyond` (outside paths are open to the extent its own Shares allow, every offered input having Beyond members
 * on), or `stopped` (an offered input no longer allows calculations: nobody new is served). */
export type CalculatedAudience = "own" | "members" | "beyond" | "stopped";

/** The audience of a calculated Metric (spec 0104 decision 4): the source sets the ceiling, the target only narrows. The strictest input rules,
 * and an own input never widens an offered one. Pure. */
export function calculatedAudience(inputs: readonly AudienceInput[]): CalculatedAudience {
  const offered = inputs.filter((i): i is Extract<AudienceInput, { source: "offered" }> => i.source === "offered");
  if (!offered.length) return "own";
  if (offered.some((i) => !i.allowCalculations)) return "stopped";
  return offered.every((i) => i.beyondMembers) ? "beyond" : "members";
}

const NOT_USABLE = "An offered number in this formula cannot be used in a calculation. It can be only where the Workspace that offered it has allowed calculations, and it must still be offered to this Workspace.";

/** An offered input as a formula may read it: what the check and the new Metric's defaults need, and the Offer it rests on. */
export type OfferedInput = { id: number; offerId: string; name: string; unit: string; unit_position: Metric["unit_position"]; decimals: number; period: Metric["period"]; beyondMembers: boolean; allowCalculations: boolean };

/** The offered inputs of `formula`, each checked live, or `Refused` with one answer for every reason (not offered to this Workspace, ended, switch
 * off, not served, too many, a Workspace that is the demo, a Practice or a Trial one). Nothing is named. [] when the formula reads none. `except` is the
 * Metric being changed, so it does not count against the Workspace's limit twice. `accessKeyId` is the key the API acts through: the API
 * path hands the key's creator as the actor, which has no `key`, so the key comes in here. */
export async function resolveOfferedInputs(actor: Actor, formula: string, except?: number, accessKeyId?: number): Promise<OfferedInput[]> {
  const ids = offeredInputIds(formula);
  if (!ids.length) return [];
  refuseInDemo(actor);
  // A key is a program, not a person at the screen: spec 0088 serves a key as outside the members, so it builds on nothing offered.
  if (actor.key !== undefined || accessKeyId !== undefined || actor.role === "guest") throw new Refused(NOT_USABLE);
  if (ids.length > MAX_OFFERED_INPUTS) throw new Refused(`A calculation reads at most ${MAX_OFFERED_INPUTS} offered numbers.`);
  if (!(await offersAreOn())) throw new Refused(NOT_USABLE);
  const target = (await workspaceRows([actor.workspaceId])).get(actor.workspaceId);
  if (!target || target.accepts_offers !== true || !isOrdinaryWorkspace(target)) throw new Refused(NOT_USABLE);
  const offers = await db().from("offers").select("id, metric_id, beyond_members, allow_calculations").eq("target_workspace_id", actor.workspaceId).in("metric_id", ids).is("withdrawn_at", null);
  if (offers.error) throw new Error("Offered numbers could not be read. Try again in a moment.");
  const byMetric = new Map((offers.data ?? []).map((o) => [o.metric_id as number, o]));
  const read = await readOfferedMetrics(actor, ids, "member");
  const inputs = ids.map((id): OfferedInput | null => {
    const o = byMetric.get(id), m = read[id];
    if (!o || !m || o.allow_calculations !== true) return null;
    return { id, offerId: o.id as string, name: m.name, unit: m.unit, unit_position: m.unit_position, decimals: m.decimals, period: m.period, beyondMembers: o.beyond_members === true, allowCalculations: true };
  });
  if (inputs.some((i) => i === null)) throw new Refused(NOT_USABLE);
  const { count, error } = await db().from("metrics").select("id", { count: "exact", head: true }).eq("workspace_id", actor.workspaceId).eq("uses_offered_inputs", true).neq("id", except ?? -1);
  if (error) throw new Error("Offered numbers could not be read. Try again in a moment.");
  if ((count ?? 0) >= MAX_CALCULATED_OVER_OFFERED) throw new Refused(`This Workspace already holds ${MAX_CALCULATED_OVER_OFFERED} calculated Metrics over offered numbers, the most it may.`);
  return inputs as OfferedInput[];
}

/** An offered input in the shape `checkFormula` takes: its key is {offered:12}, its period the offered one. "last" so it never counts as
 * Aggregation none; a formula over offered numbers is checked as for any Metric that has values. */
export const asFormulaInput = (i: OfferedInput): FormulaInput => ({ slug: offeredKey(i.id), name: i.name, period: i.period, aggregation: "last", formula: null, total: undefined });

/** Why a Metric calculated from offered numbers cannot be counted by a longer period than its inputs, or null (spec 0108): its values are
 * stored as the offered numbers arrive (calculated-values.ts), one for each period they have, so they are not combined into a longer period. */
export function offeredPeriodProblem(period: Metric["period"], inputs: readonly Pick<Metric, "period">[]): string | null {
  return inputs.some((m) => m.period !== period) ? "A Metric calculated from offered numbers is counted by the same period as its inputs for now: give it their period." : null;
}

/** What is stored on the Derived Metric: the flag and one `{ metric, offer }` entry per offered input. */
export const offeredColumns = (inputs: readonly OfferedInput[]) => ({ uses_offered_inputs: inputs.length > 0, offered_inputs: inputs.map((i) => ({ metric: i.id, offer: i.offerId })) });

/** Which of these Metrics (of this Workspace) are calculated over offered numbers and not released for outside use: an offered input they read
 * lacks Beyond members, no longer allows calculations, or its Offer is gone. Judged live from the Offers, never from a Share. The one place
 * that decides it (spec 0104 decision 4): the checks for Shares, Dashboards, Decks, Groups, links and reads all ask here. A read that fails is
 * an error, never "open". */
export async function closedForOutsiders(workspaceId: string, metricIds: readonly number[]): Promise<Set<number>> {
  const ids = [...new Set(metricIds)].filter((n) => Number.isSafeInteger(n));
  const closed = new Set<number>();
  if (!ids.length) return closed;
  const { data, error } = await db().from("metrics").select("id, offered_inputs").eq("workspace_id", workspaceId).eq("uses_offered_inputs", true).in("id", ids);
  if (error) throw new Error("This could not be checked. Nothing was shared.");
  if (!(data ?? []).length) return closed;
  const entries = (m: { offered_inputs: unknown }) => (Array.isArray(m.offered_inputs) ? (m.offered_inputs as { offer?: string }[]) : []).map((e) => e.offer);
  const offerIds = [...new Set((data ?? []).flatMap(entries).filter((o): o is string => typeof o === "string"))];
  const offers = offerIds.length ? await db().from("offers").select("id, beyond_members, withdrawn_at, allow_calculations, source_workspace_id").in("id", offerIds).eq("target_workspace_id", workspaceId) : { data: [], error: null };
  if (offers.error) throw new Error("This could not be checked. Nothing was shared.");
  // A source that holds what goes out or Demo Data opens nothing to outsiders. One that cannot be read counts as held (workspaceRows throws).
  const sources = await workspaceRows([...new Set((offers.data ?? []).map((o) => o.source_workspace_id as string))]);
  const open = new Set((offers.data ?? []).filter((o) => o.withdrawn_at === null && o.beyond_members === true && o.allow_calculations === true
    && [sources.get(o.source_workspace_id as string)].some((s) => s?.hold_sending === false && !sourceHeld(s))).map((o) => o.id as string));
  for (const m of data ?? []) {
    // An Offer that is gone altogether, or a Metric with no entry left, counts as closed too.
    const offered = entries(m);
    if (!offered.length || offered.some((o) => typeof o !== "string" || !open.has(o))) closed.add(m.id as number);
  }
  return closed;
}

/** Refuses what would hand a calculated Metric to people outside the target's members, while any offered input lacks Beyond members: a Share
 * to a Guest, a View Link, and the like (spec 0104 decision 4). Judged live from the Offers, not from the Share. The reason names nothing. Metrics without offered inputs pass. */
export async function assertOutsidersMayReceive(workspaceId: string, metricIds: readonly number[], by: string | null = null): Promise<void> {
  if ((await cellsAmong(workspaceId, metricIds)).size) throw new Refused("A number of a Hierarchy is shared only through the Hierarchy.");
  const closed = await closedForOutsiders(workspaceId, metricIds);
  if (!closed.size) return;
  // The target's log (spec 0104 decision 8): that a Share was refused and for which Metrics (ids), never a value or the source.
  await recordAudit(workspaceId, by, { kind: "offer.calculation_share_refused", details: { count: closed.size, metrics: [...closed].slice(0, 10).map(String) } });
  throw outsideRefusal();
}

/** The target's log (spec 0104 decision 8) when a Metric is made or changed to read offered numbers: the source Workspaces' names, as the Metric's own page says
 * ("Uses numbers offered by Alder"), and the ids of the offered Metrics. Never a formula or a value. Best effort, as every log entry. */
export async function recordCalculationMade(actor: Actor, metric: { id: number; name: string }, inputs: readonly OfferedInput[]): Promise<void> {
  if (!inputs.length) return;
  try {
    const offers = await db().from("offers").select("source_workspace_id").eq("target_workspace_id", actor.workspaceId).in("id", inputs.map((i) => i.offerId));
    if (offers.error) throw new Error("read");
    const names = [...(await workspaceRows([...new Set((offers.data ?? []).map((o) => o.source_workspace_id as string))])).values()].map((w) => String(w.name ?? ""));
    await audit(actor, { kind: "offer.calculation_made", object: { type: "metric", id: metric.id, name: metric.name }, details: { from: names.join(", "), inputs: [...new Set(inputs.map((i) => String(i.id)))] } });
  } catch {
    console.error("Offers: the new calculation could not be written to the log");
  }
}

/** The one refusal for an outside path over offered numbers. It names nothing: the person sharing a Dashboard or Deck may not see the Metric
 * or its source Workspace, so the same plain words go out on every path. */
function outsideRefusal(): Refused {
  return new Refused("This calculated number is not released for outside use. It reads numbers that are for the members of this Workspace only, so it cannot be shared with a Guest, a link or a program.");
}

/** The Metrics shown by these Dashboards and Decks, each once. */
async function metricsShownBy(workspaceId: string, dashboardIds: readonly number[], deckIds: readonly number[]): Promise<Set<number>> {
  const out = new Set<number>();
  if (dashboardIds.length) {
    const widgets = await db().from("widgets").select("id, dashboard_id, metric_ids, settings").eq("workspace_id", workspaceId).in("dashboard_id", [...dashboardIds]);
    if (widgets.error) throw new Error("This could not be checked. Nothing was changed.");
    for (const r of widgets.data ?? []) {
      const w = (await openOne("widgets", workspaceId, r)) as { metric_ids?: number[]; settings?: never };
      for (const m of widgetMetricIds(w.metric_ids ?? [], w.settings)) out.add(m);
    }
  }
  if (deckIds.length) {
    const decks = await db().from("decks").select("id, document, made").eq("workspace_id", workspaceId).in("id", [...deckIds]);
    if (decks.error) throw new Error("This could not be checked. Nothing was changed.");
    for (const d of decks.data ?? []) for (const m of deckMetricIds(d.document, d.made)) out.add(m);
  }
  return out;
}

/** Who outside the members holds these: whether a Guest has a Share of any of them, directly or through a Group with a Guest (Everyone
 * included), or a live View Link shows one. The ONE helper behind every write-side gate (spec 0104 ticket 5): `metricIds` are held through their own
 * Shares and the links whose list holds them, `dashboardIds` and `deckIds` through theirs and the links on them. */
export async function outsidersHold(workspaceId: string, held: { metricIds?: readonly number[]; dashboardIds?: readonly number[]; deckIds?: readonly number[] }): Promise<boolean> {
  const metricIds = [...(held.metricIds ?? [])], dashboardIds = [...(held.dashboardIds ?? [])], deckIds = [...(held.deckIds ?? [])];
  if (!metricIds.length && !dashboardIds.length && !deckIds.length) return false;
  const guestRows = await db().from("memberships").select("user_id").eq("workspace_id", workspaceId).eq("role", "guest");
  if (guestRows.error) throw new Error("This could not be checked. Nothing was changed.");
  const now = new Date().toISOString();
  const live = () => db().from("view_links").select("id").eq("workspace_id", workspaceId).is("revoked_at", null).gt("expires_at", now).limit(1);
  const checks = await Promise.all([
    metricIds.length ? live().overlaps("metric_ids", metricIds) : Promise.resolve({ data: [], error: null }),
    dashboardIds.length ? live().eq("object_type", "dashboard").in("object_id", dashboardIds) : Promise.resolve({ data: [], error: null }),
    deckIds.length ? live().eq("object_type", "deck").in("object_id", deckIds) : Promise.resolve({ data: [], error: null }),
  ]);
  if (checks.some((c) => c.error)) throw new Error("This could not be checked. Nothing was changed.");
  if (checks.some((c) => (c.data ?? []).length > 0)) return true;
  const shareRows = async (type: string, ids: number[]) => (ids.length ? db().from("shares").select("user_id, group_id").eq("workspace_id", workspaceId).eq("object_type", type).in("object_id", ids) : { data: [], error: null });
  const [mShares, dShares, kShares] = await Promise.all([shareRows("metric", metricIds), shareRows("dashboard", dashboardIds), shareRows("deck", deckIds)]);
  if (mShares.error || dShares.error || kShares.error) throw new Error("This could not be checked. Nothing was changed.");
  const rows = [...(mShares.data ?? []), ...(dShares.data ?? []), ...(kShares.data ?? [])];
  const guests = new Set((guestRows.data ?? []).map((g) => g.user_id as string));
  if (rows.some((r) => r.user_id && guests.has(r.user_id as string))) return true;
  const groupIds = rows.map((r) => r.group_id as number | null).filter((g): g is number => g !== null);
  if (!groupIds.length || !guests.size) return false;
  const members = await db().from("group_members").select("user_id").eq("workspace_id", workspaceId).in("group_id", groupIds);
  const everyone = await db().from("groups").select("id").eq("workspace_id", workspaceId).eq("everyone", true).in("id", groupIds);
  if (members.error || everyone.error) throw new Error("This could not be checked. Nothing was changed.");
  return (members.data ?? []).some((m) => guests.has(m.user_id as string)) || (everyone.data ?? []).length > 0;
}

/** Changing a formula to read offered numbers (spec 0104 decision 4): refused while one lacks Beyond members and the Metric is already held by
 * someone outside the members: a Share to a Guest, to a Group with a Guest in it, or a live View Link whose view holds it. */
export async function assertFormulaMayStayShared(workspaceId: string, metricId: number, offered: readonly OfferedInput[]): Promise<void> {
  if (!offered.some((i) => !i.beyondMembers)) return;
  // Whoever holds a Dashboard or Deck that shows the Metric sees it too, so their Shares count like the Metric's own.
  const widgets = await db().from("widgets").select("id, dashboard_id, metric_ids, settings").eq("workspace_id", workspaceId);
  const decks = await db().from("decks").select("id, document, made").eq("workspace_id", workspaceId);
  if (widgets.error || decks.error) throw new Error("This could not be checked. Nothing was changed.");
  const dashboardIds = new Set<number>();
  for (const r of widgets.data ?? []) {
    const w = (await openOne("widgets", workspaceId, r)) as { dashboard_id?: number; metric_ids?: number[]; settings?: never };
    if (widgetMetricIds(w.metric_ids ?? [], w.settings).includes(metricId) && typeof w.dashboard_id === "number") dashboardIds.add(w.dashboard_id);
  }
  const deckIds = (decks.data ?? []).filter((d) => deckMetricIds(d.document, d.made).includes(metricId)).map((d) => d.id as number);
  if (await outsidersHold(workspaceId, { metricIds: [metricId], dashboardIds: [...dashboardIds], deckIds })) throw outsideRefusal();
}

/** Write-side gate (a) and (b), spec 0104 ticket 5: a Dashboard or Deck that a Guest holds (a Share of its own, a Group with a Guest, Everyone, a
 * live View Link) takes no Metric calculated over offered numbers while one of them lacks Beyond members. Called by placeWidget, updateWidget
 * and saveDeck (and so by the key variants that call them). `metricIds` are the Metrics the object will show. The refusal names nothing. */
export async function assertSharedMayShow(workspaceId: string, object: { type: "dashboard" | "deck"; id: number }, metricIds: readonly number[]): Promise<void> {
  if (!(await closedForOutsiders(workspaceId, metricIds)).size) return;
  const held = await outsidersHold(workspaceId, object.type === "dashboard" ? { dashboardIds: [object.id] } : { deckIds: [object.id] });
  if (held) throw outsideRefusal();
}

/** Write-side gate (c), spec 0104 ticket 5: a person who is, or becomes, a Guest may not join a Group, or be made a Guest, while what that
 * Group (or any Group they are in, or Everyone, or their own Shares) holds shows a Metric calculated over offered numbers that lacks Beyond
 * members. `groupIds` is the Group being joined, or "all" for a member turned into a Guest. The refusal names nothing. */
export async function assertGuestMayHold(workspaceId: string, personId: string, groupIds: readonly number[] | "all"): Promise<void> {
  const groups = new Set<number>(groupIds === "all" ? [] : groupIds);
  if (groupIds === "all") {
    const mine = await db().from("group_members").select("group_id").eq("workspace_id", workspaceId).eq("user_id", personId);
    const every = await db().from("groups").select("id").eq("workspace_id", workspaceId).eq("everyone", true);
    if (mine.error || every.error) throw new Error("This could not be checked. Nothing was changed.");
    for (const g of [...(mine.data ?? []), ...(every.data ?? [])]) groups.add(Number((g as { group_id?: number; id?: number }).group_id ?? (g as { id: number }).id));
  }
  const byGroup = groups.size ? await db().from("shares").select("object_type, object_id").eq("workspace_id", workspaceId).in("group_id", [...groups]) : { data: [], error: null };
  const byPerson = groupIds === "all" ? await db().from("shares").select("object_type, object_id").eq("workspace_id", workspaceId).eq("user_id", personId) : { data: [], error: null };
  if (byGroup.error || byPerson.error) throw new Error("This could not be checked. Nothing was changed.");
  const shares = [...(byGroup.data ?? []), ...(byPerson.data ?? [])] as { object_type: string; object_id: number }[];
  const of = (type: string) => shares.filter((s) => s.object_type === type).map((s) => s.object_id);
  const shown = await metricsShownBy(workspaceId, of("dashboard"), of("deck"));
  for (const m of of("metric")) shown.add(m);
  if ((await closedForOutsiders(workspaceId, [...shown])).size) throw outsideRefusal();
}

/** The Metrics among `ids` a reader outside the members must not get (a Guest, a link, a key), a read-side hide. Fails closed: an error
 * is thrown, nothing is returned as open. Only calculated Metrics are looked at, so this costs nothing where there are none. */
export async function hiddenFromOutsiders(workspaceId: string, metrics: readonly Pick<Metric, "id" | "uses_offered_inputs">[]): Promise<Set<number>> {
  const flagged = metrics.filter((m) => m.uses_offered_inputs).map((m) => m.id);
  return flagged.length ? closedForOutsiders(workspaceId, flagged) : new Set();
}

/** Which of these Shares a Guest must not be given: the Metric, or what the Dashboard or Deck shows, is calculated over offered numbers that lack
 * Beyond members. For an invitation's plan, which strips these and keeps the rest (spec 0104 ticket 5). Fails closed. */
export async function sharesClosedToGuest(workspaceId: string, shares: readonly { type: "metric" | "dashboard" | "deck"; id: number }[]): Promise<Set<string>> {
  const shut = new Set<string>();
  const metrics = shares.filter((s) => s.type === "metric").map((s) => s.id);
  const closedMetrics = await closedForOutsiders(workspaceId, metrics);
  for (const id of metrics) if (closedMetrics.has(id)) shut.add(`metric:${id}`);
  for (const s of shares.filter((x) => x.type !== "metric")) {
    const shown = await metricsShownBy(workspaceId, s.type === "dashboard" ? [s.id] : [], s.type === "deck" ? [s.id] : []);
    if ((await closedForOutsiders(workspaceId, [...shown])).size) shut.add(`${s.type}:${s.id}`);
  }
  return shut;
}
