// The Other Names a Pack's author gives a Metric (#2507; GLOSSARY: Other Name, Metric Catalog, Pack): short words a
// Metric made from the entry answers to. Written for everyone by the author, so they are public text like the entry's
// description; a Workspace's own Other Names never go out in a Pack (pack-export.ts writes none).
// Security: Pack input is untrusted. The words are checked by the same rules as a person's, and a word that already
// belongs to another Metric of the Workspace (as its name or Other Name) is left out, never taken over, so Quick add
// and assistants cannot start to find the wrong Metric through a Pack.
import { visibleMetricIdsStrict } from "./access";
import type { Actor } from "./actor";
import { cleanOtherNames, otherNameKey, otherNamesFrom } from "./other-names";
import { db } from "./db";
import { normalizeMetric } from "./metric-row";
import { openRows } from "./sealed-columns";
import type { Metric } from "./types";
import { allRows, mustRead } from "./workspace-data";

/** The words an entry brings, checked and cleaned as stored on the entry; throws on what a checked Pack cannot hold. */
export function packOtherNames(input: unknown, metricName: string): string[] {
  const cleaned = cleanOtherNames(input, metricName);
  if ("error" in cleaned) throw new Error(`The Pack's Other Names are not allowed: ${cleaned.error}`);
  return cleaned.names;
}

/** Every name and Other Name the Metrics of a Workspace answer to, folded as the matcher folds them, with whether the
 * acting person sees the Metric that holds it. ALL Metrics block a word (nothing is ever shadowed); only the seen ones
 * may be named to the person, so a left-out word never confirms that a hidden Metric answers to it. */
async function takenWords(actor: Actor): Promise<Map<string, boolean>> {
  // Read strictly and page by page: a failed read or a missed page would make a word look free, so both throw and the
  // caller leaves every word out (fails closed).
  const ws = actor.workspaceId;
  const rows = await allRows<Metric>((from, to) => mustRead(db().from("metrics").select("*").eq("workspace_id", ws).order("id").range(from, to), "The Metrics' names could not be read."));
  const opened = await openRows("metrics", ws, rows);
  // normalizeMetric drops other_names (they never go to links or Snapshots), so the words are kept from the raw rows.
  const metrics = opened.map(normalizeMetric);
  const seen = await visibleMetricIdsStrict(ws, actor.personId, metrics);
  const taken = new Map<string, boolean>();
  for (const [i, m] of metrics.entries()) {
    for (const n of [m.name, ...otherNamesFrom(opened[i]!.other_names)]) {
      const key = otherNameKey(n);
      taken.set(key, (taken.get(key) ?? false) || seen.has(m.id));
    }
  }
  return taken;
}

/** The words of a catalog entry that a new Metric called `metricName` may take, those left out because a Metric the
 * person sees answers to them (`leftOut`, may be named), and how many were left out because of a Metric they do not
 * see (`hidden`, only counted). A failure to read leaves every word out, counted: it fails closed. */
export async function otherNamesFromEntry(actor: Actor, metricName: string, entryWords: unknown): Promise<{ names: string[]; leftOut: string[]; hidden: number }> {
  const cleaned = cleanOtherNames(entryWords ?? [], metricName);
  if ("error" in cleaned || !cleaned.names.length) return { names: [], leftOut: [], hidden: 0 };
  let taken: Map<string, boolean>;
  try {
    taken = await takenWords(actor);
  } catch {
    return { names: [], leftOut: [], hidden: cleaned.names.length };
  }
  const names = cleaned.names.filter((n) => !taken.has(otherNameKey(n)));
  const out = cleaned.names.filter((n) => taken.has(otherNameKey(n)));
  const leftOut = out.filter((n) => taken.get(otherNameKey(n)));
  return { names, leftOut, hidden: out.length - leftOut.length };
}
