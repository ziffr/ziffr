// A Derived Metric over offered inputs (GLOSSARY: Derived Metric, Offered Metric, Offer; spec 0104 ticket 2): which offered numbers a formula
// may read, who may see the result, and the limits. The inputs are written {offered:12}, the Metric's id in the Workspace that offered it.
//
// Only here is it decided: (1) an offered input is accepted where the Offer to this Workspace is live and "Allow use in calculated Metrics"
// is on, every other id gets one answer that names nothing; (2) the audience of the result is the strictest of its inputs (`calculatedAudience`,
// pure); (3) a Share beyond the target's members, a View Link, is refused while an offered input lacks Beyond members
// (`assertOutsidersMayReceive`). This ticket stores no values: a calculated Metric over offered inputs holds none until ticket 3.
import { offeredKey } from "./offered-overlay";
import { Refused, type Actor } from "./actor";
import { offersAreOn } from "./accepts-offers";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { openOne } from "./sealed-columns";
import { deckMetricIds } from "./visibility";
import { widgetMetricIds } from "./widget-metrics";
import { offeredInputIds, type FormulaInput } from "./formula";
import { isOrdinaryWorkspace, readOfferedMetrics, workspaceRows } from "./offered-metrics";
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

/** What is stored on the Derived Metric: the flag and one `{ metric, offer }` entry per offered input. */
export const offeredColumns = (inputs: readonly OfferedInput[]) => ({ uses_offered_inputs: inputs.length > 0, offered_inputs: inputs.map((i) => ({ metric: i.id, offer: i.offerId })) });

/** Refuses what would hand a calculated Metric to people outside the target's members, while any offered input lacks Beyond members: a Share
 * to a Guest, a View Link, and the like (spec 0104 decision 4). Judged live from the Offers, not from the Share. The reason names nothing. Metrics without offered inputs pass. */
export async function assertOutsidersMayReceive(workspaceId: string, metricIds: readonly number[]): Promise<void> {
  const ids = [...new Set(metricIds)].filter((n) => Number.isSafeInteger(n));
  if (!ids.length) return;
  const { data, error } = await db().from("metrics").select("id, offered_inputs").eq("workspace_id", workspaceId).eq("uses_offered_inputs", true).in("id", ids);
  if (error) throw new Error("This could not be checked. Nothing was shared.");
  if (!(data ?? []).length) return;
  const offerIds = [...new Set((data ?? []).flatMap((m) => (Array.isArray(m.offered_inputs) ? (m.offered_inputs as { offer?: string }[]) : []).map((e) => e.offer).filter((o): o is string => typeof o === "string")))];
  const offers = offerIds.length ? await db().from("offers").select("id, source_workspace_id, beyond_members, withdrawn_at").in("id", offerIds).eq("target_workspace_id", workspaceId) : { data: [], error: null };
  if (offers.error) throw new Error("This could not be checked. Nothing was shared.");
  const closed = (offers.data ?? []).filter((o) => o.withdrawn_at !== null || o.beyond_members !== true);
  // An Offer that is gone altogether counts as closed too, and is said without a name.
  const missing = offerIds.length > (offers.data ?? []).length;
  if (!closed.length && !missing) return;
  throw outsideRefusal();
}

/** The one refusal for an outside path over offered numbers. It names nothing: the person sharing a Dashboard or Deck may not see the Metric
 * or its source Workspace, so the same plain words go out on every path. */
function outsideRefusal(): Refused {
  return new Refused("This calculated number is not released for outside use. It reads numbers that are for the members of this Workspace only, so it cannot be shared with a Guest, a link or a program.");
}

/** Changing a formula to read offered numbers (spec 0104 decision 4): refused while one lacks Beyond members and the Metric is already held by
 * someone outside the members: a Share to a Guest, to a Group with a Guest in it, or a live View Link whose view holds it. */
export async function assertFormulaMayStayShared(workspaceId: string, metricId: number, offered: readonly OfferedInput[]): Promise<void> {
  const closed = offered.filter((i) => !i.beyondMembers);
  if (!closed.length) return;
  const guestRows = await db().from("memberships").select("user_id").eq("workspace_id", workspaceId).eq("role", "guest");
  const links = await db().from("view_links").select("id").eq("workspace_id", workspaceId).is("revoked_at", null).gt("expires_at", new Date().toISOString()).contains("metric_ids", [metricId]).limit(1);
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
  const shareRows = async (type: string, ids: number[]) => (ids.length ? db().from("shares").select("user_id, group_id").eq("workspace_id", workspaceId).eq("object_type", type).in("object_id", ids) : { data: [], error: null });
  const [mShares, dShares, kShares] = await Promise.all([shareRows("metric", [metricId]), shareRows("dashboard", [...dashboardIds]), shareRows("deck", deckIds)]);
  const shares = { data: [...(mShares.data ?? []), ...(dShares.data ?? []), ...(kShares.data ?? [])], error: mShares.error ?? dShares.error ?? kShares.error };
  if (guestRows.error || links.error || shares.error) throw new Error("This could not be checked. Nothing was changed.");
  const guests = new Set((guestRows.data ?? []).map((g) => g.user_id as string));
  let held = (links.data ?? []).length > 0 || (shares.data ?? []).some((r) => r.user_id && guests.has(r.user_id as string));
  const groupIds = (shares.data ?? []).map((r) => r.group_id as number | null).filter((g): g is number => g !== null);
  if (!held && groupIds.length) {
    const members = await db().from("group_members").select("user_id").eq("workspace_id", workspaceId).in("group_id", groupIds);
    const everyone = await db().from("groups").select("id").eq("workspace_id", workspaceId).eq("everyone", true).in("id", groupIds);
    if (members.error || everyone.error) throw new Error("This could not be checked. Nothing was changed.");
    held = (members.data ?? []).some((m) => guests.has(m.user_id as string)) || ((everyone.data ?? []).length > 0 && guests.size > 0);
  }
  if (!held) return;
  throw outsideRefusal();
}
