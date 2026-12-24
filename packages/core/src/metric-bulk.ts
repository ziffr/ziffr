// Changing many Metrics at once (GLOSSARY: Metric, Audit Log; spec 0138): one batch of one kind of change (metric-bulk-kinds),
// previewed, applied Metric by Metric with a result for each (one that cannot change never stops the others), and undone and
// redone once. Security: the actor comes first; ids and input are untrusted and checked here; a Metric the actor does not see
// is answered without its name, the same as a missing one; each change goes through the single core operation, which decides
// again who may; a Guest, a program's key and the demo are refused.
// The Undo record is sealed but never re-sealed: it lives until the next batch and at most 24 hours, and the Workspace Key
// job deletes one that is older or sealed under another key version (workspace-key-job.ts).
import { randomInt } from "node:crypto";
import { visibleMetricIds } from "./access";
import { Forbidden, Refused, type Actor } from "./actor";
import { RestoreRefused } from "./archived-metrics";
import { auditedInBatch } from "./audit-log";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { CHANGE_KINDS, type ChangeKind, type ChangeKindName, type ChangePlan } from "./metric-bulk-kinds";
import { CHANGED_SINCE } from "./metrics";
import { ServerFault } from "./server-fault";
import type { Metric } from "./types";
import { METRIC_BATCH_KEPT_MS, workspaceCipher } from "./workspace-keys";
import { LimitReached } from "./workspace-limits";
import { getOrdinaryMetrics } from "./workspace-data";

export type { ChangeKindName } from "./metric-bulk-kinds";

/** The most Metrics one batch takes. */
export const METRIC_BULK_MAX = 200;

const NOT_YOURS = "Not found, or you may not change it.";

/** A Metric in an answer: its name only when the actor sees it, else null. */
export type BulkMetric = { id: number; name: string | null };
/** One row of "What happens". */
export type BulkPreviewRow = BulkMetric & ChangePlan;
/** A Metric that was not changed, and why. */
export type BulkSkipped = BulkMetric & { reason: string };
/** What an Apply, Undo or Redo did. `batch` is the number in the Audit Log; it is null when nothing changed. */
export type BulkResult = { batch: number | null; changed: number; already: number; skipped: BulkSkipped[]; /** Changed, with something left to do. */ notes?: BulkSkipped[]; /** What else the person should know of an Apply. */ note?: string };

type AnyKind = ChangeKind<unknown, unknown, unknown>;
type Stored = { kind: ChangeKindName; items: { id: number; record: unknown }[] };

/** A program's call (api-metric-changes): the key's scope is checked there; a Guest and the demo are still refused here.
 * It keeps no Undo record (spec 0138: there is no Undo call), so it never replaces the person's own last batch. */
export type BulkProgram = { program: true };

function assertMayProgram(actor: Actor): void {
  refuseInDemo(actor);
  if (actor.role === "guest") throw new Forbidden("The key's creator's role may not change Metrics.");
}

function assertMayBulk(actor: Actor): void {
  refuseInDemo(actor);
  if (actor.key || actor.viaKey || actor.role === "guest") throw new Forbidden("Guests and keys do not change many Metrics at once.");
}

function kindOf(name: unknown): AnyKind {
  if (typeof name !== "string" || !Object.hasOwn(CHANGE_KINDS, name)) throw new Refused("That change does not exist.");
  return CHANGE_KINDS[name as ChangeKindName] as unknown as AnyKind;
}

function cleanIds(ids: unknown): number[] {
  const bad = !Array.isArray(ids) || ids.length === 0 || ids.length > METRIC_BULK_MAX || !ids.every((x) => Number.isSafeInteger(x) && (x as number) > 0);
  if (bad) throw new Refused(`Tick between 1 and ${METRIC_BULK_MAX} Metrics.`);
  return [...new Set(ids as number[])];
}

/** The chosen Metrics the actor sees, by id. Read afresh by every call. */
async function seen(actor: Actor, ids: number[]): Promise<Map<number, Metric>> {
  const metrics = await getOrdinaryMetrics(actor.workspaceId, { ids });
  const visible = await visibleMetricIds(actor.workspaceId, actor.personId, metrics);
  const wanted = new Set(ids);
  return new Map(metrics.filter((m) => wanted.has(m.id) && visible.has(m.id)).map((m) => [m.id, m]));
}

/** A refusal the core words itself: nothing was changed. */
const expected = (e: unknown): e is Error => e instanceof Refused || e instanceof Forbidden || e instanceof RestoreRefused || e instanceof LimitReached;

