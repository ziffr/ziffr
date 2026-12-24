// Promotion (spec 0136): the one write that applies or undoes a Promotion. Everything goes to the database as row
// operations in one call, so a Promotion is written whole or not at all. Not exported from the package.
import { Refused } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { limitReachedFrom } from "@ziffr/core/workspace-limits";
import type { PromotionKind } from "./kinds";

/** One row written. `part` is the part it belongs to; `expect` holds what the row must still say. */
export type Op = {
  part: string;
  table: string;
  /** "check" writes nothing: it only holds a row to `expect`. */
  op: "insert" | "update" | "delete" | "check";
  key?: Record<string, unknown>;
  values?: Record<string, unknown>;
  expect?: Record<string, unknown>;
};

/** A part of a recorded Promotion. */
export type RecordedPart = { kind: PromotionKind; lineage: string; action: "created" | "updated" | "archived" };

/** A row operation as the database did it, with the written columns before and after. */
export type Journal = { part: string; table: string; op: Exclude<Op["op"], "check">; key: Record<string, unknown>; before: Record<string, unknown> | null; after: Record<string, unknown> | null };

/** The named columns of a stored row, to expect them. */
export const held = (row: object, keys: readonly string[]): Record<string, unknown> => Object.fromEntries(keys.map((k) => [k, (row as Record<string, unknown>)[k] ?? null]));

/** The key a part is filed under in the operations. */
export const partKey = (kind: PromotionKind, lineage: string): string => `${kind}:${lineage}`;

/** Writes the operations into the target in one transaction, with the record of what was done. */
export async function write(targetWorkspaceId: string, ops: Op[], record: Record<string, unknown>): Promise<{ id: string; skipped: string[] }> {
  const { data, error } = await db().rpc("promotion_write", { p_workspace: targetWorkspaceId, p_ops: ops, p_record: record });
  if (!error) return data as { id: string; skipped: string[] };
  if (error.code === "ZF409") throw new Refused(error.message);
  if (error.code === "ZF429" || error.code === "ZF430") throw new Refused(`The plan's Metric limit would be passed, so nothing was ${"undo" in record ? "undone" : "promoted"}.`);
  const reached = await limitReachedFrom(error, targetWorkspaceId);
  if (reached) throw reached;
  if (error.code === "23505") throw new Refused("This Workspace already has a part with the same name or identity. Look at the preview again and confirm the pairs first.");
  // The database's own rules (Totals, Ratings, ranges) speak plainly; anything else is a fault.
  if (error.code?.startsWith("ZF")) throw new Refused(error.message);
  throw new Error(`The Promotion could not be written: ${error.message}`);
}
