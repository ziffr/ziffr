// Lineage id (GLOSSARY: Lineage id; spec 0136, ADR 0026) in a Workspace Export and its import. A file never holds a
// lineage id, only a label made from it, and an import maps equal labels to fresh ids: nothing from a file can pair
// with a part of an existing Workspace.
import { createHash } from "node:crypto";
import { db } from "./db";
import { allRows } from "./workspace-data";

/** The movable kinds a Workspace Export carries a record for: only their pairs can travel. */
export type CarriedTable = "metrics" | "themes" | "dashboards" | "decks" | "workflows";

const CHUNK = 200;
const hash = (text: string) => createHash("sha256").update(text).digest("hex");

/** The labels of the parts of a Workspace that have a counterpart (the same lineage id) in another Workspace of its
 * Organisation, by table and row id. Only those are labelled, so a file without pairs stays as older Ziffr reads it.
 * The caller has checked that the person may export; a label says only that a counterpart exists. */
export async function pairLabels(workspaceId: string): Promise<Record<CarriedTable, Map<number, string>>> {
  const out: Record<CarriedTable, Map<number, string>> = { metrics: new Map(), themes: new Map(), dashboards: new Map(), decks: new Map(), workflows: new Map() };
  const { data: own } = await db().from("workspaces").select("organisation_id").eq("id", workspaceId).maybeSingle().throwOnError();
  const organisation = own?.organisation_id as string | undefined;
  if (!organisation) return out;
  const { data: rest } = await db().from("workspaces").select("id").eq("organisation_id", organisation).neq("id", workspaceId).throwOnError();
  const others = (rest ?? []).map((w) => w.id as string);
  if (!others.length) return out;
  for (const table of Object.keys(out) as CarriedTable[]) {
    const rows = await allRows<{ id: number; lineage_id: string }>((from, to) => db().from(table).select("id, lineage_id").eq("workspace_id", workspaceId).order("id").range(from, to).throwOnError());
    for (let i = 0; i < rows.length; i += CHUNK) {
      const part = rows.slice(i, i + CHUNK);
      const found = await allRows<{ lineage_id: string }>((from, to) => db().from(table).select("lineage_id").in("workspace_id", others).in("lineage_id", part.map((r) => r.lineage_id)).order("id").range(from, to).throwOnError());
      const paired = new Set(found.map((r) => r.lineage_id));
      for (const r of part) if (paired.has(r.lineage_id)) out[table].set(r.id, hash(`${organisation}:${r.lineage_id}`).slice(0, 32));
    }
  }
  return out;
}

/** The lineage id an import gives the part of a file's label: the same for equal labels under one salt (one import,
 * all its files), and otherwise unforeseeable, because the salt is made by this server. */
export function freshLineage(salt: string, label: string): string {
  const h = hash(`${salt}:${label}`);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Gives a part just made by an import its lineage id. A file that uses one label twice for a kind is not the work of
 * Ziffr: the second part keeps the id of its own. */
export async function keepLineage(table: CarriedTable, workspaceId: string, id: number, salt: string, label: string | undefined): Promise<void> {
  if (!label) return;
  const { error } = await db().from(table).update({ lineage_id: freshLineage(salt, label) }).eq("id", id).eq("workspace_id", workspaceId);
  if (error && error.code !== "23505") throw new Error("The import could not keep which parts belong together.");
}
