// Archived Metrics (GLOSSARY: Archived Metric; spec 0029, ticket #264). Archiving puts a Metric aside without
// deleting its history: it keeps its description, values, Versions and Shares, asks for nothing (no Prompt, reminder
// or Escalation) and takes no values. It shows only under the Archived filter of the Metrics page, never in the Pool
// or a picker; a widget that shows it keeps drawing its history. Bringing it back makes it an ordinary Metric again.
import { metricRow } from "./workspace-data";
import { db } from "./db";
import { holdCombined } from "./internal/combined-delivery";
import { openOne } from "./sealed-columns";
import { Forbidden, type Actor } from "./actor";
import { audit } from "./audit-log";
import { closeActions } from "./action-state";
import { stopWaiting } from "./lock-wait";
import { recordVersion } from "./versions";
import { visibleMetricIds } from "./access";
import { allRows, getMetrics } from "./workspace-data";
import { limitReachedFrom, syncDefaultLimit } from "./workspace-limits";
import { refreshMetricLimitsOfWorkspace } from "./metric-limit-grants";
import { refuseSeededOne } from "./demo-visitor-metrics";

/** What a Source answers for a value sent to an Archived Metric, in the same words everywhere. */
export const ARCHIVED_REFUSAL = "This Metric is archived.";

/** The database's code for a value refused because its Metric is archived (trigger observations_not_archived). */
export const ARCHIVED_CODE = "ZF440";

// Whether a Metric is archived, and the Metrics in use, are pure and live in metric-row, so browser code uses them too.

/** Why a Metric the actor sees is not theirs to archive or bring back. */
export const NOT_TO_ARCHIVE = "Only Owners, Admins and the Metric's owner archive it or bring it back.";

/** The role and owner half of the right to archive or restore, for a Metric the actor is already known to see and an
 * actor that is no key. It reads nothing, so a preview can ask it of many Metrics. */
export const mayArchiveSeen = (actor: Actor, m: { owner_id: string }): boolean =>
  actor.role === "owner" || actor.role === "admin" || (actor.role !== "guest" && m.owner_id === actor.personId);

/** (Exported for the bulk archive of the Usage page.) The Metric, when the actor sees it and may archive it or bring it back: Owners and Admins of the workspace, and
 * the Metric's own Metric Owner. Never a Guest or a key (the API passes the key's creator), in the demo only for a Metric a visitor made (see archiveMetric). A Metric of another workspace and a missing one are refused alike. */
export async function archivableMetric(actor: Actor, metricId: number) {
  if (actor.key || !Number.isInteger(metricId)) throw new Forbidden();
  const m = await openOne("metrics", actor.workspaceId, (await metricRow(actor.workspaceId, metricId)).data);
  // Only a Metric the actor sees: an Owner or Admin does not see every Metric, and a hidden one is refused like a
  // missing one, so nobody learns which ids exist.
  if (!m || !(await visibleMetricIds(actor.workspaceId, actor.personId, await getMetrics(actor.workspaceId))).has(m.id)) throw new Forbidden();
  if (!mayArchiveSeen(actor, m as { owner_id: string })) throw new Forbidden(NOT_TO_ARCHIVE);
  return m as { id: number; name: string; owner_id: string; archived_at: string | null };
}

/** Archives a Metric: its values and history stay, it asks for nothing and takes no values from then on. Archiving
 * one that is archived already changes nothing. `origin.accessKeyId` names the key a program did it with. */
export async function archiveMetric(actor: Actor, metricId: number, origin: { accessKeyId?: number } = {}): Promise<{ archived: boolean; at?: string }> {
  const m = await archivableMetric(actor, metricId);
  // In the demo a visitor archives only a Metric of their own: what the seed made is everyone's (spec 0051, ticket 11).
  await refuseSeededOne(actor, "metrics", m.id);
  if (m.archived_at) return { archived: false };
  // Bringing it back later locks nothing that waited. Before the write, so a failure archives nothing.
  await stopWaiting([m.id]);
  // Only a Metric that is not archived yet, so two presses at once archive (and record) it once.
  const { data, error } = await db().from("metrics").update({ archived_at: new Date().toISOString(), archived_by: actor.personId })
    .eq("id", m.id).eq("workspace_id", actor.workspaceId).is("archived_at", null).select("id, archived_at");
  if (error) throw new Error("The Metric could not be archived.");
  if (!data?.length) return { archived: false };
  await afterArchived(actor, m, origin);
  return { archived: true, at: String(data[0].archived_at) };
}

