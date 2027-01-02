// Which people are Feeds (GLOSSARY: Feed; spec 0012). A Feed is a person row so its Tokens and values work as
// anyone's, but it is a program: it is never asked for a value, never gets a form link, and is never copied as a
// person. The places that reach people ask here. Kept apart from feeds.ts so that low-level modules (deliveries,
// page data) can use it without importing the submission path.
import { db } from "./db";

/** The ones among these person ids that are Feeds, deleted Feeds included. */
export async function feedIdsAmong(ids: readonly string[]): Promise<Set<string>> {
  const wanted = [...new Set(ids.filter(Boolean))];
  if (!wanted.length) return new Set();
  const { data, error } = await db().from("feeds").select("person_id").in("person_id", wanted);
  if (error) throw new Error("The Feeds could not be read.");
  return new Set((data ?? []).map((f) => f.person_id as string));
}

/** Whether a connected spreadsheet has a place for the Metric (GLOSSARY: Spreadsheet Source). A failed read throws. */
export async function hasSpreadsheetPlace(workspaceId: string, metricId: number): Promise<boolean> {
  const { data, error } = await db().from("spreadsheet_places").select("metric_id").eq("workspace_id", workspaceId).eq("metric_id", metricId).limit(1);
  if (error) throw new Error("The spreadsheets could not be read.");
  return Boolean(data?.length);
}

/** Whether a Metric is fed: made to take its numbers from a spreadsheet or a system, placed in a connected
 * spreadsheet, or with a Feed among its Submitters. Ziffr never asks anyone on its own for a value of such a Metric
 * (GLOSSARY: Feed, Prompt). */
export async function isFedMetric(metricId: number): Promise<boolean> {
  const [{ data: metric, error: unread }, { data: tokens, error }, { data: places, error: unplaced }] = await Promise.all([
    db().from("metrics").select("connect_way, workspace_id").eq("id", metricId).maybeSingle(),
    db().from("tokens").select("submitter_id").eq("metric_id", metricId).is("stands_in_for", null),
    db().from("spreadsheet_places").select("workspace_id").eq("metric_id", metricId),
  ]);
  if (unread) throw new Error("The Metric could not be read.");
  if (error) throw new Error("The Metric's Submitters could not be read.");
  if (unplaced) throw new Error("The spreadsheets could not be read.");
  if (metric?.connect_way === "spreadsheet" || metric?.connect_way === "system") return true;
  if ((places ?? []).some((p) => p.workspace_id === metric?.workspace_id)) return true;
  return (await feedIdsAmong((tokens ?? []).map((t) => t.submitter_id as string))).size > 0;
}
