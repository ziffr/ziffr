// Sharing (GLOSSARY: Share, Viewer, Editor, Group, View Link): sharing a Metric, dashboard or deck with a person or
// a Group, "who can see this", and asking for access. Every function takes the Actor first; only the owner shares
// their own things, only with members of the same Workspace, and Guests share nothing.
import { mailName } from "./mail-links";
import { cellsAmong } from "./hierarchy-access";
import { recheckHeldPeriods } from "./range-hold";
import { AsyncLocalStorage } from "node:async_hooks";
import { db } from "./db";
import { allRows, mustRead } from "./workspace-data";
import { assertOutsidersMayReceive } from "./derived-offered";
import { track } from "./analytics";
import { openOne } from "./sealed-columns";
import { assertCan, Forbidden, Refused, type Actor } from "./actor";
import { assertSeesMetricsOrOffered, notOwn, offeredTiles } from "./offered-dashboards";
import { audience, getGroups, visibleDashboards, visibleDecks, visibleMetricIds, type ObjectType, type Audience } from "./access";
import { deckMetricIds } from "./visibility";
import { widgetMetricIds } from "./widget-metrics";
import { getMetrics } from "./workspace-data";
import type { ShareRole } from "./types";
import { deliverNotice } from "./deliveries";
import { audit } from "./audit-log";
import { refuseSeededOne, visitorMembersOnly } from "./demo-visitor-metrics";
import { visitorGroupPeople, visitorShowsOnlySeen } from "./demo-visitor-sharing";

const TYPES: ObjectType[] = ["metric", "dashboard", "deck"];
const table = (t: ObjectType) => (t === "metric" ? "metrics" : t === "deck" ? "decks" : "dashboards");
/** The object of a Workspace that is shared, with a Metric's sealed name opened (the other kinds keep theirs in clear). */
async function sharedObject(ws: string, type: ObjectType, id: number) {
  const { data } = await db().from(table(type)).select("*").eq("id", id).eq("workspace_id", ws).maybeSingle();
  return type === "metric" ? openOne("metrics", ws, data) : data;
}
const path = (t: ObjectType, id: number, slug?: string) => (t === "metric" ? `/metrics/${slug}` : `/${t}s/${id}`);

/** What asking for access sets off: a notice through the recipient's Connector. */
export type NoticeEffects = {
  /** Sends a person a short notice through their Connector. */
  notify: (n: { recipientId: string; senderId: string; subject: string; text: string; link: string }) => Promise<void>;
};

/** The core's own notices, in the actor's workspace. */
export const noticeEffectsFor = (actor: Actor): NoticeEffects => ({ notify: (n) => deliverNotice(actor.workspaceId, n) });

/** Refuses anything but Metrics, dashboards and decks. */
function assertType(type: ObjectType) {
  if (!TYPES.includes(type)) throw new Forbidden();
}

/** Whether the actor sees this Metric, dashboard or deck. */
export async function canSee(actor: Actor, type: ObjectType, id: number): Promise<boolean> {
  const ws = actor.workspaceId;
  if (type === "metric") return (await visibleMetricIds(ws, actor.personId, await getMetrics(ws))).has(id);
  if (type === "dashboard") return (await visibleDashboards(ws, actor.personId)).some((d) => d.id === id);
  return (await visibleDecks(ws, actor.personId)).some((d) => d.id === id);
}

// The Metrics a person sees, worked out once for the reads of one page (a Metric page asks it a dozen times, each a
// handful of queries). Only inside `readingOnce`, which a page wraps around reads and never around a change, so nothing
// outlives one render and a Share made a moment later is never missed.
const seenOnce = new AsyncLocalStorage<Map<string, Promise<Set<number>>>>();

/** A runner for the reads of one page: inside it `assertSeesMetrics` works out who sees which Metric once per person. Made per render, used for reads only. */
export function readingOnce(): <T>(reads: () => Promise<T>) => Promise<T> {
  const memo = new Map<string, Promise<Set<number>>>();
  return (reads) => seenOnce.run(memo, reads);
}

/** Refuses Metrics the actor does not see. */
export async function assertSeesMetrics(actor: Actor, ids: number[]) {
  if (!ids.length) return;
  const memo = seenOnce.getStore();
  const key = `${actor.workspaceId}:${actor.personId}`;
  const work = () => getMetrics(actor.workspaceId).then((metrics) => visibleMetricIds(actor.workspaceId, actor.personId, metrics));
  let pending = memo?.get(key);
  if (!pending) { pending = work(); memo?.set(key, pending); }
  const visible = await pending;
  if (!ids.every((id) => visible.has(id))) throw new Forbidden();
}

