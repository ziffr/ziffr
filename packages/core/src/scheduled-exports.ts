// Scheduled Exports (GLOSSARY: Scheduled Export; spec 0132, ticket #3515): the definition only. Every function takes the Actor
// first. Only Owners and Admins, never an Access Key (spec: "never through an Access Key") and never the demo; not made or
// changed in a Practice Workspace, whose data goes nowhere. Every id from input is looked up only inside the actor's Workspace,
// so another Workspace's answers like a missing one. A Scheduled Export holds only what every Member sees: a Metric shared with
// the Everyone Group, or an Offered Metric whose Offer allows Beyond members. That is judged here when one is chosen, and again
// by every Export Run (ticket #3516), because sharing changes. What is returned carries ids only, never a Metric's name or value.
import { randomUUID } from "node:crypto";
import { offersAreOn } from "./accepts-offers";
import { Forbidden, type Actor } from "./actor";
import { audit } from "./audit-log";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { hiddenFromOutsiders } from "./derived-offered";
import { cleanFeedSchedule, knownTimeZone, scheduleSentence, type FeedSchedule } from "./feed-schedule-rules";
import { readOfferedMetrics } from "./offered-metrics";
import { assertMayLeave } from "./practice";
import type { Metric } from "./types";
import { metricSeenByEveryone } from "./visibility";

/** The most Scheduled Exports one Workspace holds. */
export const SCHEDULED_EXPORTS_PER_WORKSPACE = 10;
/** The most Metrics chosen one by one; more are chosen by Tag. */
export const METRICS_PER_EXPORT = 500;
/** The most Tags one Scheduled Export chooses. */
export const TAGS_PER_EXPORT = 200;
const NAME_MAX = 80;
/** The most ids one read of Offered Metrics takes. */
const OFFERED_AT_ONCE = 200;

/** The file formats. */
export type ExportFormat = "csv" | "json";
/** One Scheduled Export as an Owner or Admin reads it. */
export type ScheduledExport = {
  id: string; name: string; metricIds: number[]; tagIds: string[]; schedule: FeedSchedule; timeZone: string; format: ExportFormat;
  webhookId: string | null; createdBy: string | null; createdAt: string; updatedAt: string;
};
/** What a person chooses; every field is checked here, whatever the type says. */
export type ScheduledExportInput = {
  name: string; metricIds?: number[]; tagIds?: string[]; schedule: FeedSchedule; timeZone: string; format: ExportFormat; webhookId?: string | null;
};

const NOT_FOUND = "That Scheduled Export was not found.";
const NO_METRIC = "A Metric was not found, or not every Member sees it.";
const NO_TAG = "That Tag was not found.";
const NO_WEBHOOK = "That Webhook was not found.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const READ_FAILED = "Scheduled Exports could not be read. Try again in a moment.";
const SAVE_FAILED = "The Scheduled Export could not be saved. Try again in a moment.";

/** Only a person who is an Owner or Admin, never an Access Key, never in the demo. */
export function assertManagesExports(actor: Actor): void {
  if ((actor as { key?: unknown }).key) throw new Forbidden("Scheduled Exports are set up by a person in Ziffr, not with an Access Key.");
  if (actor.role !== "owner" && actor.role !== "admin") throw new Forbidden("Only Owners and Admins set up Scheduled Exports.");
  refuseInDemo(actor);
}

function cleanName(input: unknown): string {
  const name = typeof input === "string" ? input.replace(/\s+/g, " ").trim() : "";
  if (!name) throw new Forbidden("Give the Scheduled Export a name.");
  if (name.length > NAME_MAX) throw new Forbidden(`A name has at most ${NAME_MAX} characters.`);
  return name;
}

/** The ids of a list from outside, each once; anything else is refused with the same words as a missing one. */
function idList<T>(input: unknown, max: number, is: (v: unknown) => boolean, refusal: string, tooMany: string): T[] {
  if (input === undefined || input === null) return [];
  if (!Array.isArray(input)) throw new Forbidden(refusal);
  if (input.length > max) throw new Forbidden(tooMany);
  if (!input.every(is)) throw new Forbidden(refusal);
  return [...new Set(input as T[])];
}

