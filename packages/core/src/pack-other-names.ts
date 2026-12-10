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
import { openRows, UNREADABLE_METRIC } from "./sealed-columns";
import type { Metric } from "./types";
import { allRows, mustRead } from "./workspace-data";

/** The words an entry brings, checked and cleaned as stored on the entry; throws on what a checked Pack cannot hold. */
export function packOtherNames(input: unknown, metricName: string): string[] {
  const cleaned = cleanOtherNames(input, metricName);
  if ("error" in cleaned) throw new Error(`The Pack's Other Names are not allowed: ${cleaned.error}`);
  return cleaned.names;
}

type Seen = Map<string, boolean>;
/** The words read for one actor (one request), so a Set up of many Metrics reads the Workspace once, not once each. Kept
 * for a short time only, and grown by the words each new Metric takes, so two entries of one Pack cannot share a word. */
const READ_FOR = new WeakMap<Actor, { at: number; words: Promise<Seen> }>();
const KEEP_MS = 30_000;

/** Every name and Other Name the Metrics of a Workspace answer to, folded as the matcher folds them, with whether the
 * acting person sees the Metric that holds it. ALL Metrics block a word (nothing is ever shadowed); only the seen ones
 * may be named to the person, so a left-out word never confirms that a hidden Metric answers to it. Read strictly and
 * page by page, only the columns needed: a failed read, a missed page or a name that does not open would make a word
 * look free, so each throws and the caller leaves every word out (fails closed). */
async function readTakenWords(actor: Actor): Promise<Seen> {
  const ws = actor.workspaceId;
  // id, owner_id, slug, formula and uses_offered_inputs are what the visibility rules read; name and other_names the words.
  const rows = await allRows<Metric & { other_names: string | null }>((from, to) => mustRead(db().from("metrics").select("id, workspace_id, owner_id, slug, formula, uses_offered_inputs, name, other_names").eq("workspace_id", ws).order("id").range(from, to) as unknown as PromiseLike<{ data: (Metric & { other_names: string | null })[] | null; error: unknown }>, "The Metrics' names could not be read."));
  const opened = await openRows("metrics", ws, rows);
  // A row whose sealed words do not open (name reads as a placeholder, or Other Names come back empty) says nothing
  // about what it answers to: refuse, rather than count it as holding no word.
  opened.forEach((m, i) => {
    const raw = rows[i]!.other_names;
    if (m.name === UNREADABLE_METRIC || (typeof raw === "string" && raw !== "" && m.other_names === null)) throw new Error("A Metric's words could not be opened.");
  });
  // normalizeMetric drops other_names (they never go to links or Snapshots), so the words are kept from the opened rows.
  const metrics = opened.map(normalizeMetric);
  const seen = await visibleMetricIdsStrict(ws, actor.personId, metrics);
  const taken: Seen = new Map();
  for (const [i, m] of metrics.entries()) {
    for (const n of [m.name, ...otherNamesFrom(opened[i]!.other_names)]) {
      const key = otherNameKey(n);
      taken.set(key, (taken.get(key) ?? false) || seen.has(m.id));
    }
  }
  return taken;
}

function takenWords(actor: Actor): Promise<Seen> {
  const now = Date.now();
  const kept = READ_FOR.get(actor);
  if (kept && now - kept.at < KEEP_MS) return kept.words;
  const words = readTakenWords(actor);
  READ_FOR.set(actor, { at: now, words });
  // A failed read is not kept: the next ask reads again.
  words.catch(() => READ_FOR.delete(actor));
  return words;
}

/** The words of a catalog entry that a new Metric called `metricName` may take, those left out because a Metric the
 * person sees answers to them (`leftOut`, may be named), and how many were left out because of a Metric they do not
 * see (`hidden`, only counted). A failure to read leaves every word out, counted: it fails closed. */
export async function otherNamesFromEntry(actor: Actor, metricName: string, entryWords: unknown): Promise<{ names: string[]; leftOut: string[]; hidden: number }> {
  const cleaned = cleanOtherNames(entryWords ?? [], metricName);
  if ("error" in cleaned || !cleaned.names.length) return { names: [], leftOut: [], hidden: 0 };
  let taken: Seen;
  try {
    taken = await takenWords(actor);
  } catch {
    return { names: [], leftOut: [], hidden: cleaned.names.length };
  }
  const names = cleaned.names.filter((n) => !taken.has(otherNameKey(n)));
  // The Metric about to be made answers to its name and these words from now on (the person sees it: they make it).
  for (const n of [metricName, ...names]) taken.set(otherNameKey(n), true);
  const wasTaken = new Set(cleaned.names.filter((n) => !names.includes(n)));
  const out = cleaned.names.filter((n) => wasTaken.has(n));
  const leftOut = out.filter((n) => taken.get(otherNameKey(n)));
  return { names, leftOut, hidden: out.length - leftOut.length };
}
