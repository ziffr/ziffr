// Release Lists and the Owner-only Release (spec 0081, ticket #1709; GLOSSARY: Release List, Release, Recipient, Feature
// Access): an Owner puts Metrics in a list, in a fixed order, and publishes a Release when a number is new or changed, always
// with a reason. A Release is a copy of the Metric's latest value taken when the Owner publishes, so a value that is
// submitted, imported or changed afterwards reaches nobody until the next Release. Only an Owner does any of this: never a
// Member, an Admin, a Guest, an Access Key, a Connector, a Feed or a Stand-in (they cannot be an Owner's Actor), and an Owner
// sees only their own lists. Lapse (spec 0081, decision 7): creating a list, adding a Metric and publishing a Release call
// assertFeature("release_lists") and stop when access is missing; reading and withdrawing never do. Nothing here is sent to
// a Recipient; the Recipient reader and the notices are later tickets.
import { assertMayLeave } from "@ziffr/core/practice";
import { assertNotMadeUp } from "@ziffr/core/made-up-person";
import { randomUUID } from "node:crypto";
import { Forbidden, Refused, type Actor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { assertFeature } from "@ziffr/core/feature-access";
import { visibleMetricIds } from "@ziffr/core/access";
import { openRows, sealRow } from "@ziffr/core/sealed-columns";
import { restsOnTotal } from "@ziffr/core/totals";
import { isFinalState } from "@ziffr/core/value-state";
import { allRows, getLatestObservations, getMetrics } from "@ziffr/core/workspace-data";
import type { Metric } from "@ziffr/core/types";
import { isRemindEvery } from "./release-reminder-rules";

/** Thrown when a Metric would be added to a list that already has Recipients and the Owner has not yet said yes: it names
 * who would gain access, so the screen can ask first (GLOSSARY: Release List). */
export class ConfirmationNeeded extends Refused {
  constructor(public recipients: string[]) {
    super("Adding this Metric lets the people on this list see it. Confirm to add it.");
    this.name = "ConfirmationNeeded";
  }
}

/** A Release List as the Owner sees it in a list of lists. */
export type ReleaseListSummary = { id: string; name: string; createdAt: string; metrics: number; recipients: number; ended: boolean };

/** One published version of a number: what the Owner published, and whether it was withdrawn since. */
export type ReleaseView = {
  id: string; metricId: number | null; version: number; metricName: string; unit: string; format: string; decimals: number;
  periodStart: string; value: number; reason: string; publishedAt: string;
  withdrawn: { at: string; reason: string } | null;
};

/** A Metric in a list: its place, and its latest Release (null before the first, or when that one was withdrawn). */
export type ReleaseListItemView = { metricId: number; name: string; position: number; latest: ReleaseView | null };

/** One Release List with its Metrics in order and every Release, newest first. */
export type ReleaseListDetail = { id: string; name: string; createdAt: string; items: ReleaseListItemView[]; recipients: string[]; releases: ReleaseView[]; ended: boolean; /** How often the Owner is reminded to publish (Release Reminder), or null for off. */ remindEvery: "week" | "month" | "quarter" | "half" | "year" | null; /** Working days after the period ends (0 to 20). */ remindDays: number };

/** What adding a Metric to a list would do: whether it is in already, and who would gain access. */
export type AddMetricPreview = { alreadyInList: boolean; recipients: string[] };

const NAME_MAX = 120;
const REASON_MAX = 500;
const plain = (s: unknown, what: string, max: number): string => {
  if (typeof s !== "string" || s.trim().length < 1 || s.trim().length > max || /[\u0000-\u001f\u007f<>]/.test(s)) throw new Refused(`${what} is plain text of 1 to ${max} characters.`);
  return s.trim();
};

/** Throws unless this is an Owner's own sign-in (exported for the publisher domain). Only an Owner's own sign-in passes: an Access Key (which carries `key`) and every other role are refused. A Stand-in is
 * not an Actor at all: it is a Token on a form link (stand-in-words.ts), so no Actor can be one; any Actor that still says
 * it stands in for somebody, or is a Feed or a Webhook, is refused all the same, so no later change can let one through. */
export function assertOwner(actor: Actor): void {
  const a = actor as unknown as Record<string, unknown>;
  if (a.key || a.standsIn || a.stands_in_for || a.feed || a.webhook || typeof a.personId !== "string" || actor.role !== "owner") throw new Forbidden("Only an Owner can do this.");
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

/** On an ended list the reader is another Owner than the one who published, so a Release is theirs to see or withdraw only for a
 * Metric they see now; one whose Metric was deleted (metric_id empty) is nobody's to read. A live list is its Owner's own: no check. */
export async function assertMaySeeRelease(actor: Actor, list: { ended: boolean }, metricId: unknown): Promise<void> {
  if (!list.ended) return;
  if (metricId === null || metricId === undefined) throw new Forbidden();
  await seenMetric(actor, metricId);
}

/** The Owner's own list in this Workspace, or a list that has ended because its Owner was erased (any Owner of the Workspace
 * may read it and withdraw a Release); Forbidden for anyone else's, so another Owner's list looks like none. An ended list
 * publishes and tells no more: unless `allowEnded`, it is refused. The name is sealed in the table and opened here. */
export async function ownList(actor: Actor, listId: unknown, opts: { allowEnded?: boolean } = {}): Promise<{ id: string; name: string; created_at: string; ended: boolean }> {
  if (typeof listId !== "string" || !/^[0-9a-f-]{36}$/.test(listId)) throw new Forbidden();
  const { data, error } = await db().from("release_lists").select("id, name, created_at, owner_id, ended_at").eq("workspace_id", actor.workspaceId).eq("id", listId).maybeSingle();
  if (error) throw new Error("The list could not be read.");
  // The filter is not built from the person's id: another Owner's live list is told apart here.
  if (!data || (data.owner_id !== null && data.owner_id !== actor.personId)) throw new Forbidden();
  const ended = data.ended_at !== null && data.ended_at !== undefined;
  if (ended && opts.allowEnded !== true) throw new Refused("This list has ended.");
  const [opened] = await openRows("release_lists", actor.workspaceId, [data as Record<string, unknown>]);
  return { id: opened.id as string, name: typeof opened.name === "string" ? opened.name : "", created_at: opened.created_at as string, ended };
}

/** The people a list tells who have not lost access: pending invitations and active Recipients. */
async function tolds(actor: Actor, listId: string): Promise<string[]> {
  const { data, error } = await db().from("release_list_recipients").select("id, email").eq("workspace_id", actor.workspaceId).eq("list_id", listId).in("status", ["pending", "active"]);
  if (error) throw new Error("The Recipients could not be read.");
  // The addresses are sealed, so they are put in order once opened; one that does not open is left out, never shown as ciphertext.
  const rows = await openRows("release_list_recipients", actor.workspaceId, (data ?? []) as Record<string, unknown>[]);
  return rows.map((r) => r.email).filter((e): e is string => typeof e === "string" && e !== "").sort();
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
  await assertNotMadeUp(actor, "do that in a Showcase");
  assertOwner(actor);
  await assertFeature(actor, "release_lists");
  const name = plain(input.name, "A list's name", NAME_MAX);
  if (input.metricId !== undefined) await seenMetric(actor, input.metricId);
  // The row's id is made first so that the name is sealed for it.
  const id = randomUUID();
  const row = await sealRow("release_lists", actor.workspaceId, { id, workspace_id: actor.workspaceId, owner_id: actor.personId, name });
  const { error } = await db().from("release_lists").insert(row);
  if (error) throw new Error("The list could not be made.");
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
  await assertNotMadeUp(actor, "do that in a Showcase");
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
export async function publishRelease(actor: Actor, listId: string, metricId: number, reason: string): Promise<{ id: string; version: number; unchanged?: true }> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  assertOwner(actor);
  await assertFeature(actor, "release_lists");
  await assertMayLeave(actor.workspaceId, "release");
  const why = plain(reason, "A reason", REASON_MAX);
  const list = await ownList(actor, listId);
  const metric = await seenMetric(actor, metricId);
  if (metric.archived_at) throw new Refused("An archived Metric cannot be released.");
  const there = await db().from("release_list_items").select("id").eq("list_id", list.id).eq("metric_id", metricId).maybeSingle();
  if (there.error) throw new Error("The list could not be read.");
  if (!there.data) throw new Refused("This Metric is not in the list.");
  // A Release is a number the Owner stands behind: one that is worked out from others, or a Total, is not released from here.
  if (metric.formula || restsOnTotal(metric)) throw new Refused("A Metric that is worked out from other Metrics, or a Total, cannot be released.");
  const latest = (await getLatestObservations(actor.workspaceId, { metricIds: [metricId], withHeld: true })).reduce<{ period_start: string; value: number } | null>((best, o) => (!best || o.period_start > best.period_start ? o : best), null);
  if (!latest) throw new Refused("This Metric has no value to release yet.");
  // SECURITY (AGENTS.md rule 3): only a final value is published. One that waits for Approval, was sent back, or is a running
  // total ("so far") has not been vouched for and would go to people outside the Workspace as if it had. Same rule as an
  // Alert's (isFinalState; alert-firing.ts).
  const states = await db().from("period_states").select("state, so_far").eq("workspace_id", actor.workspaceId).eq("metric_id", metricId).eq("period_start", latest.period_start);
  if (states.error) throw new Error("The period could not be read.");
  if ((states.data ?? []).some((st) => !isFinalState(st.state as string) || st.so_far === true)) throw new Refused("The latest value is not final yet: it waits for approval, was sent back, or is still a running total. Release it once it is final.");
  const last = await db().from("releases").select("*").eq("list_id", list.id).eq("metric_id", metricId).order("version", { ascending: false }).limit(1);
  if (last.error) throw new Error("The Releases could not be read.");
  // The same number for the same period as the latest Release, which stands: nothing is published twice, and the caller is told so.
  const [prev] = await openRows("releases", actor.workspaceId, (last.data ?? []) as Record<string, unknown>[]);
  if (prev && !prev.withdrawn_at && prev.period_start === latest.period_start && Number(prev.value) === Number(latest.value)) return { id: prev.id as string, version: prev.version as number, unchanged: true };
  const version = ((prev?.version as number | undefined) ?? 0) + 1;
  // The id is made first: the Metric's name, the reason and the value are sealed for this row.
  const id = randomUUID();
  const row = await sealRow("releases", actor.workspaceId, {
    id, workspace_id: actor.workspaceId, list_id: list.id, metric_id: metricId, version, metric_name: metric.name, unit: metric.unit ?? "", format: metric.format,
    decimals: metric.decimals ?? 0, period_start: latest.period_start, value: Number(latest.value), reason: why, published_by: actor.personId,
  });
  const { error } = await db().from("releases").insert(row);
  if (error?.code === UNIQUE_VIOLATION) throw new Refused("Another Release was published at the same time. Try again.");
  if (error) throw new Error("The Release could not be published.");
  return { id, version };
}

/** Withdraws a Release: it stays in the record, marked withdrawn with the reason. Owner only. Never needs the feature, so an
 * Owner whose access has lapsed can still take a wrong number back. */
export async function withdrawRelease(actor: Actor, releaseId: string, reason: string): Promise<void> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  assertOwner(actor);
  const why = plain(reason, "A reason", REASON_MAX);
  if (typeof releaseId !== "string" || !/^[0-9a-f-]{36}$/.test(releaseId)) throw new Forbidden();
  const found = await db().from("releases").select("id, list_id, metric_id, withdrawn_at").eq("workspace_id", actor.workspaceId).eq("id", releaseId).maybeSingle();
  if (found.error) throw new Error("The Release could not be read.");
  if (!found.data) throw new Forbidden();
  const list = await ownList(actor, found.data.list_id as string, { allowEnded: true });
  await assertMaySeeRelease(actor, list, found.data.metric_id);
  if (found.data.withdrawn_at) throw new Refused("This Release is already withdrawn.");
  const sealed = await sealRow("releases", actor.workspaceId, { id: releaseId, withdrawn_reason: why });
  const { data, error } = await db().from("releases").update({ withdrawn_at: new Date().toISOString(), withdrawn_by: actor.personId, withdrawn_reason: sealed.withdrawn_reason }).eq("id", releaseId).is("withdrawn_at", null).select("id");
  if (error) throw new Error("The Release could not be withdrawn.");
  if (!data?.length) throw new Refused("This Release is already withdrawn.");
}

/** The Owner's own lists and the ended ones of the Workspace, newest first. Owner only; reading never needs the feature. */
export async function listReleaseLists(actor: Actor): Promise<ReleaseListSummary[]> {
  assertOwner(actor);
  const { data, error } = await db().from("release_lists").select("id, name, created_at, owner_id, ended_at").eq("workspace_id", actor.workspaceId).order("created_at", { ascending: false }).order("id");
  if (error) throw new Error("The lists could not be read.");
  // The Owner's own lists, and the lists of this Workspace that ended when their Owner was erased; never another Owner's live list.
  const mine = (data ?? []).filter((l) => l.owner_id === null || l.owner_id === actor.personId);
  const lists = await openRows("release_lists", actor.workspaceId, mine as Record<string, unknown>[]);
  const ids = lists.map((l) => l.id as string);
  if (ids.length === 0) return [];
  const [items, recipients] = await Promise.all([
    db().from("release_list_items").select("list_id").in("list_id", ids),
    db().from("release_list_recipients").select("list_id").in("list_id", ids).in("status", ["pending", "active"]),
  ]);
  if (items.error || recipients.error) throw new Error("The lists could not be read.");
  const count = (rows: { list_id: unknown }[] | null, id: string) => (rows ?? []).filter((r) => r.list_id === id).length;
  return lists.map((l) => ({ id: l.id as string, name: typeof l.name === "string" ? l.name : "", createdAt: l.created_at as string, metrics: count(items.data, l.id as string), recipients: count(recipients.data, l.id as string), ended: mine.find((m) => m.id === l.id)?.ended_at != null }));
}

const toRelease = (r: Record<string, unknown>): ReleaseView => ({
  id: r.id as string, metricId: (r.metric_id as number | null) ?? null, version: r.version as number, metricName: typeof r.metric_name === "string" ? r.metric_name : "", unit: r.unit as string, format: r.format as string,
  decimals: r.decimals as number, periodStart: r.period_start as string, value: Number(r.value), reason: typeof r.reason === "string" ? r.reason : "", publishedAt: r.published_at as string,
  withdrawn: r.withdrawn_at ? { at: r.withdrawn_at as string, reason: typeof r.withdrawn_reason === "string" ? r.withdrawn_reason : "" } : null,
});

/** One of the Owner's lists: its Metrics in order (only those the Owner still sees), its Releases newest first, and who it
 * tells. Owner only; reading never needs the feature, so a lapsed Owner can still read and download the record. */
export async function getReleaseList(actor: Actor, listId: string): Promise<ReleaseListDetail> {
  assertOwner(actor);
  const list = await ownList(actor, listId, { allowEnded: true });
  const [items, rows, recipients, metrics, remind] = await Promise.all([
    db().from("release_list_items").select("metric_id, position").eq("list_id", list.id).order("position"),
    allRows<Record<string, unknown>>((from, to) => db().from("releases").select("*").eq("list_id", list.id).order("published_at", { ascending: false }).order("id").range(from, to)),
    tolds(actor, list.id),
    getMetrics(actor.workspaceId),
    db().from("release_lists").select("remind_every, remind_after_days").eq("id", list.id).maybeSingle(),
  ]);
  if (items.error || remind.error) throw new Error("The list could not be read.");
  const seen = await visibleMetricIds(actor.workspaceId, actor.personId, metrics);
  // SECURITY (AGENTS.md rule 3): a Release is shown only for a Metric the Owner still sees, as the list's Metrics are. On the
  // Owner's own live list one whose Metric was deleted (metric_id empty) stays: the Release names the Metric as it was, which
  // they published themselves. On an ended list the reader is another Owner, who may never have seen that Metric: it is dropped.
  const opened = await openRows("releases", actor.workspaceId, rows);
  const releases = opened.filter((r) => (r.metric_id === null || r.metric_id === undefined ? !list.ended : seen.has(r.metric_id as number))).map(toRelease);
  const views: ReleaseListItemView[] = [];
  for (const item of items.data ?? []) {
    const metric = metrics.find((m) => m.id === item.metric_id);
    if (!metric || !seen.has(metric.id)) continue;
    const latest = releases.filter((r) => r.metricId === metric.id).sort((a, b) => b.version - a.version)[0] ?? null;
    views.push({ metricId: metric.id, name: metric.name, position: item.position as number, latest: latest && !latest.withdrawn ? latest : null });
  }
  return { id: list.id, name: list.name, createdAt: list.created_at, ended: list.ended, items: views, recipients, releases, remindEvery: isRemindEvery(remind.data?.remind_every) ? remind.data.remind_every : null, remindDays: Number(remind.data?.remind_after_days ?? 3) };
}
