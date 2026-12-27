// Making and withdrawing an Offer (GLOSSARY: Offer, Offered Metric, Accepts Offers, Metric Owner, Audit Log; spec 0088
// ticket 4, #1993): the source side. This is where a Metric Owner decides that a Metric may leave their Workspace, so every
// rule fails closed and every refusal of "may this person offer this Metric" reads the same, whatever the reason.
//
// Who may offer (D3): the Metric Owner and the Workspace Owners; an Admin only for a Metric they own (`mayOffer`, the rule the
// read function applies on every read, imported not copied). The person must also SEE the Metric (`visibleMetricIds`): an Owner
// or Admin does not see every Metric, and a hidden one cannot be offered. A Guest, a Contact, a Stand-in, an Access Key and
// anyone without a membership are nobody here. The role is read again from the membership, never taken from the Actor.
//
// What the database already refuses (offers_check_new, migrations 20270420100000 and 20270422110000): the demo (ZF490), another
// Organisation (ZF490), a target that does not accept (ZF490), a Metric that is not the source's (ZF491), and a second live
// Offer of one Metric to one target (unique index). This file refuses the same earlier, in plain words, and adds what the
// database cannot: Practice and Trial Workspaces (open question 5), the Metric's own eligibility (`carriesInOffer`, the rule
// the read function applies), and who may.
//
// An Offer is made with `beyond_members` and `allow_calculations` false, always: the switches are `setOfferBeyondMembers` and
// `setOfferAllowCalculations` below (spec 0088 ticket 7, spec 0104 ticket 1).
//
// The Audit Log, in both Workspaces. Two writes in the order Offer, then entry (no migration in this ticket, so no SQL function
// that does both): the source's entry is required, and when it cannot be written the Offer just made is removed again, so an
// Offer never stands without its record in the source. The target's entry is best effort like every other (recordAudit). The
// target's log names the Metric and the source Workspace (what an Offered Metric shows its members anyway) and never the person
// who made it, who is not a member of the target.
//
// Ending an Offer: withdrawn_at, final (the database refuses to change a withdrawn Offer). `withdrawOffer` does it by hand.
// `endLostOffers` ends the Offers D3 no longer serves (their maker lost the right or the sight, or was erased): the read function
// already refuses to serve them, so this only makes the record say so, at the next read of the list and at hand-over.
import { HELD_REFUSED, holdOf } from "./held-sending";
import { visibleMetricIds, visibleMetricIdsStrict } from "./access";
import { Forbidden, type Actor } from "./actor";
import { recordAudit, sealedAuditRowIn } from "./audit-log";
import { db } from "./db";
import { deliverNotice } from "./deliveries";
import { calculatedMetricsByOffer, keptValuesByOffer, recordCalculationsStopped } from "./calculated-stop";
import { refuseInDemo } from "./demo";
import { carriesInOffer, isOrdinaryWorkspace, memberRoles, mayOffer, offerHolds, standsBehind } from "./offered-metrics";
import { offersAreOn } from "./accepts-offers";
import { describedDeck, describedMetricIds } from "./deck-form";
import { openRows } from "./sealed-columns";
import { getMetrics } from "./workspace-data";
import { isHidden } from "./hidden-filter";
import { widgetMetricIds } from "./widget-metrics";
import type { Metric, WidgetSettings } from "./types";

/** A Workspace the actor may offer a Metric to: its id and name, nothing else. */
export type OfferTarget = { id: string; name: string };

/** Why an Offer is no longer served. */
export type OfferEndedReason = "withdrawn" | "maker_lost_right" | "target_stopped_accepting";

/** One Offer of a Metric as the source's Metric page shows it. */
export type OfferOfMetric = {
  id: string;
  targetName: string;
  madeAt: string;
  /** live: served now; paused: the Metric is archived and the Offer resumes on restore; ended: never served again. */
  state: "live" | "paused" | "ended";
  endedAt: string | null;
  /** The plain words for an ended Offer, null while it stands. */
  endedBecause: string | null;
  /** Whether the Offer's beyond-members switch is on (spec 0088 D1, D6): View Links, Guests, Decks shared by link, Access Keys. */
  beyond: boolean;
  /** Whether the Offer's "Allow use in calculated Metrics" switch is on (spec 0104 D1): the target may keep a copy of the numbers inside a calculation. */
  allowCalculations: boolean;
  /** Whether the Offer's "May count in the fund's anonymous view" switch is on (spec 0097 Part B, rule 1): the target may count this Metric among peers in a view it publishes to its companies. */
  anonymousStanding: boolean;
  /** D8: how many Dashboards of the target show it ("used on 3 Dashboards"): a count only, no person, no Dashboard named.
   * Null for an Offer that ended (nothing is counted any more). */
  usedOn: number | null;
  /** Spec 0100 ticket 4: how many Decks of the target list it, as a count only (no person, no Deck named). Null for an ended Offer.
   * Snapshots are not counted: they keep their own copy of the number, so a withdrawn Offer does not reach them. */
  usedOnDecks: number | null;
  /** Spec 0104 decision 9: how many calculated Metrics of the target are built on it and still take values ("used in 2 calculated Metrics"): a count only,
   * never a name, a formula, a value, a person or a place. Null for an Offer that ended. */
  usedInCalculations: number | null;
  /** Spec 0104 decision 2: after the Offer ended, how many calculated values the target kept (a count only: no Metric, no value, no name). Null while it stands. */
  keptValues: number | null;
};

