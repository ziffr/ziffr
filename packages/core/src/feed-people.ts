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

/** The people whose own connected spreadsheet has a place for the Metric (GLOSSARY: Spreadsheet Source). A failed read
 * throws. */
export async function sheetFillers(metricId: number): Promise<Set<string>> {
  const { data, error } = await db().from("spreadsheet_places").select("spreadsheet_sources(person_id)").eq("metric_id", metricId);
  if (error) throw new Error("The spreadsheets could not be read.");
  return new Set(fillersIn(data));
}

/** The person ids in `spreadsheet_places` rows read with their Source embedded. */
export function fillersIn(places: unknown): string[] {
  return ((places ?? []) as { spreadsheet_sources: { person_id: string } | null }[]).flatMap((p) => p.spreadsheet_sources?.person_id ?? []);
}

/** Whether a Metric is fed. As a whole: made to take its numbers from a spreadsheet or a system, or with a Feed among
 * its Submitters. For one person: their own connected spreadsheet holds its place and they submit it; without
 * `personId`, every Submitter's does. Ziffr never asks on its own for a value that comes in by itself (GLOSSARY: Feed,
 * Prompt). */
export async function isFedMetric(metricId: number, personId?: string): Promise<boolean> {
  const [{ data: metric, error: unread }, { data: tokens, error }, fillers] = await Promise.all([
    db().from("metrics").select("connect_way").eq("id", metricId).maybeSingle(),
    db().from("tokens").select("submitter_id").eq("metric_id", metricId).is("stands_in_for", null),
    sheetFillers(metricId),
  ]);
  if (unread) throw new Error("The Metric could not be read.");
  if (error) throw new Error("The Metric's Submitters could not be read.");
  if (metric?.connect_way === "spreadsheet" || metric?.connect_way === "system") return true;
  const submitters = (tokens ?? []).map((t) => t.submitter_id as string);
  const asked = personId === undefined ? submitters : submitters.filter((id) => id === personId);
  if (asked.length && asked.every((id) => fillers.has(id))) return true;
  return (await feedIdsAmong(submitters)).size > 0;
}
