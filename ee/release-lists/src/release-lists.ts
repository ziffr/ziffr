// Release Lists and the Owner-only Release (spec 0081, ticket #1709; GLOSSARY: Release List, Release, Recipient, Feature
// Access): an Owner puts Metrics in a list, in a fixed order, and publishes a Release when a number is new or changed, always
// with a reason. A Release is a copy of the Metric's latest value taken when the Owner publishes, so a value that is
// submitted, imported or changed afterwards reaches nobody until the next Release. Only an Owner does any of this: never a
// Member, an Admin, a Guest, an Access Key, a Connector, a Feed or a Stand-in (they cannot be an Owner's Actor), and an Owner
// sees only their own lists. Lapse (spec 0081, decision 7): creating a list, adding a Metric and publishing a Release call
// assertFeature("release_lists") and stop when access is missing; reading and withdrawing never do. Nothing here is sent to
// a Recipient; the Recipient reader and the notices are later tickets.
import { Forbidden, Refused, type Actor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { assertFeature } from "@ziffr/core/feature-access";
import { visibleMetricIds } from "@ziffr/core/access";
import { allRows, getLatestObservations, getMetrics } from "@ziffr/core/workspace-data";
import type { Metric } from "@ziffr/core/types";

/** Thrown when a Metric would be added to a list that already has Recipients and the Owner has not yet said yes: it names
 * who would gain access, so the screen can ask first (GLOSSARY: Release List). */
export class ConfirmationNeeded extends Refused {
  constructor(public recipients: string[]) {
    super("Adding this Metric lets the people on this list see it. Confirm to add it.");
    this.name = "ConfirmationNeeded";
  }
}

/** A Release List as the Owner sees it in a list of lists. */
export type ReleaseListSummary = { id: string; name: string; createdAt: string; metrics: number; recipients: number };

/** One published version of a number: what the Owner published, and whether it was withdrawn since. */
export type ReleaseView = {
  id: string; metricId: number | null; version: number; metricName: string; unit: string; format: string; decimals: number;
  periodStart: string; value: number; reason: string; publishedAt: string;
  withdrawn: { at: string; reason: string } | null;
};

/** A Metric in a list: its place, and its latest Release (null before the first, or when that one was withdrawn). */
export type ReleaseListItemView = { metricId: number; name: string; position: number; latest: ReleaseView | null };

/** One Release List with its Metrics in order and every Release, newest first. */
export type ReleaseListDetail = { id: string; name: string; createdAt: string; items: ReleaseListItemView[]; recipients: string[]; releases: ReleaseView[] };

/** What adding a Metric to a list would do: whether it is in already, and who would gain access. */
export type AddMetricPreview = { alreadyInList: boolean; recipients: string[] };

const NAME_MAX = 120;
const REASON_MAX = 500;
const plain = (s: unknown, what: string, max: number): string => {
  if (typeof s !== "string" || s.trim().length < 1 || s.trim().length > max || /[\u0000-\u001f\u007f<>]/.test(s)) throw new Refused(`${what} is plain text of 1 to ${max} characters.`);
  return s.trim();
};

/** Only an Owner's own sign-in passes: an Access Key (which carries `key`) and every other role are refused. */
function assertOwner(actor: Actor): void {
  if ((actor as { key?: unknown }).key || actor.role !== "owner") throw new Forbidden("Only an Owner can do this.");
}

/** The Metric, if the Owner sees it; Forbidden otherwise, the same for one that does not exist or is in another Workspace. */
async function seenMetric(actor: Actor, metricId: unknown): Promise<Metric> {
  if (typeof metricId !== "number" || !Number.isInteger(metricId)) throw new Refused("Choose a Metric.");
  const metrics = await getMetrics(actor.workspaceId);
  const metric = metrics.find((m) => m.id === metricId);
  if (!metric) throw new Forbidden();
  const seen = await visibleMetricIds(actor.workspaceId, actor.personId, metrics);
  if (!seen.has(metric.id)) throw new Forbidden();
  return metric;
}

/** The Owner's own list in this Workspace; Forbidden for anyone else's, so another Owner's list looks like none. */
async function ownList(actor: Actor, listId: unknown): Promise<{ id: string; name: string; created_at: string }> {
  if (typeof listId !== "string" || !/^[0-9a-f-]{36}$/.test(listId)) throw new Forbidden();
  const { data, error } = await db().from("release_lists").select("id, name, created_at").eq("workspace_id", actor.workspaceId).eq("owner_id", actor.personId).eq("id", listId).maybeSingle();
  if (error) throw new Error("The list could not be read.");
  if (!data) throw new Forbidden();
  return data as { id: string; name: string; created_at: string };
}

/** The people a list tells who have not lost access: pending invitations and active Recipients. */
async function tolds(actor: Actor, listId: string): Promise<string[]> {
  const { data, error } = await db().from("release_list_recipients").select("email").eq("workspace_id", actor.workspaceId).eq("list_id", listId).in("status", ["pending", "active"]).order("email");
  if (error) throw new Error("The Recipients could not be read.");
  return (data ?? []).map((r) => r.email as string);
}

const UNIQUE_VIOLATION = "23505";

/** Puts a Metric last in a list. A second Owner's tab racing for the same place gets another place. */
async function insertItem(actor: Actor, listId: string, metricId: number): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const last = await db().from("release_list_items").select("position").eq("list_id", listId).order("position", { ascending: false }).limit(1);
    if (last.error) throw new Error("The list could not be read.");
    const position = ((last.data?.[0]?.position as number | undefined) ?? 0) + 1;
    const { error } = await db().from("release_list_items").insert({ workspace_id: actor.workspaceId, list_id: listId, metric_id: metricId, position, added_by: actor.personId });
    if (!error) return;
    if (error.code !== UNIQUE_VIOLATION) throw new Error("The Metric could not be added.");
    const there = await db().from("release_list_items").select("id").eq("list_id", listId).eq("metric_id", metricId).maybeSingle();
    if (there.data) throw new Refused("This Metric is already in the list.");
  }
  throw new Refused("The list changed while you added to it. Try again.");
}