/** How many Dashboards of each target Workspace have a Widget that names this Metric (its list, story panels or free layout):
 * one read for all the targets of the Metric's live Offers, only the three columns needed, counted here. A count per target and
 * nothing else leaves: the source is told neither who nor which Dashboard (D8). */
async function dashboardsShowing(targetWorkspaceIds: string[], metricId: number): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (!targetWorkspaceIds.length) return counts;
  const { data, error } = await db().from("widgets").select("workspace_id, dashboard_id, metric_ids, settings").in("workspace_id", targetWorkspaceIds).not("dashboard_id", "is", null);
  if (error) throw new Error(READ_FAILED);
  const on = new Map<string, Set<number>>();
  for (const w of data ?? []) {
    if (!widgetMetricIds((w.metric_ids ?? []) as number[], w.settings as WidgetSettings | undefined).includes(metricId)) continue;
    const ws = w.workspace_id as string;
    on.set(ws, (on.get(ws) ?? new Set<number>()).add(w.dashboard_id as number));
  }
  for (const [ws, set] of on) counts.set(ws, set.size);
  return counts;
}

/** How many made Decks of each target Workspace list this Metric on a slide: one read of the targets' Decks, counted here. A count per
 * target and nothing else leaves (D8). A deck whose slides Ziffr does not read counts for nothing. */
async function decksShowing(targetWorkspaceIds: string[], metricId: number): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (!targetWorkspaceIds.length) return counts;
  const { data, error } = await db().from("decks").select("workspace_id, document, made").in("workspace_id", targetWorkspaceIds).eq("made", true);
  if (error) throw new Error(READ_FAILED);
  for (const d of data ?? []) {
    const description = describedDeck(d.document, d.made);
    if (description && describedMetricIds(description).includes(metricId)) counts.set(d.workspace_id as string, (counts.get(d.workspace_id as string) ?? 0) + 1);
  }
  return counts;
}

/** The plain words for each way an Offer ends. */
export const OFFER_ENDED_WORDS: Record<OfferEndedReason, string> = {
  withdrawn: "Withdrawn",
  maker_lost_right: "Ended: the person who offered it no longer may offer this Metric",
  target_stopped_accepting: "The Workspace stopped accepting Offers",
};

const NOT_ALLOWED = "You may not offer this Metric. Only its owner or an Owner who sees it may, and an Admin only for a Metric they own.";
const NO_TARGET = "That Workspace does not take Offers from this one.";
const READ_FAILED = "Offers could not be read. Try again in a moment.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Row = Record<string, unknown>;

/** The actor's Workspace Role now, read from the membership (never from the Actor): null for a Guest or a non-member. */
async function memberRole(actor: Actor): Promise<"owner" | "admin" | "member" | null> {
  if (actor.key || typeof actor.personId !== "string" || typeof actor.workspaceId !== "string") return null;
  const { data, error } = await db().from("memberships").select("role").eq("workspace_id", actor.workspaceId).eq("user_id", actor.personId).maybeSingle();
  if (error) throw new Error(READ_FAILED);
  return data?.role === "owner" || data?.role === "admin" || data?.role === "member" ? data.role : null;
}

/** The Metric, when the actor sees it and may offer it (D3); throws Forbidden with one answer for every reason otherwise. */
async function offerable(actor: Actor, metricId: unknown): Promise<{ metric: Metric; role: "owner" | "admin" | "member" }> {
  if (!Number.isSafeInteger(metricId) || (metricId as number) <= 0) throw new Forbidden(NOT_ALLOWED);
  const role = await memberRole(actor);
  if (!role) throw new Forbidden(NOT_ALLOWED);
  const all = await getMetrics(actor.workspaceId);
  const metric = all.find((m) => m.id === metricId);
  // The same function every reader of a Metric uses: a hidden Metric is refused like a missing one.
  if (!metric || !(await visibleMetricIds(actor.workspaceId, actor.personId, all)).has(metric.id)) throw new Forbidden(NOT_ALLOWED);
  if (!mayOffer(role, actor.personId, metric.owner_id)) throw new Forbidden(NOT_ALLOWED);
  return { metric, role };
}

/** The Workspace columns that decide, as stored. */
async function workspaceRows(ids: string[]): Promise<Map<string, Row>> {
  const { data, error } = await db().from("workspaces").select("id, name, organisation_id, accepts_offers, practice_for, trial_ends_at").in("id", ids);
  if (error) throw new Error(READ_FAILED);
  return new Map((data ?? []).map((w) => [w.id as string, w as Row]));
}

/** The Workspaces the actor may offer this Metric to: same Organisation, accepting Offers now, ordinary (not the demo, a
 * Practice or a Trial Workspace), not the source itself, and not one that already has a live Offer of it. Id and name only
 * (D4: the names of accepting Workspaces are shown). Empty unless the actor may offer this Metric. */
