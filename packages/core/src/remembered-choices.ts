// Remembered Choices (spec 0077, "Capture"; GLOSSARY: Remembered Choice): the Metric a person said their words meant,
// when a captured message fitted several. The capture operation (capture.ts) writes and uses them; the person sees and
// removes their own. A choice never gives a right to send: capture applies one only among the Metrics the person
// submits to at that moment.
// Visibility: every read and delete is by Workspace and the acting person, so nobody else's choice is ever returned,
// whatever their Workspace Role, and a Metric the person no longer submits to is not named. The words are the person's
// own, sealed with the Workspace Key; their number and length are bounded.
import { createHash, randomUUID } from "node:crypto";
import { db } from "./db";
import { Forbidden, type Actor } from "./actor";
import { openRows, sealRow } from "./sealed-columns";
import { namesOfSubmittedMetrics } from "./submitted-names";
import { normaliseForIndex, workspaceCipher } from "./workspace-keys";

/** The most choices kept for one person in one Workspace; the oldest goes first. */
export const REMEMBERED_CHOICES = 100;
/** The most characters of words a choice is remembered for. */
export const REMEMBERED_WORDS_CHARS = 100;

const PURPOSE = "remembered_choices.words";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One choice, for the person who made it. `metric` is null while they do not submit to it. */
export type RememberedChoice = { id: string; words: string; metric: { slug: string; name: string } | null };

/** A choice belongs to a signed-in or proven person, never to a key. */
function own(actor: Actor): string {
  if (actor.key || !actor.personId) throw new Forbidden();
  return actor.personId;
}

/** What words are stored and found by: `current` is written, `all` is every index they may have under the key versions
 * still held, and the plain one of a Workspace that does not seal yet. */
async function indexesOf(ws: string, words: string): Promise<{ current: string; all: string[] }> {
  const cipher = await workspaceCipher(ws);
  const plain = `p1.${createHash("sha256").update(`${ws.toLowerCase()}\0${PURPOSE}\0${normaliseForIndex(words)}`, "utf8").digest("hex")}`;
  return { current: cipher.blindIndex(PURPOSE, words) ?? plain, all: [...cipher.blindIndexes(PURPOSE, words), plain] };
}

/** The acting person's choices in this Workspace, the latest first. */
export async function listRememberedChoices(actor: Actor): Promise<RememberedChoice[]> {
  const person = own(actor);
  const ws = actor.workspaceId;
  const { data, error } = await db().from("remembered_choices").select("id, words, metric_id").eq("workspace_id", ws).eq("person_id", person)
    .order("chosen_at", { ascending: false }).limit(REMEMBERED_CHOICES);
  if (error) throw new Error("Your remembered choices could not be read.");
  if (!data?.length) return [];
  const [rows, submitted] = await Promise.all([openRows("remembered_choices", ws, data as Record<string, unknown>[]), namesOfSubmittedMetrics(actor)]);
  // Words that do not open are left out: they can be shown to no one, and never as ciphertext.
  return rows.filter((r) => typeof r.words === "string" && r.words !== "").map((r) => {
    const metric = submitted.find((m) => m.metricId === Number(r.metric_id));
    return { id: String(r.id), words: String(r.words), metric: metric ? { slug: metric.slug, name: metric.name } : null };
  });
}

/** Forgets one of the acting person's choices. An id that is not theirs here changes nothing and says nothing. */
export async function removeRememberedChoice(actor: Actor, id: string): Promise<void> {
  const person = own(actor);
  if (typeof id !== "string" || !UUID.test(id)) return;
  const { error } = await db().from("remembered_choices").delete().eq("id", id).eq("workspace_id", actor.workspaceId).eq("person_id", person);
  if (error) throw new Error("The choice could not be removed. Try again in a moment.");
}

/** The Metric the acting person chose before for these words, or null. The caller applies it only to a Metric the
 * person submits to now. */
export async function rememberedMetric(actor: Actor, words: string): Promise<number | null> {
  const person = own(actor);
  if (!words || words.length > REMEMBERED_WORDS_CHARS) return null;
  const { all } = await indexesOf(actor.workspaceId, words);
  const { data, error } = await db().from("remembered_choices").select("metric_id").eq("workspace_id", actor.workspaceId).eq("person_id", person)
    .in("words_index", all).order("chosen_at", { ascending: false }).limit(1);
  if (error) throw new Error("Your remembered choices could not be read.");
  return data?.length ? Number(data[0].metric_id) : null;
}

/** Remembers which Metric the acting person's words meant, in place of any earlier choice for them. Nothing is kept
 * for a Metric they do not submit to, whoever calls. */
export async function rememberChoice(actor: Actor, words: string, metricId: number): Promise<void> {
  const person = own(actor);
  const ws = actor.workspaceId;
  if (!words || words.length > REMEMBERED_WORDS_CHARS) return;
  if (!(await namesOfSubmittedMetrics(actor)).some((m) => m.metricId === metricId)) return;
  const failed = () => new Error("The choice could not be remembered.");
  const { current, all } = await indexesOf(ws, words);
  const gone = await db().from("remembered_choices").delete().eq("workspace_id", ws).eq("person_id", person).in("words_index", all);
  if (gone.error) throw failed();
  const row = await sealRow("remembered_choices", ws, { id: randomUUID(), workspace_id: ws, person_id: person, metric_id: metricId, words });
  const added = await db().from("remembered_choices").insert({ ...row, words_index: current });
  if (added.error) throw failed();
  const over = await db().from("remembered_choices").select("id").eq("workspace_id", ws).eq("person_id", person)
    .order("chosen_at", { ascending: false }).order("id").range(REMEMBERED_CHOICES, REMEMBERED_CHOICES + 99);
  if (over.error) throw failed();
  if (!over.data?.length) return;
  const pruned = await db().from("remembered_choices").delete().eq("workspace_id", ws).eq("person_id", person).in("id", over.data.map((r) => r.id as string));
  if (pruned.error) throw failed();
}