const isMetricId = (v: unknown) => typeof v === "number" && Number.isSafeInteger(v) && v > 0 && v <= 2147483647;
const isUuid = (v: unknown) => typeof v === "string" && UUID.test(v);

type Clean = { name: string; metricIds: number[]; tagIds: string[]; schedule: FeedSchedule; timeZone: string; format: ExportFormat; webhookId: string | null };

function clean(input: unknown): Clean {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Forbidden("Say what the Scheduled Export writes.");
  const i = input as Record<string, unknown>;
  const name = cleanName(i.name);
  const metricIds = idList<number>(i.metricIds, METRICS_PER_EXPORT, isMetricId, NO_METRIC, `Choose at most ${METRICS_PER_EXPORT} Metrics one by one; use a Tag for more.`);
  const tagIds = idList<string>(i.tagIds, TAGS_PER_EXPORT, isUuid, NO_TAG, `Choose at most ${TAGS_PER_EXPORT} Tags.`).map((t) => t.toLowerCase());
  if (!metricIds.length && !tagIds.length) throw new Forbidden("Choose at least one Metric or Tag.");
  let schedule: FeedSchedule;
  try { schedule = cleanFeedSchedule(i.schedule); } catch (e) { throw new Forbidden((e as Error).message); }
  if (typeof i.timeZone !== "string" || i.timeZone.length > 100 || !knownTimeZone(i.timeZone)) throw new Forbidden("Choose a time zone.");
  if (i.format !== "csv" && i.format !== "json") throw new Forbidden("Choose CSV or JSON.");
  const webhookId = i.webhookId === undefined || i.webhookId === null || i.webhookId === "" ? null : i.webhookId;
  if (webhookId !== null && !isUuid(webhookId)) throw new Forbidden(NO_WEBHOOK);
  return { name, metricIds, tagIds, schedule, timeZone: i.timeZone, format: i.format, webhookId: webhookId as string | null };
}

/** Which of these Metrics of a Workspace every Member sees: shared with the Everyone Group, not Archived and not calculated over
 * offered numbers that may not go beyond members. One rule for choosing a Metric and for every Export Run. Fails closed. */
export async function seenByEveryMember(ws: string, metrics: readonly Metric[]): Promise<Set<number>> {
  if (!metrics.length) return new Set();
  const groups = await db().from("groups").select("id, everyone, workspace_id").eq("workspace_id", ws).eq("everyone", true);
  if (groups.error) throw new Error(READ_FAILED);
  const everyone = (groups.data ?? []).map((g) => g.id as number);
  if (!everyone.length) return new Set();
  const asGroups = (groups.data ?? []).map((g) => ({ ...g, members: [] })) as never;
  const shares: Record<string, unknown>[] = [];
  for (let at = 0; at < metrics.length; at += OFFERED_AT_ONCE) {
    const read = await db().from("shares").select("object_type, object_id, group_id, workspace_id").eq("workspace_id", ws).eq("object_type", "metric").in("group_id", everyone).in("object_id", metrics.slice(at, at + OFFERED_AT_ONCE).map((m) => m.id));
    if (read.error) throw new Error(READ_FAILED);
    shares.push(...((read.data ?? []) as Record<string, unknown>[]));
  }
  const hidden = await hiddenFromOutsiders(ws, metrics);
  return new Set(metrics.filter((m) => !m.archived_at && !hidden.has(m.id) && metricSeenByEveryone(ws, m.id, asGroups, shares as never)).map((m) => m.id));
}

/** Refuses Metrics that not every Member sees: the Workspace's own must be shared with the Everyone Group, not Archived and not
 * calculated over offered numbers that may not go beyond members; any other id must be an Offered Metric with Beyond members on. */
