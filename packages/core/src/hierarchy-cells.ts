/**
 * Makes the Metrics behind Hierarchy cells (GLOSSARY: Hierarchy cell; spec 0131): one for every item and every number of a
 * Hierarchy. The writing is here because every change to Metrics is in the open code; who may add a number is decided in
 * ee/hierarchies. Owners and Admins, as persons or through
 * their Access Key on the Hierarchy writes of the API (spec 0142). A cell does not count against the Workspace Limit (the database's triggers
 * leave it out), is left out of ordinary Metric lists, and is shared only through the Hierarchy.
 */
import { randomBytes } from "node:crypto";
import { closeActions } from "./action-state";
import { Forbidden, assertCan, type Actor } from "./actor";
import { holdQueuedPrompts } from "./archived-metrics";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { ASK_NOTE_DEFAULT } from "./ask-note";
import { SOURCES } from "./metric-choices";
import { defaultRetentionFor } from "./retention-setting";
import { stopWaiting } from "./lock-wait";
import { openRows, reserveIds, sealRow } from "./sealed-columns";
import type { Aggregation, Period } from "./types";

const PAGE = 1000;
const BATCH = 100;
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

type NumberRow = { id: string; name: string; kind: "number" | "rating"; scale: unknown; period: Period; aggregation: Aggregation; format: string; unit: string; unit_position: string; polarity: string; decimals: number };

async function all<T>(query: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error) throw new Error("The Hierarchy could not be read.");
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

const cellName = (number: string, item: string) => `${number}, ${item}`.slice(0, 120);

function assertCells(actor: Actor): void {
  refuseInDemo(actor);
  assertCan(actor, "create");
  if (actor.key || (actor.viaKey && !actor.keyDefinesHierarchies) || !actor.personId || (actor.role !== "owner" && actor.role !== "admin")) throw new Forbidden("Only an Owner or an Admin can change Hierarchies.");
}

type Cell = { id: number; hierarchy_item_id: string; archived_at: string | null };
const cellsOf = (ws: string, numberId: string) => all<Cell>((a, b) => db().from("metrics").select("id, hierarchy_item_id, archived_at").eq("workspace_id", ws).eq("hierarchy_number_id", numberId).order("id").range(a, b));

/** Whether any cell of this number holds something kept by period: a value, a condensed one, or a target or projection. */
export async function numberHoldsValues(actor: Actor, numberId: string): Promise<boolean> {
  assertCells(actor);
  const ids = (await cellsOf(actor.workspaceId, numberId)).map((c) => c.id);
  for (let from = 0; from < ids.length; from += BATCH) {
    for (const table of ["observations", "condensed_values", "series_values"] as const) {
      const { data, error } = await db().from(table).select("metric_id").eq("workspace_id", actor.workspaceId).in("metric_id", ids.slice(from, from + BATCH)).limit(1);
      if (error) throw new Error("The Hierarchy could not be read.");
      if (data?.length) return true;
    }
  }
  return false;
}

/** Writes a number's changed name, unit or period into its cells. Safe to run again. */
export async function rewriteCells(actor: Actor, numberId: string, change: { name: string; unit: string; period: Period }): Promise<void> {
  assertCells(actor);
  const ws = actor.workspaceId;
  const cells = await cellsOf(ws, numberId);
  for (let from = 0; from < cells.length; from += BATCH) {
    const batch = cells.slice(from, from + BATCH);
    const { data, error } = await db().from("hierarchy_items").select("id, name").eq("workspace_id", ws).in("id", batch.map((c) => c.hierarchy_item_id));
    if (error) throw new Error("The Hierarchy could not be read.");
    const names = new Map(((await openRows("hierarchy_items", ws, data ?? [])) as { id: string; name: string }[]).map((i) => [i.id, i.name]));
    const written = await Promise.all(batch.map(async (c) => {
      const name = cellName(change.name, names.get(c.hierarchy_item_id) ?? "");
      const sealed = await sealRow("metrics", ws, { id: c.id, name });
      return db().from("metrics").update({ name: sealed.name, unit: change.unit, period: change.period }).eq("workspace_id", ws).eq("id", c.id);
    }));
    if (written.some((w) => w.error)) throw new Error("Not every item's number could be changed. Save the change again.");
  }
}

/** Archives every cell of a number (GLOSSARY: Archived Metric): values and history stay, nothing is asked for and no
 * value is taken any more. Safe to run again. */
export async function archiveCells(actor: Actor, numberId: string): Promise<void> {
  assertCells(actor);
  const ws = actor.workspaceId;
  const ids = (await cellsOf(ws, numberId)).filter((c) => !c.archived_at).map((c) => c.id);
  // Written first, so that bringing the number back returns exactly these: a cell archived by itself stays archived.
  const { data: number, error: unread } = await db().from("hierarchy_numbers").select("removed_cells").eq("workspace_id", ws).eq("id", numberId).maybeSingle();
  if (unread) throw new Error("The Hierarchy could not be read.");
  const removed = [...new Set([...((number?.removed_cells ?? []) as number[]).map(Number), ...ids])];
  const { error: unwritten } = await db().from("hierarchy_numbers").update({ removed_cells: removed }).eq("workspace_id", ws).eq("id", numberId);
  if (unwritten) throw new Error("The number could not be removed. Try again.");
  for (let from = 0; from < ids.length; from += BATCH) {
    const batch = ids.slice(from, from + BATCH);
    await stopWaiting(batch);
    const { error } = await db().from("metrics").update({ archived_at: new Date().toISOString(), archived_by: actor.personId }).eq("workspace_id", ws).in("id", batch).is("archived_at", null);
    if (error) throw new Error("Not every item's number could be removed. Remove the number again.");
    for (const id of batch) {
      await holdQueuedPrompts(ws, id);
      await closeActions(ws, { metricId: id, statuses: ["open", "answered"] }, { type: "system" }, "metric_archived");
    }
  }
}