/** Refuses people who are not members of the actor's workspace (Contacts are not: nothing is shared with them). */
export async function assertMembersIn(actor: Actor, personIds: string[]) {
  const ids = [...new Set(personIds.map(String))];
  if (!ids.length) return;
  const { data } = await db().from("memberships").select("user_id").eq("workspace_id", actor.workspaceId).in("user_id", ids);
  if ((data ?? []).length !== ids.length) throw new Forbidden();
}

/** The thing to be shared, if the actor owns it in their workspace; a shared deck must only show Metrics its
 * owner sees, because whoever it is shared with sees them too. */
export async function ownedForSharing(actor: Actor, type: ObjectType, id: number, role: ShareRole | null) {
  assertType(type);
  assertCan(actor, "share");
  if (role !== null && role !== "viewer" && role !== "editor") throw new Forbidden();
  const obj = await sharedObject(actor.workspaceId, type, id);
  if (!obj || obj.owner_id !== actor.personId) throw new Forbidden();
  // The database refuses it too; this says why (spec 0131).
  if (type === "metric" && role && (await cellsAmong(actor.workspaceId, [id])).size) throw new Refused("A number of a Hierarchy is shared only through the Hierarchy.");
  // In the demo a visitor shares only what a visitor made, with the demo's made-up people: the seed's Shares are everyone's (spec 0051, ticket 11).
  await refuseSeededOne(actor, table(type), id);
  // A Deck may show an Offered Metric (spec 0100): the twin accepts a live one the owner reads as a member, so the Deck can go to a colleague who is
  // a member too. A Guest recipient is held to the outsider rule in `assertNotOutsideForOffered`, so nothing here widens who sees a number.
  if (type === "deck" && role) await assertSeesMetricsOrOffered(actor, deckMetricIds(obj.document, obj.made));
  return obj;
}

/** Refuses a Share that would put a calculation over offered numbers, for members only (spec 0104 decision 4), in front of a Guest: of the Metric
 * itself, or of a Dashboard or Deck that shows it. */
async function assertNotOutsideForOffered(ws: string, type: ObjectType, id: number, obj: { document?: unknown; made?: unknown; owner_id?: unknown }, people: string[], by: string | null = null) {
  if (!people.length) return;
  const guests = await db().from("memberships").select("user_id").eq("workspace_id", ws).eq("role", "guest").in("user_id", people);
  if (guests.error) throw new Error("This could not be checked. Nothing was shared.");
  if (!(guests.data ?? []).length) return;
  await assertGuestMayReceive(ws, type, id, obj, by);
}

/** The Metrics a dashboard's widgets show, so what a Share of it opens. */
export async function dashboardMetricIds(ws: string, id: number): Promise<number[]> {
  const found = await db().from("widgets").select("id, metric_ids, settings").eq("workspace_id", ws).eq("dashboard_id", id);
  if (found.error) throw new Error("This could not be checked. Nothing was shared.");
  const ids: number[] = [];
  for (const r of found.data ?? []) { const w = (await openOne("widgets", ws, r)) as { metric_ids?: number[]; settings?: never }; ids.push(...widgetMetricIds(w.metric_ids ?? [], w.settings)); }
  return ids;
}

/** The part of the rule above that does not need a person: refuses what a Guest may not receive of this Metric, dashboard or deck. */
async function assertGuestMayReceive(ws: string, type: ObjectType, id: number, obj: { document?: unknown; made?: unknown; owner_id?: unknown }, by: string | null = null) {
  let ids: number[] = [id];
  if (type === "deck") ids = deckMetricIds(obj.document as never, obj.made as never);
  else if (type === "dashboard") ids = await dashboardMetricIds(ws, id);
  await assertOutsidersMayReceive(ws, ids, by);
  // A number offered by another Workspace goes to a Guest only while its Offer has Beyond members on (read as `beyond`, as the owner): any other
  // (switched off, withdrawn, gone) refuses the whole Share, naming nothing.
  const foreign = await notOwn(ws, ids);
  if (!foreign.length) return;
  const tiles = await offeredTiles({ personId: String(obj.owner_id), workspaceId: ws, role: "member" }, foreign, "beyond", Number.MAX_SAFE_INTEGER);
  if (!foreign.every((n) => tiles?.[n]?.state === "available")) throw new Refused("This holds numbers that are for the members of this Workspace only, so it cannot be shared with a Guest.");
}