/** Why one Metric failed, in words for the person; anything unexpected is logged without names. */
function why(e: unknown): string {
  if (expected(e)) return e.message || NOT_YOURS;
  console.error(`Bulk change: one Metric failed (${(e as Error)?.name ?? "error"})`);
  return "It could not be changed. Try it on the Metric's page.";
}

/** What the sheet shows of the chosen Metrics for one kind, before anything is picked. */
export async function describeSelection(actor: Actor, kind: unknown, ids: unknown): Promise<unknown> {
  assertMayBulk(actor);
  const k = kindOf(kind);
  const metrics = [...(await seen(actor, cleanIds(ids))).values()];
  return k.describe ? k.describe(actor, await k.load(actor, metrics), metrics) : null;
}

/** What a preview and a change both start with: the right to ask, the kind, its checked fields and the Metrics the
 * person sees. */
async function prepare(actor: Actor, kind: unknown, ids: unknown, input: unknown, from?: BulkProgram) {
  if (from?.program) assertMayProgram(actor);
  else assertMayBulk(actor);
  const k = kindOf(kind);
  const parsed = k.parse(input);
  const wanted = cleanIds(ids);
  const metrics = await seen(actor, wanted);
  return { k, parsed, wanted, metrics, context: await k.load(actor, [...metrics.values()]) };
}

/** "What happens": for each chosen Metric whether it will change, has it already, or cannot and why. Writes nothing. */
export async function previewChange(actor: Actor, kind: unknown, ids: unknown, input: unknown, from?: BulkProgram): Promise<BulkPreviewRow[]> {
  const { k, parsed, wanted, metrics, context } = await prepare(actor, kind, ids, input, from);
  const rows: BulkPreviewRow[] = [];
  for (const id of wanted) {
    const m = metrics.get(id);
    rows.push(m ? { id, name: m.name, ...(await k.plan(actor, context, m, parsed)) } : { id, name: null, outcome: "cannot", reason: NOT_YOURS });
  }
  return rows;
}

/** Changes every chosen Metric that can change, one after the other, and keeps what it changed for one Undo. It replaces
 * the person's earlier batch. */
export async function applyChange(actor: Actor, kind: unknown, ids: unknown, input: unknown, from?: BulkProgram): Promise<BulkResult> {
  const undoable = !from?.program;
  const { k, parsed, wanted, metrics, context } = await prepare(actor, kind, ids, input, from);
  const batch = randomInt(100_000, 1_000_000_000);
  const stored: Stored = { kind: kind as ChangeKindName, items: [] };
  const skipped: BulkSkipped[] = [];
  let already = 0;
  // The person's earlier batch ends here, also when this one changes nothing.
  if (undoable) await start(actor, batch, stored);
  const save = () => (undoable ? keep(actor, batch, "applied", stored) : Promise.resolve());
  await auditedInBatch(batch, async () => {
    for (const id of wanted) {
      const m = metrics.get(id);
      if (!m) { skipped.push({ id, name: null, reason: NOT_YOURS }); continue; }
      try {
        const plan = await k.plan(actor, context, m, parsed);
        if (plan.outcome === "cannot") { skipped.push({ id, name: m.name, reason: plan.reason }); continue; }
        const record = plan.outcome === "change" ? await k.apply(actor, context, m, parsed) : null;
        if (record === null) already += 1;
        else {
          stored.items.push({ id, record });
          // Saved as it goes, so an Apply that is cut off keeps its Undo.
          await save();
        }
      } catch (e) {
        const record = expected(e) ? null : await reallyChanged(actor, k, context, m, parsed);
        if (record === null) skipped.push({ id, name: m.name, reason: why(e) });
        else {
          stored.items.push({ id, record });
          await save();
        }
      }
    }
  });
  // What is sent once for the whole batch (spec 0138: never one message per Metric). Undo and Redo send nothing.
  // The changes are saved: a notice that cannot go must not fail them.
  const note = (await k.finish?.(actor, context, stored.items).catch((e) => void why(e))) || undefined;
  if (!stored.items.length) {
    if (undoable) await forget(actor, batch);
    return { batch: null, changed: 0, already, skipped };
  }
  return { batch, changed: stored.items.length, already, skipped, note };
}