/** Brings back the cells that removing this number archived, with their values and history. A cell that was archived by
 * itself before stays archived. Safe to run again. */
export async function restoreCells(actor: Actor, numberId: string): Promise<void> {
  assertCells(actor);
  const ws = actor.workspaceId;
  const { data, error } = await db().from("hierarchy_numbers").select("removed_cells").eq("workspace_id", ws).eq("id", numberId).maybeSingle();
  if (error) throw new Error("The Hierarchy could not be read.");
  const ids = ((data?.removed_cells ?? []) as number[]).map(Number);
  for (let from = 0; from < ids.length; from += BATCH) {
    const { error: failed } = await db().from("metrics").update({ archived_at: null, archived_by: null }).eq("workspace_id", ws).eq("hierarchy_number_id", numberId).in("id", ids.slice(from, from + BATCH));
    if (failed) throw new Error("Not every item's number could be brought back. Try again.");
  }
  const { error: kept } = await db().from("hierarchy_numbers").update({ removed_cells: [] }).eq("workspace_id", ws).eq("id", numberId);
  if (kept) throw new Error("The number could not be brought back. Try again.");
}

/** Makes every cell a Hierarchy is missing: each item that still holds a place from this month on, times each number. Safe to
 * run again; a cell that exists is never made twice (the database holds that too). Returns how many were made. */
export async function createMissingCells(actor: Actor, hierarchyId: string): Promise<number> {
  refuseInDemo(actor);
  assertCan(actor, "create");
  if (actor.key || (actor.viaKey && !actor.keyDefinesHierarchies) || !actor.personId || (actor.role !== "owner" && actor.role !== "admin")) throw new Forbidden("Only an Owner or an Admin can change Hierarchies.");
  const ws = actor.workspaceId;
  const month = `${new Date().toISOString().slice(0, 7)}-01`;
  const [numbers, items, places, cells] = await Promise.all([
    all<NumberRow>((a, b) => db().from("hierarchy_numbers").select("id, name, kind, scale, period, aggregation, format, unit, unit_position, polarity, decimals").eq("workspace_id", ws).eq("hierarchy_id", hierarchyId).is("removed_at", null).order("id").range(a, b)),
    all<{ id: string; name: string; owner_id: string | null }>((a, b) => db().from("hierarchy_items").select("id, name, owner_id").eq("workspace_id", ws).eq("hierarchy_id", hierarchyId).order("id").range(a, b)),
    all<{ item_id: string; last_month: string | null }>((a, b) => db().from("hierarchy_memberships").select("item_id, last_month").eq("workspace_id", ws).eq("hierarchy_id", hierarchyId).order("id").range(a, b)),
    all<{ hierarchy_item_id: string; hierarchy_number_id: string }>((a, b) => db().from("metrics").select("hierarchy_item_id, hierarchy_number_id").eq("workspace_id", ws).not("hierarchy_item_id", "is", null).order("id").range(a, b)),
  ]);
  if (!numbers.length) return 0;
  const held = new Set(places.filter((p) => p.last_month === null || p.last_month >= month).map((p) => p.item_id));
  const have = new Set(cells.map((c) => `${c.hierarchy_item_id} ${c.hierarchy_number_id}`));
  const openItems = (await openRows("hierarchy_items", ws, items.filter((i) => held.has(i.id)))) as typeof items;
  let made = 0;
  for (const number of (await openRows("hierarchy_numbers", ws, numbers)) as NumberRow[]) {
    const missing = openItems.filter((i) => !have.has(`${i.id} ${number.id}`));
    if (!missing.length) continue;
    // The Workspace's default Retention is copied in, as for any new Metric (spec 0033).
    const retention = await defaultRetentionFor(ws, actor.personId, { period: number.period, aggregation: number.aggregation, kind: number.kind });
    for (let from = 0; from < missing.length; from += BATCH) {
      const batch = missing.slice(from, from + BATCH);
      const ids = await reserveIds("metrics", batch.length);
      const rows = await Promise.all(batch.map(async (item, n) => {
        const name = cellName(number.name, item.name);
        const words = await sealRow("metrics", ws, { id: ids[n], name, description: "", calculation_note: "", other_names: [], target_min: null, target_max: null });
        return {
          id: ids[n], workspace_id: ws, owner_id: item.owner_id ?? actor.personId, slug: `${slugify(name) || "number"}-${randomBytes(4).toString("hex")}`,
          name: words.name, description: words.description, calculation_note: words.calculation_note, other_names: words.other_names,
          target_min: words.target_min, target_max: words.target_max, target_min_sealed: words.target_min_sealed, target_max_sealed: words.target_max_sealed,
          unit: number.unit, unit_position: number.unit_position, format: number.format, decimals: number.decimals, period: number.period,
          aggregation: number.aggregation, polarity: number.polarity, submission_rule: "overwrite", ask_note: ASK_NOTE_DEFAULT, sources: SOURCES,
          ...(number.kind === "rating" ? { kind: "rating", scale: number.scale } : {}),
          retention_pending: retention, hierarchy_cell: true, hierarchy_item_id: item.id, hierarchy_number_id: number.id,
        };
      }));
      const { error } = await db().from("metrics").insert(rows);
      // 23505: someone else made these cells meanwhile.
      if (error && error.code !== "23505") throw new Error("The numbers could not be made for every item. Try again.");
      if (!error) made += rows.length;
    }
  }
  return made;
}