/** Makes a Release List, empty or with one Metric in it. Owner only; needs the Release Lists feature. */
export async function createReleaseList(actor: Actor, input: { name: string; metricId?: number }): Promise<{ id: string }> {
  assertOwner(actor);
  await assertFeature(actor, "release_lists");
  const name = plain(input.name, "A list's name", NAME_MAX);
  if (input.metricId !== undefined) await seenMetric(actor, input.metricId);
  const { data, error } = await db().from("release_lists").insert({ workspace_id: actor.workspaceId, owner_id: actor.personId, name }).select("id").single();
  if (error || !data) throw new Error("The list could not be made.");
  const id = data.id as string;
  if (input.metricId !== undefined) {
    try {
      await insertItem(actor, id, input.metricId);
    } catch (e) {
      // A list made "from a Metric" is never left empty by a failure.
      await db().from("release_lists").delete().eq("id", id);
      throw e;
    }
  }
  return { id };
}

/** What adding a Metric would do, for the confirmation: who would gain access. Owner only; reading, so no feature needed. */
export async function previewAddMetricToReleaseList(actor: Actor, listId: string, metricId: number): Promise<AddMetricPreview> {
  assertOwner(actor);
  const list = await ownList(actor, listId);
  await seenMetric(actor, metricId);
  const there = await db().from("release_list_items").select("id").eq("list_id", list.id).eq("metric_id", metricId).maybeSingle();
  if (there.error) throw new Error("The list could not be read.");
  return { alreadyInList: !!there.data, recipients: there.data ? [] : await tolds(actor, list.id) };
}

/** Adds a Metric to the end of an existing list. When the list has Recipients, `confirmed` must be true or it throws
 * ConfirmationNeeded naming them. Owner only; needs the Release Lists feature. */
export async function addMetricToReleaseList(actor: Actor, listId: string, metricId: number, confirmed = false): Promise<void> {
  assertOwner(actor);
  await assertFeature(actor, "release_lists");
  const list = await ownList(actor, listId);
  await seenMetric(actor, metricId);
  const there = await db().from("release_list_items").select("id").eq("list_id", list.id).eq("metric_id", metricId).maybeSingle();
  if (there.error) throw new Error("The list could not be read.");
  if (there.data) throw new Refused("This Metric is already in the list.");
  const gaining = await tolds(actor, list.id);
  if (gaining.length > 0 && confirmed !== true) throw new ConfirmationNeeded(gaining);
  await insertItem(actor, list.id, metricId);
}

/** Publishes a Release: copies the Metric's latest value as it is now, with the reason. Owner only; needs the Release Lists
 * feature. The Metric must be in the list and the Owner must still see it. */
export async function publishRelease(actor: Actor, listId: string, metricId: number, reason: string): Promise<{ id: string; version: number }> {
  assertOwner(actor);
  await assertFeature(actor, "release_lists");
  const why = plain(reason, "A reason", REASON_MAX);
  const list = await ownList(actor, listId);
  const metric = await seenMetric(actor, metricId);
  if (metric.archived_at) throw new Refused("An archived Metric cannot be released.");
  const there = await db().from("release_list_items").select("id").eq("list_id", list.id).eq("metric_id", metricId).maybeSingle();
  if (there.error) throw new Error("The list could not be read.");
  if (!there.data) throw new Refused("This Metric is not in the list.");
  const latest = (await getLatestObservations(actor.workspaceId, { metricIds: [metricId] })).reduce<{ period_start: string; value: number } | null>((best, o) => (!best || o.period_start > best.period_start ? o : best), null);
  if (!latest) throw new Refused("This Metric has no value to release yet.");
  const last = await db().from("releases").select("version").eq("list_id", list.id).eq("metric_id", metricId).order("version", { ascending: false }).limit(1);
  if (last.error) throw new Error("The Releases could not be read.");
  const version = ((last.data?.[0]?.version as number | undefined) ?? 0) + 1;
  const { data, error } = await db().from("releases").insert({
    workspace_id: actor.workspaceId, list_id: list.id, metric_id: metricId, version, metric_name: metric.name, unit: metric.unit ?? "", format: metric.format,
    decimals: metric.decimals ?? 0, period_start: latest.period_start, value: latest.value, reason: why, published_by: actor.personId,
  }).select("id").single();
  if (error?.code === UNIQUE_VIOLATION) throw new Refused("Another Release was published at the same time. Try again.");
  if (error || !data) throw new Error("The Release could not be published.");
  return { id: data.id as string, version };
}