/** What a failed step changed all the same, read from the Metric again; null when nothing, or when that fails too. */
async function reallyChanged(actor: Actor, k: AnyKind, context: unknown, before: Metric, input: unknown): Promise<unknown> {
  try {
    const now = (await seen(actor, [before.id])).get(before.id);
    return now ? await k.found(actor, context, before, now, input) : null;
  } catch (e) {
    why(e);
    return null;
  }
}

/** Puts back what the batch changed, per Metric if it is unchanged since. Once, and only for the person's last batch. */
export const undoChange = (actor: Actor, batch: unknown): Promise<BulkResult> => replay(actor, batch, "undo");

/** Does again what Undo put back. Once. */
export const redoChange = (actor: Actor, batch: unknown): Promise<BulkResult> => replay(actor, batch, "redo");

async function replay(actor: Actor, batch: unknown, direction: "undo" | "redo"): Promise<BulkResult> {
  assertMayBulk(actor);
  const gone = `There is nothing to ${direction} any more.`;
  if (!Number.isSafeInteger(batch)) throw new Refused(gone);
  const [from, to] = direction === "undo" ? (["applied", "undone"] as const) : (["undone", "redone"] as const);
  // Taken in one step, so two presses at once never both run.
  const { data, error } = await db().from("metric_change_batches").update({ state: to })
    .eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).eq("batch", batch as number).eq("state", from)
    .gte("created_at", new Date(Date.now() - METRIC_BATCH_KEPT_MS).toISOString()).select("record");
  if (error) throw new ServerFault("The last change could not be read.");
  if (!data?.length) throw new Refused(gone);
  const number = batch as number;
  const cipher = await workspaceCipher(actor.workspaceId);
  const stored = JSON.parse(cipher.open(place(number), data[0].record as string) ?? "null") as Stored | null;
  if (!stored) throw new Refused(gone);
  const k = kindOf(stored.kind);
  const metrics = await seen(actor, stored.items.map((i) => i.id));
  const context = await k.load(actor, [...metrics.values()]);
  const done: Stored["items"] = [];
  const skipped: BulkSkipped[] = [];
  const notes: BulkSkipped[] = [];
  await auditedInBatch(number, async () => {
    for (const { id, record } of stored.items) {
      const m = metrics.get(id);
      if (!m) { skipped.push({ id, name: null, reason: NOT_YOURS }); continue; }
      try {
        let again: unknown;
        if (direction === "redo") again = await k.redo(actor, context, m, record);
        else {
          const put = await k.undo(actor, context, m, record);
          if (typeof put === "object") notes.push({ id, name: m.name, reason: put.note });
          again = put ? record : null;
        }
        if (again === null) skipped.push({ id, name: m.name, reason: CHANGED_SINCE });
        else done.push({ id, record: again });
      } catch (e) {
        skipped.push({ id, name: m.name, reason: why(e) });
      }
    }
  });
  // Redo does again only what Undo put back.
  if (direction === "undo") await keep(actor, number, "undone", { kind: stored.kind, items: done });
  return { batch: done.length ? number : null, changed: done.length, already: 0, skipped, ...(notes.length ? { notes } : {}) };
}

const place = (batch: number) => ({ table: "metric_change_batches", column: "record", row: batch });

async function sealed(actor: Actor, batch: number, stored: Stored): Promise<string> {
  return (await workspaceCipher(actor.workspaceId)).seal(place(batch), JSON.stringify(stored));
}

/** Takes the person's one row for this batch, ending their earlier one. */
async function start(actor: Actor, batch: number, stored: Stored): Promise<void> {
  const { error } = await db().from("metric_change_batches").upsert(
    { workspace_id: actor.workspaceId, person_id: actor.personId, batch, state: "applied", record: await sealed(actor, batch, stored), created_at: new Date().toISOString() },
    { onConflict: "workspace_id,person_id" },
  );
  if (error) throw new ServerFault("The change could not be started.");
}

/** Writes what the batch has changed. Only its own row in that state: a newer batch of the person is never overwritten. */
async function keep(actor: Actor, batch: number, state: "applied" | "undone", stored: Stored): Promise<void> {
  const { error } = await db().from("metric_change_batches").update({ record: await sealed(actor, batch, stored) })
    .eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).eq("batch", batch).eq("state", state);
  // The change is made; only Undo is lost.
  if (error) console.error(`Bulk change: could not keep the batch for Undo (${error.code})`);
}

async function forget(actor: Actor, batch: number): Promise<void> {
  const { error } = await db().from("metric_change_batches").delete().eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).eq("batch", batch);
  if (error) console.error(`Bulk change: could not clear an empty batch (${error.code})`);
}