export async function listOfferTargets(actor: Actor, metricId: number): Promise<OfferTarget[]> {
  let metric: Metric;
  try { metric = (await offerable(actor, metricId)).metric; } catch (e) { if (e instanceof Forbidden) return []; throw e; }
  if (!carriesInOffer(metric) || metric.archived_at) return [];
  const src = (await workspaceRows([actor.workspaceId])).get(actor.workspaceId);
  if (!src || !isOrdinaryWorkspace(src) || src.organisation_id === null) return [];
  const [{ data, error }, { data: live, error: liveError }] = await Promise.all([
    db().from("workspaces").select("id, name, organisation_id, accepts_offers, practice_for, trial_ends_at").eq("organisation_id", src.organisation_id as string).eq("accepts_offers", true).neq("id", actor.workspaceId).is("practice_for", null).is("trial_ends_at", null),
    db().from("offers").select("target_workspace_id").eq("source_workspace_id", actor.workspaceId).eq("metric_id", metricId).is("withdrawn_at", null),
  ]);
  if (error || liveError) throw new Error(READ_FAILED);
  const taken = new Set((live ?? []).map((o) => o.target_workspace_id as string));
  return (data ?? []).filter((w) => isOrdinaryWorkspace(w as Row) && !taken.has(w.id as string)).map((w) => ({ id: w.id as string, name: String(w.name) })).sort((a, b) => a.name.localeCompare(b.name));
}

/** listOfferTargets before the Metric exists, for the new-Metric form: its creator will own it, so who may offer is who
 * may offer a Metric of their own. makeOffer checks everything again for the Metric made. */
export async function listOfferTargetsForNew(actor: Actor): Promise<OfferTarget[]> {
  const role = await memberRole(actor);
  if (!role || !mayOffer(role, actor.personId, actor.personId)) return [];
  const src = (await workspaceRows([actor.workspaceId])).get(actor.workspaceId);
  if (!src || !isOrdinaryWorkspace(src) || src.organisation_id === null) return [];
  const { data, error } = await db().from("workspaces").select("id, name, organisation_id, accepts_offers, practice_for, trial_ends_at").eq("organisation_id", src.organisation_id as string).eq("accepts_offers", true).neq("id", actor.workspaceId).is("practice_for", null).is("trial_ends_at", null);
  if (error) throw new Error(READ_FAILED);
  return (data ?? []).filter((w) => isOrdinaryWorkspace(w as Row)).map((w) => ({ id: w.id as string, name: String(w.name) })).sort((a, b) => a.name.localeCompare(b.name));
}

/** Offers a Metric of the actor's Workspace to one other Workspace of its Organisation that accepts Offers (never the switch for
 * going beyond its members: that is off). Answers "made", or "already" when a live Offer of it to that Workspace exists. Refuses,
 * in one answer for every reason of the target, a Workspace that is not an ordinary, accepting one of the same Organisation. */
export async function makeOffer(actor: Actor, input: { metricId: unknown; targetWorkspaceId: unknown }): Promise<{ status: "made" | "already"; offerId: string }> {
  refuseInDemo(actor);
  // An Offer is a share outside the Workspace (spec 0136).
  if ((await holdOf(actor.workspaceId)).on) throw new Error(HELD_REFUSED);
  const { metric } = await offerable(actor, input?.metricId);
  const targetId = input?.targetWorkspaceId;
  if (typeof targetId !== "string" || !UUID.test(targetId)) throw new Error(NO_TARGET);
  // A Hidden Metric is not offered (spec 0119 rule 7): hiding is refused while an Offer stands, and an Offer is refused while hidden.
  if (isHidden(metric)) throw new Error("This Metric is hidden from lists, so it cannot be offered. Show it in lists again first.");
  if (metric.kind === "rating") throw new Error("A Rating cannot be offered: its Steps mean something only with their Scale, and other Workspaces take figures.");
  if (!carriesInOffer(metric)) throw new Error("This Metric cannot be offered: it adds up other Metrics, is calculated from one that does, or is calculated from numbers offered by another Workspace (an offered number is never offered on).");
  if (metric.archived_at) throw new Error("An archived Metric cannot be offered. Bring it back first.");
  const rows = await workspaceRows([actor.workspaceId, targetId.toLowerCase()]);
  const src = rows.get(actor.workspaceId), target = rows.get(targetId.toLowerCase());
  // The same pure rule the read function applies on every read, plus what only a new Offer needs: the target is ordinary and accepts.
  if (targetId.toLowerCase() === actor.workspaceId || !src || !target || target.accepts_offers !== true || !isOrdinaryWorkspace(target)
    || !offerHolds(actor.workspaceId, src, target, { workspace_id: actor.workspaceId, archived_at: null })) throw new Error(NO_TARGET);
  const tid = target.id as string;
  const existing = await db().from("offers").select("id").eq("metric_id", metric.id).eq("target_workspace_id", tid).is("withdrawn_at", null).maybeSingle();
  if (existing.error) throw new Error(READ_FAILED);
  if (existing.data) return { status: "already", offerId: existing.data.id as string };
  const made = await db().from("offers").insert({ source_workspace_id: actor.workspaceId, target_workspace_id: tid, metric_id: metric.id, created_by: actor.personId, beyond_members: false, allow_calculations: false, anonymous_standing: false }).select("id").single();
  if (made.error || !made.data) {
    const code = (made.error as { code?: string } | null)?.code;
    if (code === "23505") { // two at once: the other one stands
      const again = await db().from("offers").select("id").eq("metric_id", metric.id).eq("target_workspace_id", tid).is("withdrawn_at", null).maybeSingle();
      if (again.data) return { status: "already", offerId: again.data.id as string };
    }
    if (code === "ZF490" || code === "ZF491") throw new Error(NO_TARGET);
    throw new Error("The Offer could not be made. Nothing was changed.");
  }
  const offerId = made.data.id as string;
  const recorded = await recordAudit(actor.workspaceId, actor.personId, { kind: "offer.made", object: { type: "metric", id: metric.id, name: metric.name }, details: { offer: offerId, to: String(target.name) } });
  if (!recorded) {
    // Not recorded in the source, so not made. Withdrawn rather than deleted (final: the database refuses a revival), so the
    // Offer cannot be served either way; nothing but this call has seen its id.
    const undone = await db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("id", offerId).is("withdrawn_at", null);
    if (undone.error) console.error("Offers: an Offer without its Audit Log entry could not be withdrawn");
    throw new Error("This could not be recorded in the Audit Log, so the Offer was not made. Try again in a moment.");
  }
  await recordAudit(tid, null, { kind: "offer.received", object: { type: "workspace", id: tid, name: String(target.name) }, details: { metric: metric.name, from: String(src.name) } }, "Another Workspace of your Organisation");
  return { status: "made", offerId };
}

