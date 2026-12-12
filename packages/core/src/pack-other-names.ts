// The Other Names a Pack's author gives a Metric (#2507; GLOSSARY: Other Name, Metric Catalog, Pack): short words a
// Metric made from the entry answers to. Written for everyone by the author, so they are public text like the entry's
// description; a Workspace's own Other Names never go out in a Pack (pack-export.ts writes none).
// Security: Pack input is untrusted. The words are checked by the same rules as a person's, and a word that already
// belongs to another Metric of the Workspace (as its name or Other Name) is left out, never taken over, so Quick add
// and assistants cannot start to find the wrong Metric through a Pack.
import { createHash } from "node:crypto";
import { visibleMetricIdsStrict } from "./access";
import { inDemoVisit } from "./demo-visitor-words";
import type { Actor } from "./actor";
import { cleanOtherNames, otherNameKey, otherNamesFrom } from "./other-names";
import { db } from "./db";
import { normalizeMetric } from "./metric-row";
import { openRows, UNREADABLE_METRIC } from "./sealed-columns";
import type { Metric } from "./types";
import { PAGE_ROWS, mustRead } from "./workspace-data";
import { normaliseForIndex, workspaceCipher } from "./workspace-keys";

/** The words an entry brings, checked and cleaned as stored on the entry; throws on what a checked Pack cannot hold. */
export function packOtherNames(input: unknown, metricName: string): string[] {
  const cleaned = cleanOtherNames(input, metricName);
  if ("error" in cleaned) throw new Error(`The Starter Kit's Other Names are not allowed: ${cleaned.error}`);
  return cleaned.names;
}

// id, owner_id, slug, formula and uses_offered_inputs are what the visibility rules read; name and other_names the words.
const READ_COLUMNS = "id, workspace_id, owner_id, slug, formula, uses_offered_inputs, name, other_names";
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
  // Paged on the id after the last one read, not on a row offset: a Metric deleted between two pages would move the
  // rest up and skip one, and its word would look free.
  type Row = Metric & { other_names: string | null };
  const rows: Row[] = [];
  for (let last = 0; ; ) {
    const page = (await mustRead(db().from("metrics").select(READ_COLUMNS).eq("workspace_id", ws).gt("id", last).order("id").limit(PAGE_ROWS) as unknown as PromiseLike<{ data: Row[] | null; error: unknown }>, "The Metrics' names could not be read.")).data ?? [];
    rows.push(...page);
    if (page.length < PAGE_ROWS) break;
    last = Number(page[page.length - 1]!.id);
  }
  const opened = await openRows("metrics", ws, rows);
  // A row whose sealed words do not open (name reads as a placeholder, or Other Names come back empty) says nothing
  // about what it answers to: refuse, rather than count it as holding no word.
  // A Metric truly called "A Metric" must not look like an unreadable one, so a placeholder is checked against the
  // stored name: only a name that was sealed and does not open counts.
  const cipher = opened.some((m) => m.name === UNREADABLE_METRIC) ? await workspaceCipher(ws) : null;
  opened.forEach((m, i) => {
    const raw = rows[i]!.other_names;
    const nameLost = m.name === UNREADABLE_METRIC && cipher !== null && cipher.open({ table: "metrics", column: "name", row: m.id }, (rows[i] as unknown as { name: string }).name) === null;
    if (nameLost || (typeof raw === "string" && raw !== "" && m.other_names === null)) throw new Error("A Metric's words could not be opened.");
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
  const free = cleaned.names.filter((n) => !taken.has(otherNameKey(n)));
  // Two kits set up at the same moment cannot both take a word: the database lets one claim win (#2590). A word lost
  // there is held by a Metric about to exist, so it is only counted, never named.
  const claim = inDemoVisit(actor) ? { won: free, lost: 0 } : await claimKitWords(actor, free);
  const names = claim.won;
  // The Metric about to be made answers to its name and these words from now on (the person sees it: they make it).
  for (const n of [metricName, ...names]) taken.set(otherNameKey(n), true);
  const lostRace = new Set(free.filter((n) => !names.includes(n)));
  const out = cleaned.names.filter((n) => !names.includes(n));
  const leftOut = out.filter((n) => !lostRace.has(n) && taken.get(otherNameKey(n)));
  return { names, leftOut, hidden: out.length - leftOut.length };
}

/** How long a claim holds its word: longer than the words are kept for one request, so a read made before another Metric
 * existed cannot take its word after the claim is gone. */
const CLAIM_MS = 2 * 60_000;
// The word is folded exactly as the matcher folds it (otherNameKey: case, width forms, ligatures, joiners, final sigma), so two
// words the matcher treats as one always get one claim; folding less would let a kit slip a look-alike past the guard.
const claimKey = (cipher: Awaited<ReturnType<typeof workspaceCipher>>, word: string): string => {
  const folded = otherNameKey(word);
  return cipher.blindIndex("metrics.other_names", folded) ?? `p1.${createHash("sha256").update(`${cipher.workspaceId}\0${normaliseForIndex(folded)}`, "utf8").digest("base64url")}`;
};

/** Takes the words in the database before a Metric is made with them: of two kits set up at the same moment only one
 * gets a word, the other leaves it out. Returns the words won and how many were lost; a failure loses them all
 * (fails closed). Only a blind index of a word is written. */
export async function claimKitWords(actor: Actor, words: string[]): Promise<{ won: string[]; lost: number }> {
  if (!words.length) return { won: [], lost: 0 };
  try {
    const cipher = await workspaceCipher(actor.workspaceId);
    const ws = actor.workspaceId;
    await db().from("kit_word_claims").delete().eq("workspace_id", ws).lt("claimed_at", new Date(Date.now() - CLAIM_MS).toISOString());
    const won: string[] = [];
    for (const w of words) {
      const key = claimKey(cipher, w);
      const { data, error } = await db().from("kit_word_claims").upsert({ workspace_id: ws, word_key: key }, { onConflict: "workspace_id,word_key", ignoreDuplicates: true }).select("word_key");
      if (error) throw new Error("A word could not be claimed.");
      if (data?.length) won.push(w);
    }
    return { won, lost: words.length - won.length };
  } catch {
    return { won: [], lost: words.length };
  }
}

/** Gives claims back when the Metric they were taken for was not made, so its words are free at once. */
export async function releaseKitWords(actor: Actor, words: string[]): Promise<void> {
  if (!words.length) return;
  try {
    const cipher = await workspaceCipher(actor.workspaceId);
    await db().from("kit_word_claims").delete().eq("workspace_id", actor.workspaceId).in("word_key", words.map((w) => claimKey(cipher, w)));
  } catch { /* the claim runs out by itself within minutes */ }
}
