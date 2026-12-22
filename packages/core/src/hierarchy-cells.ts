/**
 * Makes the Metrics behind Hierarchy cells (GLOSSARY: Hierarchy cell; spec 0131): one for every item and every number of a
 * Hierarchy. The writing is here because every change to Metrics is in the open code; who may add a number is decided in
 * ee/hierarchies. Owners and Admins, as persons. A cell does not count against the Workspace Limit (the database's triggers
 * leave it out), is left out of ordinary Metric lists, and is shared only through the Hierarchy.
 */
import { randomBytes } from "node:crypto";
import { Forbidden, assertCan, type Actor } from "./actor";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { ASK_NOTE_DEFAULT } from "./ask-note";
import { SOURCES } from "./metric-choices";
import { defaultRetentionFor } from "./retention-setting";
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

/** Makes every cell a Hierarchy is missing: each item that still holds a place from this month on, times each number. Safe to
 * run again; a cell that exists is never made twice (the database holds that too). Returns how many were made. */
export async function createMissingCells(actor: Actor, hierarchyId: string): Promise<number> {
  refuseInDemo(actor);
  assertCan(actor, "create");
  if (actor.key || actor.viaKey || !actor.personId || (actor.role !== "owner" && actor.role !== "admin")) throw new Forbidden("Only an Owner or an Admin can change Hierarchies.");
  const ws = actor.workspaceId;
  const month = `${new Date().toISOString().slice(0, 7)}-01`;
  const [numbers, items, places, cells] = await Promise.all([
    all<NumberRow>((a, b) => db().from("hierarchy_numbers").select("id, name, kind, scale, period, aggregation, format, unit, unit_position, polarity, decimals").eq("workspace_id", ws).eq("hierarchy_id", hierarchyId).order("id").range(a, b)),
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
        const name = `${number.name}, ${item.name}`.slice(0, 120);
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