/** Whether a Guest may still be given this thing (the same rule as a direct Share to a Guest); false for anything that cannot be checked. For the accept of an
 * invitation that carries a Share (`invitations.ts`): the thing may have changed since it was offered. */
export async function guestMayReceive(ws: string, type: ObjectType, id: number): Promise<boolean> {
  try {
    assertType(type);
    const obj = await sharedObject(ws, type, id);
    if (!obj) return false;
    await assertGuestMayReceive(ws, type, id, obj, String(obj.owner_id));
    return true;
  } catch { return false; }
}

/** The checks of a direct Share for a person who is not in the Workspace yet, run before an invitation carries one (`inviteAndShare`): the actor owns the thing
 * and may share, the level is Viewer or Editor, and a Guest is only given a view of what a Guest may receive. */
export async function assertMayShareWithInvitee(actor: Actor, type: ObjectType, id: number, role: ShareRole, asGuest: boolean): Promise<void> {
  const obj = await ownedForSharing(actor, type, id, role);
  if (asGuest) {
    if (role !== "viewer") throw new Forbidden("A Guest can only be given a view.");
    await assertGuestMayReceive(actor.workspaceId, type, id, obj, actor.personId);
  }
}

/** The people in a Group of the Workspace (Everyone: every member). */
async function groupPeople(ws: string, groupId: number): Promise<string[]> {
  return (await getGroups(ws)).find((g) => g.id === groupId)?.members ?? [];
}

/** The role of the Share to one person or Group, or null where there is none. Throws when it cannot be read: never "none" by mistake. */
export async function shareRoleOf(ws: string, type: ObjectType, id: number, to: { person: string | null; group: number | null }): Promise<ShareRole | null> {
  const q = db().from("shares").select("role").eq("workspace_id", ws).eq("object_type", type).eq("object_id", id);
  const { data, error } = await (to.person ? q.eq("user_id", to.person) : q.eq("group_id", Number(to.group)));
  if (error) throw new Error("The Share could not be read. Try again.");
  return (data?.[0]?.role as ShareRole | undefined) ?? null;
}

/** Shares something the actor owns with a member as Viewer or Editor; null takes the Share away. */
export async function share(actor: Actor, type: ObjectType, id: number, personId: string, role: ShareRole | null) {
  const obj = await ownedForSharing(actor, type, id, role);
  if (personId === actor.personId) throw new Forbidden();
  await assertMembersIn(actor, [personId]);
  // A calculation over offered numbers that are for members only goes to no Guest (spec 0104 decision 4).
  if (role) await assertNotOutsideForOffered(actor.workspaceId, type, id, obj, [personId], actor.personId);
  // In the demo a Share may only show the recipient Metrics they see already (spec 0051, ticket 11).
  if (role) await visitorShowsOnlySeen(actor, type, id, [personId]);
  // Changed in place, so a refusal (a full cap) leaves the Share as it was.
  const { data: was, error: readError } = await db().from("shares").select("role").eq("workspace_id", actor.workspaceId).eq("object_type", type).eq("object_id", id).eq("user_id", personId);
  if (readError) throw new Error("The Share could not be read. Try again.");
  if (!role) {
    const { error } = was?.length ? await db().from("shares").delete().eq("workspace_id", actor.workspaceId).eq("object_type", type).eq("object_id", id).eq("user_id", personId) : { error: null };
    if (error) throw new Error("The Share could not be taken away. Try again.");
  }
  else if (!was?.length) { const { error } = await db().from("shares").insert({ object_type: type, object_id: id, user_id: personId, role, workspace_id: actor.workspaceId }); if (!error) track(actor, "share_created", { kind: "person", on: type }); }
  else if (was[0].role !== role) await db().from("shares").update({ role }).eq("workspace_id", actor.workspaceId).eq("object_type", type).eq("object_id", id).eq("user_id", personId);
  const { data: p } = await db().from("profiles").select("name").eq("id", personId).maybeSingle();
  // A Share may make someone able to decide a value held outside the Allowed range: it gets its task (range-hold.ts).
  if (role && type === "metric") await recheckHeldPeriods(actor.workspaceId, id).catch((e) => console.error("Held values could not be asked again:", e instanceof Error ? e.message : e));
  await auditShare(actor, type, obj, (was?.[0]?.role as ShareRole | undefined) ?? null, role, { to_type: "person", to_id: personId, to_name: (p?.name as string | undefined) ?? null });
}