/** Withdraws a Release: it stays in the record, marked withdrawn with the reason. Owner only. Never needs the feature, so an
 * Owner whose access has lapsed can still take a wrong number back. */
export async function withdrawRelease(actor: Actor, releaseId: string, reason: string): Promise<void> {
  assertOwner(actor);
  const why = plain(reason, "A reason", REASON_MAX);
  if (typeof releaseId !== "string" || !/^[0-9a-f-]{36}$/.test(releaseId)) throw new Forbidden();
  const found = await db().from("releases").select("id, list_id, withdrawn_at").eq("workspace_id", actor.workspaceId).eq("id", releaseId).maybeSingle();
  if (found.error) throw new Error("The Release could not be read.");
  if (!found.data) throw new Forbidden();
  await ownList(actor, found.data.list_id as string);
  if (found.data.withdrawn_at) throw new Refused("This Release is already withdrawn.");
  const { data, error } = await db().from("releases").update({ withdrawn_at: new Date().toISOString(), withdrawn_by: actor.personId, withdrawn_reason: why }).eq("id", releaseId).is("withdrawn_at", null).select("id");
  if (error) throw new Error("The Release could not be withdrawn.");
  if (!data?.length) throw new Refused("This Release is already withdrawn.");
}

/** The Owner's own lists, newest first. Owner only; reading never needs the feature. */
export async function listReleaseLists(actor: Actor): Promise<ReleaseListSummary[]> {
  assertOwner(actor);
  const { data, error } = await db().from("release_lists").select("id, name, created_at").eq("workspace_id", actor.workspaceId).eq("owner_id", actor.personId).order("created_at", { ascending: false }).order("id");
  if (error) throw new Error("The lists could not be read.");
  const ids = (data ?? []).map((l) => l.id as string);
  if (ids.length === 0) return [];
  const [items, recipients] = await Promise.all([
    db().from("release_list_items").select("list_id").in("list_id", ids),
    db().from("release_list_recipients").select("list_id").in("list_id", ids).in("status", ["pending", "active"]),
  ]);
  if (items.error || recipients.error) throw new Error("The lists could not be read.");
  const count = (rows: { list_id: unknown }[] | null, id: string) => (rows ?? []).filter((r) => r.list_id === id).length;
  return (data ?? []).map((l) => ({ id: l.id as string, name: l.name as string, createdAt: l.created_at as string, metrics: count(items.data, l.id as string), recipients: count(recipients.data, l.id as string) }));
}

const toRelease = (r: Record<string, unknown>): ReleaseView => ({
  id: r.id as string, metricId: (r.metric_id as number | null) ?? null, version: r.version as number, metricName: r.metric_name as string, unit: r.unit as string, format: r.format as string,
  decimals: r.decimals as number, periodStart: r.period_start as string, value: Number(r.value), reason: r.reason as string, publishedAt: r.published_at as string,
  withdrawn: r.withdrawn_at ? { at: r.withdrawn_at as string, reason: r.withdrawn_reason as string } : null,
});

/** One of the Owner's lists: its Metrics in order (only those the Owner still sees), its Releases newest first, and who it
 * tells. Owner only; reading never needs the feature, so a lapsed Owner can still read and download the record. */
export async function getReleaseList(actor: Actor, listId: string): Promise<ReleaseListDetail> {
  assertOwner(actor);
  const list = await ownList(actor, listId);
  const [items, rows, recipients, metrics] = await Promise.all([
    db().from("release_list_items").select("metric_id, position").eq("list_id", list.id).order("position"),
    allRows<Record<string, unknown>>((from, to) => db().from("releases").select("*").eq("list_id", list.id).order("published_at", { ascending: false }).order("id").range(from, to)),
    tolds(actor, list.id),
    getMetrics(actor.workspaceId),
  ]);
  if (items.error) throw new Error("The list could not be read.");
  const seen = await visibleMetricIds(actor.workspaceId, actor.personId, metrics);
  const releases = rows.map(toRelease);
  const views: ReleaseListItemView[] = [];
  for (const item of items.data ?? []) {
    const metric = metrics.find((m) => m.id === item.metric_id);
    if (!metric || !seen.has(metric.id)) continue;
    const latest = releases.filter((r) => r.metricId === metric.id).sort((a, b) => b.version - a.version)[0] ?? null;
    views.push({ metricId: metric.id, name: metric.name, position: item.position as number, latest: latest && !latest.withdrawn ? latest : null });
  }
  return { id: list.id, name: list.name, createdAt: list.created_at, items: views, recipients, releases };
}