async function assertExportableMetrics(actor: Actor, ids: number[]): Promise<void> {
  if (!ids.length) return;
  const ws = actor.workspaceId;
  const own = await db().from("metrics").select("*").eq("workspace_id", ws).in("id", ids);
  if (own.error) throw new Error(READ_FAILED);
  const metrics = (own.data ?? []) as Metric[];
  const seen = await seenByEveryMember(ws, metrics);
  if (metrics.some((m) => !seen.has(m.id))) throw new Forbidden(NO_METRIC);
  const rest = ids.filter((id) => !metrics.some((m) => m.id === id));
  if (!rest.length) return;
  if (!(await offersAreOn())) throw new Forbidden(NO_METRIC);
  for (let at = 0; at < rest.length; at += OFFERED_AT_ONCE) {
    const some = rest.slice(at, at + OFFERED_AT_ONCE);
    // Audience `beyond`: the files leave the Workspace, so the Offer's Beyond members switch must be on.
    const read = await readOfferedMetrics(actor, some, "beyond");
    if (some.some((id) => !read[id])) throw new Forbidden(NO_METRIC);
  }
}

async function assertTags(ws: string, ids: string[]): Promise<void> {
  if (!ids.length) return;
  const { data, error } = await db().from("tags").select("id").eq("workspace_id", ws).in("id", ids);
  if (error) throw new Error(READ_FAILED);
  if ((data ?? []).length !== ids.length) throw new Forbidden(NO_TAG);
}

async function assertWebhook(ws: string, id: string | null): Promise<void> {
  if (!id) return;
  const { data, error } = await db().from("webhooks").select("id").eq("id", id).eq("workspace_id", ws).is("owner_id", null).maybeSingle();
  if (error) throw new Error(READ_FAILED);
  if (!data) throw new Forbidden(NO_WEBHOOK);
}

type Row = Record<string, unknown>;

/** The chosen ids of these exports, page by page so the row limit drops none. */
async function chosen(ws: string, table: "scheduled_export_metrics" | "scheduled_export_tags", column: "metric_id" | "tag_id", ids: string[]): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db().from(table).select(`export_id, ${column}`).eq("workspace_id", ws).in("export_id", ids).order("export_id").order(column).range(from, from + 999);
    if (error) throw new Error(READ_FAILED);
    out.push(...((data ?? []) as unknown as Row[]));
    if ((data ?? []).length < 1000) return out;
  }
}

/** The Scheduled Exports of one Workspace (all, or the one with this id), oldest first. Asks nobody: for the functions here and
 * for the Export Run, which is nobody's (spec 0132). Never hand its answer to a person without `assertManagesExports`. */
export async function storedScheduledExports(ws: string, id?: string): Promise<ScheduledExport[]> {
  let query = db().from("scheduled_exports").select("*").eq("workspace_id", ws);
  if (id) query = query.eq("id", id);
  const rows = await query.order("created_at").order("id");
  if (rows.error) throw new Error(READ_FAILED);
  const ids = (rows.data ?? []).map((r) => r.id as string);
  if (!ids.length) return [];
  const [metrics, tags] = await Promise.all([chosen(ws, "scheduled_export_metrics", "metric_id", ids), chosen(ws, "scheduled_export_tags", "tag_id", ids)]);
  return (rows.data ?? []).map((r: Row) => ({
    id: r.id as string, name: r.name as string,
    metricIds: metrics.filter((m) => m.export_id === r.id).map((m) => m.metric_id as number),
    tagIds: tags.filter((t) => t.export_id === r.id).map((t) => t.tag_id as string),
    schedule: cleanFeedSchedule(r.schedule), timeZone: r.schedule_time_zone as string, format: r.format as ExportFormat,
    webhookId: (r.webhook_id as string | null) ?? null, createdBy: (r.created_by as string | null) ?? null,
    createdAt: r.created_at as string, updatedAt: r.updated_at as string,
  }));
}

async function find(actor: Actor, id: unknown): Promise<ScheduledExport> {
  if (!isUuid(id)) throw new Forbidden(NOT_FOUND);
  const [found] = await storedScheduledExports(actor.workspaceId, id as string);
  if (!found) throw new Forbidden(NOT_FOUND);
  return found;
}

/** The Workspace's Scheduled Exports, for its Owners and Admins. */
export async function listScheduledExports(actor: Actor): Promise<ScheduledExport[]> {
  assertManagesExports(actor);
  return storedScheduledExports(actor.workspaceId);
}

/** One Scheduled Export of the Workspace, for its Owners and Admins. */
export async function getScheduledExport(actor: Actor, id: string): Promise<ScheduledExport> {
  assertManagesExports(actor);
  return find(actor, id);
}