/** Withdraws an Offer of the actor's Workspace: for its maker, the Metric Owner and the Workspace Owners, who are still members
 * (never a Guest or a key). Withdrawing works whatever else has changed (it only ever takes access away). Already ended: nothing
 * changes and nothing is written. A withdrawn Offer is never revived: a new Offer is made instead. One answer for an id that is
 * not an Offer of this Workspace and for one the person may not withdraw. */
export async function withdrawOffer(actor: Actor, offerId: unknown): Promise<{ withdrawn: boolean }> {
  refuseInDemo(actor);
  const refused = new Forbidden("You may not withdraw this Offer.");
  if (typeof offerId !== "string" || !UUID.test(offerId)) throw refused;
  const role = await memberRole(actor);
  if (!role) throw refused;
  const { data: offer, error } = await db().from("offers").select("id, metric_id, target_workspace_id, created_by, withdrawn_at").eq("id", offerId.toLowerCase()).eq("source_workspace_id", actor.workspaceId).maybeSingle();
  if (error) throw new Error(READ_FAILED);
  if (!offer) throw refused;
  const { data: m, error: metricError } = await db().from("metrics").select("id, owner_id").eq("id", offer.metric_id as number).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (metricError) throw new Error(READ_FAILED);
  if (!m || !(offer.created_by === actor.personId || m.owner_id === actor.personId || role === "owner")) throw refused;
  if (offer.withdrawn_at !== null) return { withdrawn: false };
  const ended = await endOffer(actor.workspaceId, actor.personId, offer.id as string, "offer.withdrawn");
  return { withdrawn: ended };
}

/** Sets withdrawn_at on a live Offer (once: the update only touches a row not yet withdrawn) and records it in both logs. */
async function endOffer(sourceId: string, by: string | null, offerId: string, kind: "offer.withdrawn" | "offer.ended"): Promise<boolean> {
  const began = Date.now() - 5000;
  const { data, error } = await db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("id", offerId).eq("source_workspace_id", sourceId).is("withdrawn_at", null).select("metric_id, target_workspace_id");
  if (error) throw new Error("The Offer could not be ended. Nothing was changed.");
  const row = data?.[0];
  if (!row) return false;
  const [{ data: m }, ws] = await Promise.all([db().from("metrics").select("id, name").eq("id", row.metric_id as number).maybeSingle(), workspaceRows([sourceId, row.target_workspace_id as string])]);
  const metricName = m ? String((await openRows("metrics", sourceId, [m as Row]))[0]?.name ?? "") : "";
  const tname = String(ws.get(row.target_workspace_id as string)?.name ?? "");
  // Best effort, as every Audit Log entry: the Offer has ended either way.
  await recordAudit(sourceId, by, { kind, object: { type: "metric", id: row.metric_id as number, name: metricName }, details: { offer: offerId, to: tname } });
  // The database stopped the calculated Metrics resting on it in the same transaction as the ending; the source's log gets the count (spec 0104 decision 8).
  await recordCalculationsStopped(sourceId, by, { id: offerId, metricId: row.metric_id as number, metricName, targetName: tname, targetId: row.target_workspace_id as string }, began);
  await recordAudit(row.target_workspace_id as string, null, { kind: "offer.received_ended", object: { type: "workspace", id: row.target_workspace_id as string, name: tname }, details: { metric: metricName, from: String(ws.get(sourceId)?.name ?? "") } }, "Another Workspace of your Organisation");
  return true;
}