/** Records a Share given, changed or taken away; nothing when nothing changed. */
async function auditShare(actor: Actor, type: ObjectType, obj: { id: number; name: string }, was: ShareRole | null, role: ShareRole | null, to: { to_type: string; to_id: string | number; to_name: string | null }) {
  if (was === role) return;
  await audit(actor, { kind: role ? "share.granted" : "share.removed", object: { type, id: obj.id, name: obj.name }, details: { ...to, to_id: String(to.to_id), role: role ?? was, from_role: role && was ? was : null } });
}

/** Shares something the actor owns with a Group: everyone in it, now and later; null takes the Share away. */
export async function shareWithGroup(actor: Actor, type: ObjectType, id: number, groupId: number, role: ShareRole | null) {
  const obj = await ownedForSharing(actor, type, id, role);
  const { data: g } = await db().from("groups").select("id, name").eq("id", groupId).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (!g) throw new Forbidden();
  if (role) await assertNotOutsideForOffered(actor.workspaceId, type, id, obj, await groupPeople(actor.workspaceId, groupId), actor.personId);
  if (role) await visitorShowsOnlySeen(actor, type, id, await visitorGroupPeople(actor, groupId));
  const { data: was, error: readError } = await db().from("shares").select("role").eq("workspace_id", actor.workspaceId).eq("object_type", type).eq("object_id", id).eq("group_id", groupId);
  if (readError) throw new Error("The Share could not be read. Try again.");
  if (!role) {
    const { error } = was?.length ? await db().from("shares").delete().eq("workspace_id", actor.workspaceId).eq("object_type", type).eq("object_id", id).eq("group_id", groupId) : { error: null };
    if (error) throw new Error("The Share could not be taken away. Try again.");
  }
  else if (!was?.length) { const { error } = await db().from("shares").insert({ object_type: type, object_id: id, group_id: groupId, role, workspace_id: actor.workspaceId }); if (!error) track(actor, "share_created", { kind: "group", on: type }); }
  else if (was[0].role !== role) await db().from("shares").update({ role }).eq("workspace_id", actor.workspaceId).eq("object_type", type).eq("object_id", id).eq("group_id", groupId);
  if (role && type === "metric") await recheckHeldPeriods(actor.workspaceId, id).catch((e) => console.error("Held values could not be asked again:", e instanceof Error ? e.message : e));
  await auditShare(actor, type, obj, (was?.[0]?.role as ShareRole | undefined) ?? null, role, { to_type: "group", to_id: groupId, to_name: g.name as string });
}

/** Whether the actor may read who has access to a Metric: they see it, and are its Metric Owner or a Workspace Owner. The
 * Workspace Role is read from the membership, never taken from the caller. */
export async function maySeeMetricAccess(actor: Actor, metricId: number): Promise<boolean> {
  if (!Number.isSafeInteger(metricId) || !(await canSee(actor, "metric", metricId))) return false;
  const [metric, me] = await Promise.all([
    db().from("metrics").select("owner_id").eq("workspace_id", actor.workspaceId).eq("id", metricId).maybeSingle(),
    db().from("memberships").select("role").eq("workspace_id", actor.workspaceId).eq("user_id", actor.personId).maybeSingle(),
  ]);
  if (metric.error || me.error) throw new Error("Access could not be read. Try again.");
  return !!metric.data && !!me.data && (metric.data.owner_id === actor.personId || me.data.role === "owner");
}

/** What only a Metric's list adds: who of the people with access is a Guest or gets an Alert (only people with access are
 * listed), and the Workspaces it is offered to, by name only: never a person of another Workspace. */
async function metricAccessExtras(actor: Actor, id: number, people: Audience) {
  const ws = actor.workspaceId;
  const [guests, alerts, offers] = await Promise.all([
    allRows<{ user_id: string }>((from, to) => mustRead(db().from("memberships").select("user_id").eq("workspace_id", ws).eq("role", "guest").order("user_id").range(from, to), "Access could not be read. Try again.")),
    // Alerts on this Workspace's own Metric only: an Alert on an offered number belongs to the other Workspace (source_workspace_id).
    allRows<{ person_id: string }>((from, to) => mustRead(db().from("alerts").select("person_id").eq("workspace_id", ws).eq("metric_id", id).is("source_workspace_id", null).is("paused", null).eq("paused_by_person", false).order("id").range(from, to), "Access could not be read. Try again.")),
    import("./offers").then((m) => m.listOffersOfMetric(actor, id)),
  ]);
  const guest = new Set(guests.map((g) => g.user_id));
  const alerted = new Set(alerts.map((a) => a.person_id));
  return {
    people: people.filter((p) => p.how.length).map((p) => ({ person: p.person, how: [...(guest.has(p.person) ? ["Guest"] : []), ...p.how, ...(alerted.has(p.person) ? ["gets an Alert"] : [])] })),
    offeredTo: [...new Set(offers.filter((o) => o.state !== "ended").map((o) => (o.state === "paused" ? `${o.targetName} (paused)` : o.targetName)))],
  };
}