const facts = (c: Clean) => ({ format: c.format, metrics: c.metricIds.length, tags: c.tagIds.length, schedule: scheduleSentence(c.schedule), time_zone: c.timeZone, webhook: c.webhookId !== null });

/** Makes a Scheduled Export (at most 10 per Workspace) and answers its id. */
export async function createScheduledExport(actor: Actor, input: ScheduledExportInput): Promise<{ id: string }> {
  assertManagesExports(actor);
  await assertMayLeave(actor.workspaceId, "webhook");
  const c = clean(input);
  await assertExportableMetrics(actor, c.metricIds);
  await assertTags(actor.workspaceId, c.tagIds);
  await assertWebhook(actor.workspaceId, c.webhookId);
  const id = randomUUID();
  const { data, error } = await db().rpc("create_scheduled_export", {
    p_workspace: actor.workspaceId, p_id: id, p_name: c.name, p_created_by: actor.personId, p_schedule: c.schedule, p_zone: c.timeZone,
    p_format: c.format, p_webhook: c.webhookId, p_metrics: c.metricIds, p_tags: c.tagIds, p_max: SCHEDULED_EXPORTS_PER_WORKSPACE,
  });
  if (error) throw new Error(SAVE_FAILED);
  if (data === "limit") throw new Forbidden(`A Workspace holds at most ${SCHEDULED_EXPORTS_PER_WORKSPACE} Scheduled Exports. Delete one first.`);
  if (data !== "ok") throw new Forbidden(NO_WEBHOOK);
  await audit(actor, { kind: "scheduled_export.created", object: { type: "scheduled_export", id, name: c.name }, details: facts(c) });
  return { id };
}

/** Changes the fields given; the others stay. A Metric already chosen may stay though not every Member sees it any more (every
 * run leaves it out); a newly chosen one must pass as on creation. */
export async function updateScheduledExport(actor: Actor, id: string, patch: Partial<ScheduledExportInput>): Promise<void> {
  assertManagesExports(actor);
  await assertMayLeave(actor.workspaceId, "webhook");
  const before = await find(actor, id);
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) throw new Forbidden("Say what changes.");
  const given = patch as Record<string, unknown>;
  const pick = (key: keyof ScheduledExportInput) => (given[key] === undefined ? before[key] : given[key]);
  const c = clean({
    name: pick("name"), metricIds: pick("metricIds"), tagIds: pick("tagIds"), schedule: pick("schedule"),
    timeZone: pick("timeZone"), format: pick("format"), webhookId: pick("webhookId"),
  });
  await assertExportableMetrics(actor, c.metricIds.filter((m) => !before.metricIds.includes(m)));
  await assertTags(actor.workspaceId, c.tagIds);
  await assertWebhook(actor.workspaceId, c.webhookId);
  const { data, error } = await db().rpc("update_scheduled_export", {
    p_workspace: actor.workspaceId, p_id: before.id, p_name: c.name, p_schedule: c.schedule, p_zone: c.timeZone, p_format: c.format,
    p_webhook: c.webhookId, p_metrics: c.metricIds, p_tags: c.tagIds,
  });
  if (error) throw new Error(SAVE_FAILED);
  if (data === "gone") throw new Forbidden(NOT_FOUND);
  if (data !== "ok") throw new Forbidden(NO_WEBHOOK);
  await audit(actor, { kind: "scheduled_export.changed", object: { type: "scheduled_export", id: before.id, name: c.name }, details: facts(c) });
}

/** Deletes a Scheduled Export of the Workspace. */
export async function deleteScheduledExport(actor: Actor, id: string): Promise<void> {
  assertManagesExports(actor);
  const before = await find(actor, id);
  const { data, error } = await db().from("scheduled_exports").delete().eq("id", before.id).eq("workspace_id", actor.workspaceId).select("id");
  if (error) throw new Error("The Scheduled Export could not be deleted. Try again in a moment.");
  if (!data?.length) throw new Forbidden(NOT_FOUND);
  await audit(actor, { kind: "scheduled_export.deleted", object: { type: "scheduled_export", id: before.id, name: before.name }, details: { format: before.format } });
}
