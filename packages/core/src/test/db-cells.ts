// A Hierarchy cell for a database test (GLOSSARY: Hierarchy cell, Item Access; spec 0131): the rows alone, written directly,
// since setting up a Hierarchy is a paid operation outside the core.
import { randomUUID } from "node:crypto";
import { db } from "../db";

/** Makes this Metric a cell on a new item, and returns the grant of Item Access to it. */
export async function makeCell(ws: string, metricId: number): Promise<(personId: string) => Promise<void>> {
  const [hierarchy, item, number] = [randomUUID(), randomUUID(), randomUUID()];
  await db().from("hierarchies").insert({ id: hierarchy, workspace_id: ws, name: "Sales" }).throwOnError();
  await db().from("hierarchy_items").insert({ id: item, workspace_id: ws, hierarchy_id: hierarchy, name: "North" }).throwOnError();
  await db().from("hierarchy_numbers").insert({ id: number, workspace_id: ws, hierarchy_id: hierarchy, name: "Revenue", rule: "own", period: "month", aggregation: "sum", format: "number", polarity: "higher" }).throwOnError();
  await db().from("metrics").update({ hierarchy_cell: true, hierarchy_item_id: item, hierarchy_number_id: number }).eq("id", metricId).eq("workspace_id", ws).throwOnError();
  return async (personId) => { await db().from("hierarchy_access").insert({ workspace_id: ws, item_id: item, user_id: personId }).throwOnError(); };
}