/** Which of these live Offers of one Workspace nobody stands behind any more (D3, `standsBehind`). Reads only: a failed read
 * throws, never counting as lost sight. */
export async function lostOffers(workspaceId: string, live: readonly Row[], sight: typeof visibleMetricIdsStrict = visibleMetricIdsStrict): Promise<string[]> {
  if (!live.length) return [];
  const metrics = await getMetrics(workspaceId);
  const members = await memberRoles(workspaceId, live.map((o) => o.created_by as string | null));
  const seen = new Map<string, Promise<Set<number>>>();
  const sees = (person: string) => seen.get(person) ?? seen.set(person, sight(workspaceId, person, metrics)).get(person)!;
  const lost: string[] = [];
  for (const o of live) {
    const m = metrics.find((x) => x.id === o.metric_id);
    // A Metric that is not there (deleted) takes its Offers with it by cascade; nothing to say here.
    if (!m) continue;
    if (!(await standsBehind(m, o.created_by as string | null, members, sees))) lost.push(o.id as string);
  }
  return lost;
}

/** Ends the live Offers of Metrics of one Workspace that D3 no longer serves: their maker lost the right to offer the Metric, lost
 * sight of it, left, or was erased. Safe because it only ever ends an Offer the read function already refuses to serve on every read
 * (offered-metrics.ts, `standsBehind`), by the same rule, so it changes what the record says and never what anyone can read. It is a
 * write by the service role inside the core, called by the list of a Metric's Offers and by a hand-over. Idempotent: a withdrawn
 * Offer is never touched again. Answers how many it ended. `metricId` limits it to one Metric. */
export async function endLostOffers(workspaceId: string, metricId?: number, sight: typeof visibleMetricIdsStrict = visibleMetricIdsStrict): Promise<number> {
  let q = db().from("offers").select("id, metric_id, created_by").eq("source_workspace_id", workspaceId).is("withdrawn_at", null);
  if (metricId !== undefined) q = q.eq("metric_id", metricId);
  const { data: live, error } = await q;
  if (error) throw new Error(READ_FAILED);
  if (!live?.length) return 0;
  const lost = await lostOffers(workspaceId, live, sight);
  // Decided for all first, written after: no partial ending when a read failed.
  let ended = 0;
  for (const id of lost) if (await endOffer(workspaceId, null, id, "offer.ended")) ended++;
  return ended;
}

/** Whether this person is told of every Offer of the Metric: its Metric Owner and the Workspace Owners. */
const toldAllOffers = (role: string, metric: Pick<Metric, "owner_id">, personId: string) => role === "owner" || metric.owner_id === personId;
/** Whether this person is told of one Offer of a Metric they see: the above, and its maker. The one rule for the list and for Where used. */
const toldOffer = (role: string, metric: Pick<Metric, "owner_id">, personId: string, madeBy: unknown) => toldAllOffers(role, metric, personId) || madeBy === personId;

/** Of these live Offers of the actor's Workspace, those the actor is told of, each with its target's name (spec 0120; the same rule as
 * `listOffersOfMetric`, without its sweep: nothing is written). `known` is the Workspace's Metrics and the ones this actor sees. Ids
 * and target names only, and only of Offers of Metrics in `seen`. Lost Offers are left to the caller (`lostOffers`). */
export async function offerTargetsTold(actor: Actor, offerIds: readonly string[], known: { metrics: Metric[]; seen: ReadonlySet<number> }): Promise<Map<string, string>> {
  const role = await memberRole(actor);
  if (!role || !offerIds.length) return new Map();
  const told: Row[] = [];
  for (let at = 0; at < offerIds.length; at += 200) {
    const { data, error } = await db().from("offers").select("id, metric_id, target_workspace_id, created_by").eq("source_workspace_id", actor.workspaceId).is("withdrawn_at", null).in("id", offerIds.slice(at, at + 200));
    if (error) throw new Error(READ_FAILED);
    for (const o of data ?? []) {
      const metric = known.metrics.find((m) => m.id === o.metric_id);
      if (metric && known.seen.has(metric.id) && toldOffer(role, metric, actor.personId, o.created_by)) told.push(o);
    }
  }
  const targets = await workspaceRows([...new Set(told.map((o) => o.target_workspace_id as string))]);
  return new Map(told.map((o) => [o.id as string, String(targets.get(o.target_workspace_id as string)?.name ?? "")]));
}

/** Whether the actor made an Offer of this Metric (so they may see the list of their own). */
async function makerOfAny(actor: Actor, metricId: number): Promise<boolean> {
  const { data, error } = await db().from("offers").select("id").eq("source_workspace_id", actor.workspaceId).eq("metric_id", metricId).eq("created_by", actor.personId).limit(1);
  if (error) throw new Error(READ_FAILED);
  return Boolean(data?.length);
}

/** The Offers of one Metric for its source's Metric page: live and ended, with when and why. Only for the Metric Owner and the
 * Workspace Owners who see the Metric (all its Offers) and for an Offer's maker (their own); empty for everyone else, so no Offer
 * data is sent to anyone else. Ends first the Offers D3 no longer serves, so the list shows them as ended. */