/** What follows once a Metric is archived, for whoever wrote it. The caller checked the right to archive it and called
 * `stopWaiting` before the write. */
export async function afterArchived(actor: Actor, m: { id: number; name: string }, origin: { accessKeyId?: number } = {}): Promise<void> {
  await holdQueuedPrompts(actor.workspaceId, m.id);
  // What was asked about it is closed too, so no task lingers in another system (spec 0034): each tells the Webhooks once.
  await closeActions(actor.workspaceId, { metricId: m.id, statuses: ["open", "answered"] }, { type: "system" }, "metric_archived");
  await recordVersion("metric", m.id, actor.personId, { message: "Archived", always: true });
  await audit(actor, { kind: "metric.archived", object: { type: "metric", id: m.id, name: m.name }, accessKeyId: Number.isInteger(origin.accessKeyId) ? origin.accessKeyId : null });
}

/** Archives several Metrics, each as `archiveMetric` does. One refused (gone, hidden, not the actor's to archive)
 * refuses all, before anything changes; if one fails midway, those already archived are brought back. Returns how many
 * were archived. */
export async function archiveEach(actor: Actor, ids: readonly number[]): Promise<number> {
  for (const id of ids) await archivableMetric(actor, id);
  const done: number[] = [];
  try {
    for (const id of ids) if ((await archiveMetric(actor, id)).archived) done.push(id);
  } catch (e) {
    let stuck = 0;
    for (const id of done) await restoreMetric(actor, id).catch(() => { stuck++; });
    // Said plainly when a Metric could not be brought back, so nobody believes nothing changed.
    if (stuck > 0) throw new Error(`Archiving stopped, and ${stuck} of the Metrics archived before could not be brought back: look under Archived on the Metrics page.`);
    throw e;
  }
  return done.length;
}

/** Why a Prompt queued before its Metric was archived did not go out, as the Outbox shows it. */
export const ARCHIVED_BEFORE_SENT = "The Metric was archived before it went out.";

/** Prompts for the Metric that wait in the queue are not sent any more: they would ask for a value it no longer takes.
 * Found by their Prompt and also by the Metric's form links (a queued Prompt whose Prompt row is missing has only
 * its form link), always within the Metric's own workspace. */
export async function holdQueuedPrompts(ws: string, metricId: number): Promise<void> {
  const [open, tokens] = await Promise.all([
    allRows<{ id: number }>((from, to) => db().from("prompts").select("id").eq("workspace_id", ws).eq("metric_id", metricId).is("answered_at", null).order("id").range(from, to)),
    allRows<{ id: number }>((from, to) => db().from("tokens").select("id").eq("workspace_id", ws).eq("metric_id", metricId).order("id").range(from, to)),
  ]);
  const hold = (column: "prompt_id" | "form_token_id", ids: number[]) => db().from("deliveries").update({ mail_state: "failed", last_error: ARCHIVED_BEFORE_SENT })
    .eq("workspace_id", ws).eq("kind", "prompt").eq("mail_state", "queued").in(column, ids);
  for (let i = 0; i < open.length; i += 500) await hold("prompt_id", open.slice(i, i + 500).map((p) => p.id));
  for (let i = 0; i < tokens.length; i += 500) await hold("form_token_id", tokens.slice(i, i + 500).map((t) => t.id));
  // A message with several figures names no single Prompt: it is written again without this one (spec 0064).
  await holdCombined(ws, open.map((p) => p.id), ["queued", "outbox"], ARCHIVED_BEFORE_SENT);
}