/** Who can see something and why; only for people who see it themselves, and for a Metric only for its Metric Owner and the
 * Workspace Owners. The owner also gets open requests. */
export async function whoCanSee(actor: Actor, type: ObjectType, id: number) {
  assertType(type);
  if (!(await (type === "metric" ? maySeeMetricAccess(actor, id) : canSee(actor, type, id)))) throw new Forbidden();
  const a = await audience(actor.workspaceId, type, id, actor.personId, actor.role);
  if (!a) throw new Forbidden();
  const isOwner = a.owner === actor.personId;
  const requests = isOwner
    ? (await db().from("access_requests").select("id, requester_id, created_at").eq("workspace_id", actor.workspaceId).eq("object_type", type).eq("object_id", id).eq("status", "open").order("id")).data ?? []
    : [];
  const extras = type === "metric" ? await metricAccessExtras(actor, id, a.people) : { people: a.people, offeredTo: [] as string[] };
  return { owner: a.owner, ...extras, isOwner, requests };
}

/** Asks the owner for access to something in the actor's workspace; the owner hears about it. Returns what happened. */
export async function requestAccess(actor: Actor, type: ObjectType, id: number, effects: NoticeEffects = noticeEffectsFor(actor)): Promise<string> {
  assertType(type);
  // A Metric is never asked for: no screen offers it, and an answer here would tell whether the id exists (the same
  // refusal as for a missing one, issue #3390).
  if (type === "metric") throw new Forbidden();
  const obj = await sharedObject(actor.workspaceId, type, id);
  if (!obj) throw new Forbidden();
  if (await canSee(actor, type, id)) return "You can see it already.";
  // In the demo the owner must be one of its made-up people: the notice goes to the Outbox, never anywhere else.
  await visitorMembersOnly(actor, [obj.owner_id]);
  const { data: open } = await db().from("access_requests").select("id").eq("workspace_id", actor.workspaceId).eq("requester_id", actor.personId).eq("object_type", type).eq("object_id", id).eq("status", "open").maybeSingle();
  if (open) return "You asked already; the owner has it.";
  await db().from("access_requests").insert({ requester_id: actor.personId, object_type: type, object_id: id, workspace_id: actor.workspaceId });
  const { data: me } = await db().from("profiles").select("name").eq("id", actor.personId).single();
  const who = mailName(me?.name ?? "Someone");
  await effects.notify({ recipientId: obj.owner_id, senderId: actor.personId, subject: `${who} asks to see ${obj.name}`, text: `${who} asks for access to the ${type} ${obj.name}. Grant or decline it under “Who can see this”.`, link: path(type, id, obj.slug) });
  return "Asked. The owner gets a message.";
}

/** The owner grants Viewer access or declines; the requester is told either way. Granting is sharing. */
export async function decideAccess(actor: Actor, requestId: number, grant: boolean, effects: NoticeEffects = noticeEffectsFor(actor)) {
  const { data: r } = await db().from("access_requests").select("*").eq("id", requestId).eq("status", "open").eq("workspace_id", actor.workspaceId).maybeSingle();
  if (!r) throw new Forbidden();
  const obj = await sharedObject(actor.workspaceId, r.object_type, r.object_id);
  if (!obj || obj.owner_id !== actor.personId) throw new Forbidden();
  // Someone who has left the workspace since asking gets no access: the request is declined, not left open.
  const { data: stillHere } = await db().from("memberships").select("user_id").eq("workspace_id", actor.workspaceId).eq("user_id", r.requester_id).maybeSingle();
  if (!stillHere) grant = false;
  if (grant) await share(actor, r.object_type, r.object_id, r.requester_id, "viewer");
  await db().from("access_requests").update({ status: grant ? "granted" : "declined" }).eq("id", requestId).eq("workspace_id", actor.workspaceId);
  // A declined asker may not see the thing, so the notice names nothing and links only to the app's home.
  await effects.notify(grant
    ? { recipientId: r.requester_id, senderId: actor.personId, subject: `You can now see ${obj.name}`, text: `${obj.name} is shared with you as Viewer.`, link: path(r.object_type, r.object_id, obj.slug) }
    : { recipientId: r.requester_id, senderId: actor.personId, subject: "Your request was declined", text: "The owner declined your request.", link: "/" });
}