export async function listOffersOfMetric(actor: Actor, metricId: number): Promise<OfferOfMetric[]> {
  const role = await memberRole(actor);
  if (!role || !Number.isSafeInteger(metricId)) return [];
  const all = await getMetrics(actor.workspaceId);
  const metric = all.find((m) => m.id === metricId);
  if (!metric || !(await visibleMetricIds(actor.workspaceId, actor.personId, all)).has(metric.id)) return [];
  const all_ = toldAllOffers(role, metric, actor.personId);
  // Only for who may see the list, and never in the way of it: a failed sweep leaves the Offers as they are (the read function
  // does not serve them anyway) and the list still loads.
  if (all_ || (await makerOfAny(actor, metric.id))) {
    try { await endLostOffers(actor.workspaceId, metric.id); } catch { console.error("Offers: the sweep of ended Offers failed"); }
  }
  const q = db().from("offers").select("id, target_workspace_id, created_by, created_at, withdrawn_at, beyond_members, allow_calculations, anonymous_standing").eq("source_workspace_id", actor.workspaceId).eq("metric_id", metric.id).order("created_at", { ascending: false });
  const { data: every, error } = await q;
  if (error) throw new Error(READ_FAILED);
  const data = (every ?? []).filter((o) => toldOffer(role, metric, actor.personId, o.created_by));
  if (!data.length) return [];
  const targets = await workspaceRows([...new Set(data.map((o) => o.target_workspace_id as string))]);
  // How each ended Offer ended, from the source's own Audit Log (the kind and the Metric are plain; the Offer's id is in the sealed details).
  const ended = data.filter((o) => o.withdrawn_at !== null);
  const how = new Map<string, "offer.withdrawn" | "offer.ended">();
  if (ended.length) {
    const events = await db().from("audit_events").select("id, kind, details").eq("workspace_id", actor.workspaceId).eq("object_type", "metric").eq("object_id", String(metric.id)).in("kind", ["offer.withdrawn", "offer.ended"]);
    if (events.error) throw new Error(READ_FAILED);
    for (const e of await openRows("audit_events", actor.workspaceId, (events.data ?? []) as Row[])) {
      const id = (e.details as Row | null)?.offer;
      if (typeof id === "string") how.set(id, e.kind as "offer.withdrawn" | "offer.ended");
    }
  }
  // Only with Offers on: with the switch off nothing counts, and the Offers list stays as it was.
  const standing = [...new Set(data.filter((o) => o.withdrawn_at === null).map((o) => o.target_workspace_id as string))];
  const on = await offersAreOn();
  const shown = on ? await dashboardsShowing(standing, metric.id) : new Map<string, number>();
  const shownDecks = on ? await decksShowing(standing, metric.id) : new Map<string, number>();
  const used = new Map<string, number>();
  for (const o of data) if (o.withdrawn_at === null) used.set(o.id as string, shown.get(o.target_workspace_id as string) ?? 0);
  // Calculated Metrics resting on a live Offer: one count per Offer, nothing else (decision 9).
  const calculating = on ? await calculatedMetricsByOffer(data.filter((o) => o.withdrawn_at === null && o.allow_calculations === true).map((o) => ({ id: o.id as string, metricId: metric.id, targetId: o.target_workspace_id as string }))) : new Map<string, number>();
  // Only for what ended: the count of values the targets kept, which the source cannot remove (nothing here writes to a target's Metric).
  const kept = ended.length ? await keptValuesByOffer(ended.filter((o) => o.withdrawn_at).map((o) => ({ id: o.id as string, endedAt: String(o.withdrawn_at) }))) : new Map<string, number>();
  return data.map((o): OfferOfMetric => {
    const target = targets.get(o.target_workspace_id as string);
    const base = { id: o.id as string, targetName: String(target?.name ?? ""), madeAt: String(o.created_at), usedOn: null, usedOnDecks: null, usedInCalculations: null, keptValues: null, beyond: o.withdrawn_at === null && o.beyond_members === true, allowCalculations: o.withdrawn_at === null && o.allow_calculations === true, anonymousStanding: o.withdrawn_at === null && o.anonymous_standing === true };
    if (o.withdrawn_at === null) return { ...base, usedOn: used.get(o.id as string) ?? 0, usedOnDecks: shownDecks.get(o.target_workspace_id as string) ?? 0, usedInCalculations: o.allow_calculations === true ? calculating.get(o.id as string) ?? 0 : null, state: metric.archived_at ? "paused" : "live", endedAt: null, endedBecause: null };
    const kind = how.get(o.id as string);
    // No entry (the log is kept for a limited time): switching Accepts Offers off is the one way that ends Offers without one.
    const reason: OfferEndedReason = kind === "offer.ended" ? "maker_lost_right" : kind === "offer.withdrawn" ? "withdrawn" : target?.accepts_offers === true ? "withdrawn" : "target_stopped_accepting";
    return { ...base, state: "ended", endedAt: String(o.withdrawn_at), endedBecause: OFFER_ENDED_WORDS[reason], keptValues: kept.get(o.id as string) ?? 0 };
  });
}

/** After a hand-over: ends the Offers the old owner's hand-over leaves unserved (D3) and tells the new Metric Owner how many, in
 * their own way. Never fails the hand-over: the read function refuses those Offers anyway. */
