// The Other Names a Pack's author gives a Metric (#2507; GLOSSARY: Other Name, Metric Catalog, Pack): short words a
// Metric made from the entry answers to. Written for everyone by the author, so they are public text like the entry's
// description; a Workspace's own Other Names never go out in a Pack (pack-export.ts writes none).
// Security: Pack input is untrusted. The words are checked by the same rules as a person's, and a word that already
// belongs to another Metric of the Workspace (as its name or Other Name) is left out, never taken over, so Quick add
// and assistants cannot start to find the wrong Metric through a Pack.
import { db } from "./db";
import { cleanOtherNames, otherNameKey, otherNamesFrom } from "./other-names";
import { openRows } from "./sealed-columns";

/** The words an entry brings, checked and cleaned as stored on the entry; throws on what a checked Pack cannot hold. */
export function packOtherNames(input: unknown, metricName: string): string[] {
  const cleaned = cleanOtherNames(input, metricName);
  if ("error" in cleaned) throw new Error(`The Pack's Other Names are not allowed: ${cleaned.error}`);
  return cleaned.names;
}

/** Every name and Other Name the Metrics of a Workspace answer to, folded as the matcher folds them. Read only to
 * leave words out, never shown: the set tells nobody which Metric holds a word. */
async function takenWords(workspaceId: string): Promise<Set<string>> {
  const taken = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db().from("metrics").select("id, name, other_names").eq("workspace_id", workspaceId).order("id").range(from, from + 999);
    if (error) throw new Error("The Metrics' names could not be read.");
    const rows = await openRows("metrics", workspaceId, (data ?? []) as { id: number; name: string; other_names: string | null }[]);
    for (const r of rows) for (const n of [r.name, ...otherNamesFrom(r.other_names)]) taken.add(otherNameKey(n));
    if (!data || data.length < 1000) return taken;
  }
}

/** The words of a catalog entry that a new Metric called `metricName` may take, and those left out because another
 * Metric of the Workspace answers to them. A failure to read leaves every word out: it fails closed. */
export async function otherNamesFromEntry(workspaceId: string, metricName: string, entryWords: unknown): Promise<{ names: string[]; leftOut: string[] }> {
  const cleaned = cleanOtherNames(entryWords ?? [], metricName);
  if ("error" in cleaned || !cleaned.names.length) return { names: [], leftOut: [] };
  let taken: Set<string>;
  try {
    taken = await takenWords(workspaceId);
  } catch {
    return { names: [], leftOut: cleaned.names };
  }
  const names = cleaned.names.filter((n) => !taken.has(otherNameKey(n)));
  return { names, leftOut: cleaned.names.filter((n) => !names.includes(n)) };
}