/** Thrown when an Archived Metric cannot be brought back; its message is for people. */
export class RestoreRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RestoreRefused";
  }
}

/** Why a single cell of a removed number is neither deleted nor brought back: the number's cells stay together. */
export const REMOVED_NUMBER_CELL = "It belongs to a number removed from its Hierarchy. Bring the number back first.";

/** Which of these Metrics are Hierarchy cells of a removed number (spec 0131). */
export async function cellsOfRemovedNumbers(ws: string, metricIds: readonly number[]): Promise<Set<number>> {
  const out = new Set<number>();
  for (let from = 0; from < metricIds.length; from += 500) {
    const { data: cells, error } = await db().from("metrics").select("id, hierarchy_number_id").eq("workspace_id", ws).in("id", metricIds.slice(from, from + 500)).not("hierarchy_number_id", "is", null);
    if (error) throw new Error("The Hierarchy could not be read.");
    if (!cells?.length) continue;
    const { data: removed, error: unread } = await db().from("hierarchy_numbers").select("id").eq("workspace_id", ws).in("id", [...new Set(cells.map((c) => c.hierarchy_number_id as string))]).not("removed_at", "is", null);
    if (unread) throw new Error("The Hierarchy could not be read.");
    const gone = new Set((removed ?? []).map((n) => n.id as string));
    for (const c of cells) if (gone.has(c.hierarchy_number_id as string)) out.add(c.id as number);
  }
  return out;
}

/** Brings an Archived Metric back: it is asked for and takes values again, and counts as a Metric in use, so the
 * Workspace Limit may refuse it (LimitReached). Bringing back one that is not archived changes nothing. */
export async function restoreMetric(actor: Actor, metricId: number, origin: { accessKeyId?: number } = {}): Promise<{ restored: boolean }> {
  const m = await archivableMetric(actor, metricId);
  await refuseSeededOne(actor, "metrics", m.id);
  if (!m.archived_at) return { restored: false };
  if ((await cellsOfRemovedNumbers(actor.workspaceId, [m.id])).size) throw new RestoreRefused(REMOVED_NUMBER_CELL);
  await beforeRestore(actor.workspaceId);
  const { data, error } = await db().from("metrics").update({ archived_at: null, archived_by: null })
    .eq("id", m.id).eq("workspace_id", actor.workspaceId).not("archived_at", "is", null).select("id");
  const reached = await limitReachedFrom(error, actor.workspaceId);
  if (reached) throw reached;
  if (error) throw new RestoreRefused(restoreRefusal(error.code));
  if (!data?.length) return { restored: false };
  await afterRestored(actor, m, origin);
  return { restored: true };
}

/** Before a Metric is brought back: it counts again, and the database checks the Workspace Limit against what is in effect. */
export async function beforeRestore(ws: string): Promise<void> {
  await syncDefaultLimit();
  // The Organisation's granted limits are resolved again first: one that ended must not refuse what is allowed now (spec 0087 D9).
  await refreshMetricLimitsOfWorkspace(ws);
}

/** What follows once a Metric is brought back, for whoever wrote it. */
export async function afterRestored(actor: Actor, m: { id: number; name: string }, origin: { accessKeyId?: number } = {}): Promise<void> {
  await recordVersion("metric", m.id, actor.personId, { message: "Brought back from the archive", always: true });
  await audit(actor, { kind: "metric.restored", object: { type: "metric", id: m.id, name: m.name }, accessKeyId: Number.isInteger(origin.accessKeyId) ? origin.accessKeyId : null });
}

/** Why bringing a Metric back was refused, in words of Ziffr's own: the database's stay in the server log. */
function restoreRefusal(code: string | undefined): string {
  console.error("Bringing back a Metric failed:", code ?? "no code");
  return "The Metric could not be brought back. Try again in a moment.";
}

/** Whether the actor may archive this Metric or bring it back, for showing the control; the core checks again. */
export async function canArchiveMetric(actor: Actor, metricId: number): Promise<boolean> {
  return archivableMetric(actor, metricId).then(() => true, () => false);
}