export async function offersAfterHandOver(workspaceId: string, metric: { id: number; name: string; slug: string }, newOwnerId: string, senderId: string, /** Takes the notice instead of sending it: a change of many Metrics sends one (spec 0138). */ tell: (n: Parameters<typeof deliverNotice>[1]) => unknown = (n) => deliverNotice(workspaceId, n)): Promise<void> {
  try {
    const ended = await endLostOffers(workspaceId, metric.id);
    if (!ended) return;
    await tell({ recipientId: newOwnerId, senderId, subject: `${ended === 1 ? "An Offer" : `${ended} Offers`} of ${metric.name} ended`, text: `${metric.name} is yours now, so ${ended === 1 ? "the Offer" : "the Offers"} of it to other Workspaces made by the previous owner ended with the hand-over. The other Workspaces lost it. You can offer it again from its page.`, link: `/metrics/${metric.slug}?tab=settings`, quiet: true });
  } catch {
    console.error("Offers: could not end the Offers after a hand-over");
  }
}

/** What both switches of an Offer check first (one answer for every refusal): a live Offer of the actor's Workspace, a member who may
 * change it (turning ON needs the right to offer the Metric and a Metric an Offer can carry; turning OFF only takes access away, so
 * the maker, the Metric Owner and the Workspace Owners may), and, when `ordinaryOnly`, both Workspaces ordinary (never the demo, a
 * Practice or a Trial Workspace). Returns the Offer's id, the Metric and the two Workspace rows. */
async function switchPreflight(actor: Actor, offerId: unknown, on: unknown, ordinaryOnly: boolean): Promise<{ id: string; metric: Metric; src: Row; target: Row }> {
  refuseInDemo(actor);
  const refused = new Forbidden("You may not change this Offer.");
  if (typeof offerId !== "string" || !UUID.test(offerId) || typeof on !== "boolean") throw refused;
  const role = await memberRole(actor);
  if (!role) throw refused;
  const { data: offer, error } = await db().from("offers").select("id, metric_id, target_workspace_id, created_by, withdrawn_at").eq("id", offerId.toLowerCase()).eq("source_workspace_id", actor.workspaceId).maybeSingle();
  if (error) throw new Error(READ_FAILED);
  if (!offer || offer.withdrawn_at !== null) throw refused;
  let metric: Metric;
  // Turning a switch ON widens an Offer, so a Workspace that holds what goes out refuses it (spec 0136).
  if (on && (await holdOf(actor.workspaceId)).on) throw new Error(HELD_REFUSED);
  if (on) {
    // Turning ON is judged here, not left to the caller.
    if (!(await offersAreOn())) throw refused;
    try { metric = (await offerable(actor, offer.metric_id)).metric; } catch (e) { if (e instanceof Forbidden) throw refused; throw e; }
    if (!carriesInOffer(metric) || metric.archived_at) throw refused;
  } else {
    const all = await getMetrics(actor.workspaceId);
    const found = all.find((m) => m.id === offer.metric_id);
    if (!found || !(offer.created_by === actor.personId || found.owner_id === actor.personId || role === "owner")) throw refused;
    metric = found;
  }
  const rows = await workspaceRows([actor.workspaceId, offer.target_workspace_id as string]);
  const [src, target] = [rows.get(actor.workspaceId), rows.get(offer.target_workspace_id as string)];
  if (!src || !target || (ordinaryOnly && on && (!isOrdinaryWorkspace(src) || !isOrdinaryWorkspace(target)))) throw refused;
  return { id: offerId.toLowerCase(), metric, src, target };
}

/** The beyond-members switch of one Offer (spec 0088 D1, D3, D6; GLOSSARY: Offer): whether the offered number may also reach people the
 * target's members do not make up: View Links of every kind, Decks shared by link, Guests of the target, Access Keys, API and MCP.
 * OFF by default (`makeOffer` always makes it off). Who may: turning it ON needs the right to offer this Metric (`offerable`: the
 * Metric Owner or a Workspace Owner who sees it, an Admin only for a Metric they own) and a Metric an Offer can carry, not archived;
 * turning it OFF only takes access away, so the Offer's maker, the Metric Owner and the Workspace Owners may. Never a Guest or a key.
 * A withdrawn Offer never changes. The switch and its Audit Log entries, in the source and in the target, are written by one database
 * function in one transaction, so the switch never changes without its record and the record never stands without the change. The
 * target's entry names the Metric and the source Workspace and never the person (they are not a member of the target). Already as asked:
 * nothing is written. Answers whether it changed. One answer for every refusal. */
export async function setOfferBeyondMembers(actor: Actor, offerId: unknown, on: unknown): Promise<{ changed: boolean }> {
  const { id, metric, src, target } = await switchPreflight(actor, offerId, on, false);
  const beyond = on ? "on" : "off";
  let sourceEvent: Record<string, unknown>, targetEvent: Record<string, unknown>;
  try {
    sourceEvent = await sealedAuditRowIn(actor.workspaceId, actor.personId, { kind: "offer.beyond_changed", object: { type: "metric", id: metric.id, name: metric.name }, details: { offer: id, to: String(target.name), beyond } });
    targetEvent = await sealedAuditRowIn(target.id as string, null, { kind: "offer.received_beyond_changed", object: { type: "workspace", id: target.id as string, name: String(target.name) }, details: { metric: metric.name, from: String(src.name), beyond } }, "Another Workspace of your Organisation");
  } catch {
    throw new Error("This could not be recorded in the Audit Log, so nothing was changed. Try again in a moment.");
  }
  const { data, error: failed } = await db().rpc("set_offer_beyond_members", { p_offer: id, p_source: actor.workspaceId, p_on: on, p_source_event: sourceEvent, p_target_event: targetEvent });
  if (failed) throw new Error("The switch could not be changed. Nothing was changed.");
  return { changed: data === true };
}

/** The "Allow use in calculated Metrics" switch of one Offer (spec 0104 D1, D3, D8, Owner question 3; GLOSSARY: Offer, Offered Metric): whether
 * the target may keep a copy of the offered numbers inside a calculation. OFF by default (`makeOffer` always makes it off). Who may,
 * exactly as for the beyond-members switch: turning it ON needs the right to offer this Metric (`offerable`) and a Metric an Offer
 * can carry, not archived, with both Workspaces ordinary (never the demo, a Practice or a Trial Workspace); turning it OFF only stops
 * the future, so the Offer's maker, the Metric Owner and the Workspace Owners may. Never a Guest or a key. A withdrawn Offer never
 * changes. It stays changeable after a calculation exists: off stops new values only. The switch and its entry in the SOURCE's Audit
 * Log are written by one database function in one transaction. The log names the Offer, the target and the switch, never a number.
 * Already as asked: nothing is written. Answers whether it changed. One answer for every refusal. */
export async function setOfferAllowCalculations(actor: Actor, offerId: unknown, on: unknown): Promise<{ changed: boolean }> {
  const { id, metric, target } = await switchPreflight(actor, offerId, on, true);
  let sourceEvent: Record<string, unknown>;
  try {
    sourceEvent = await sealedAuditRowIn(actor.workspaceId, actor.personId, { kind: "offer.calculations_changed", object: { type: "metric", id: metric.id, name: metric.name }, details: { offer: id, to: String(target.name), calculations: on ? "on" : "off" } });
  } catch {
    throw new Error("This could not be recorded in the Audit Log, so nothing was changed. Try again in a moment.");
  }
  const began = Date.now() - 5000;
  const { data, error: failed } = await db().rpc("set_offer_allow_calculations", { p_offer: id, p_source: actor.workspaceId, p_on: on, p_source_event: sourceEvent });
  if (failed) throw new Error("The switch could not be changed. Nothing was changed.");
  // Switching off stops what rests on it, in the same transaction; the log gets the count (decision 8).
  if (data === true && !on) await recordCalculationsStopped(actor.workspaceId, actor.personId, { id, metricId: metric.id, metricName: metric.name, targetName: String(target.name), targetId: String(target.id) }, began);
  return { changed: data === true };
}

/** The "May count in the fund's anonymous view" switch of one Offer (spec 0097 Part B, rule 1; GLOSSARY: Offer, Peer standing): whether the
 * target may count this Metric among the peers of an anonymous view it publishes to its companies. OFF by default (`makeOffer` always makes
 * it off). Who may, exactly as for the other switches: turning it ON needs the right to offer this Metric (`offerable`), a Metric an Offer
 * can carry, not archived, both Workspaces ordinary; turning it OFF only takes the Metric out of views, so the maker, the Metric Owner and
 * the Workspace Owners may. Never a Guest or a key. A withdrawn Offer never changes. The switch and its entries in both Audit Logs are
 * written by one database function in one transaction; the target's entry names this Workspace only. Switching off takes effect at the
 * next read of every view (the read judges the live Offer and the switch, never a stored copy). Answers whether it changed. */
export async function setOfferAnonymousStanding(actor: Actor, offerId: unknown, on: unknown): Promise<{ changed: boolean }> {
  const { id, metric, src, target } = await switchPreflight(actor, offerId, on, true);
  let sourceEvent: Record<string, unknown>, targetEvent: Record<string, unknown>;
  try {
    sourceEvent = await sealedAuditRowIn(actor.workspaceId, actor.personId, { kind: "offer.anonymous_changed", object: { type: "metric", id: metric.id, name: metric.name }, details: { offer: id, to: String(target.name), anonymous: on ? "on" : "off" } });
    targetEvent = await sealedAuditRowIn(target.id as string, null, { kind: "offer.received_anonymous_changed", object: { type: "workspace", id: target.id as string, name: String(target.name) }, details: { from: String(src.name), anonymous: on ? "on" : "off" } }, "Another Workspace of your Organisation");
  } catch {
    throw new Error("This could not be recorded in the Audit Log, so nothing was changed. Try again in a moment.");
  }
  const { data, error: failed } = await db().rpc("set_offer_anonymous_standing", { p_offer: id, p_source: actor.workspaceId, p_on: on, p_source_event: sourceEvent, p_target_event: targetEvent });
  if (failed) throw new Error("The switch could not be changed. Nothing was changed.");
  return { changed: data === true };
}
