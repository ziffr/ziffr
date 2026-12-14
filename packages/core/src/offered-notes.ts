// Value Notes and Threads on an Offered Metric (GLOSSARY: Value Note, Thread, Offered Metric, Offer; spec 0100, issue #2524).
//
// The words a member of the TARGET Workspace writes about a number another Workspace offers it. They belong to the target alone:
//   - Stored in `offered_notes` with the target's Workspace id and the source Metric's id as a plain number (no foreign key), so no
//     read, deletion or Owner of the source ever reaches them. Nothing is written in a row of the source.
//   - Read and written only by a person for themselves (not a Guest, not an Access Key or its creator) who reads the Offered Metric
//     NOW as `member` (`readOfferedMetrics`): a live Offer to this Workspace, the target accepting, the maker standing behind it.
//     Every refusal is the same `null` / "Not available", naming no Workspace and no Metric. After the Offer ends the rows stay and
//     are hidden; a new Offer of the same Metric shows them again.
//   - Never part of what an Offer carries: `beyond` reads, View Links, keys, sent Decks, Snapshots, exports, templates and Packs
//     never import this module (a guard test lists who may).
//   - Corrections stay out: a note changes no number. Words only.
import { Forbidden, Refused, type Actor } from "./actor";
import { offersAreOn } from "./accepts-offers";
import { db } from "./db";
import { peopleFor } from "./access";
import { readOfferedMetrics } from "./offered-metrics";

/** Most characters of one note, question or reply. */
export const OFFERED_NOTE_MAX = 2000;
/** Most entries one Workspace keeps about one Offered Metric: a note or Thread beyond it is refused. */
export const OFFERED_NOTES_PER_METRIC = 300;

/** Said for every refusal: no Workspace, Metric or Offer is named. */
export const OFFERED_NOTES_UNAVAILABLE = "Not available.";
const READ_FAILED = "The notes could not be read. Try again in a moment.";
const NOT_SAVED = "It could not be saved.";

/** One entry as a reader sees it. */
export type OfferedNoteEntry = { id: number; words: string; author: string; at: string; mine: boolean; mayDelete: boolean };
/** A Value Note on a period. */
export type OfferedValueNote = OfferedNoteEntry & { period: string };
/** A Thread on the Metric: its first words and the replies in order. */
export type OfferedThread = OfferedNoteEntry & { period: string | null; replies: OfferedNoteEntry[] };
/** What a member reads about one Offered Metric. */
export type OfferedNotes = { notes: OfferedValueNote[]; threads: OfferedThread[] };

type Row = { id: number; kind: string; period_start: string | null; parent_id: number | null; words: string; author_id: string; created_at: string };

/** Whether this person may use notes on this Metric now: a non-Guest person for themselves who reads it as `member`. Never throws. */
async function mayUse(actor: Actor, id: unknown): Promise<{ id: number; periods: Set<string> } | null> {
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) return null;
  if (actor.key !== undefined || actor.viaKey !== undefined || actor.role === "guest") return null;
  try {
    if (!(await offersAreOn())) return null;
    const read = (await readOfferedMetrics(actor, [id], "member"))[id];
    return read ? { id, periods: new Set(read.series.map((p) => p.period)) } : null;
  } catch {
    return null;
  }
}

/** The words, trimmed and within the limit; refused when empty or too long. */
function cleanWords(words: unknown): string {
  if (typeof words !== "string") throw new Refused("Write some words first.");
  const w = words.trim();
  if (!w) throw new Refused("Write some words first.");
  if (w.length > OFFERED_NOTE_MAX) throw new Refused(`Keep it to ${OFFERED_NOTE_MAX} characters.`);
  return w;
}

/** The notes and Threads of this Offered Metric for a member of the target, or null for every refusal (one answer). */
export async function offeredNotes(actor: Actor, id: unknown): Promise<OfferedNotes | null> {
  const use = await mayUse(actor, id);
  if (!use) return null;
  const { data, error } = await db().from("offered_notes").select("id, kind, period_start, parent_id, words, author_id, created_at").eq("workspace_id", actor.workspaceId).eq("source_metric_id", use.id).order("id").limit(OFFERED_NOTES_PER_METRIC + 1);
  if (error) { console.error("Offered notes: the read failed"); throw new Error(READ_FAILED); }
  const rows = (data ?? []) as Row[];
  // Names of this Workspace's own people only: authors are members of the target (a person who left reads "Someone").
  const names = new Map((await peopleFor(actor)).map((p) => [p.id, p.name]));
  const mayManage = actor.role === "owner" || actor.role === "admin";
  const entry = (r: Row): OfferedNoteEntry => ({ id: r.id, words: r.words, author: names.get(r.author_id) ?? "Someone", at: r.created_at, mine: r.author_id === actor.personId, mayDelete: mayManage || r.author_id === actor.personId });
  const replies = new Map<number, OfferedNoteEntry[]>();
  for (const r of rows) if (r.kind === "reply" && r.parent_id !== null) replies.set(r.parent_id, [...(replies.get(r.parent_id) ?? []), entry(r)]);
  return {
    notes: rows.filter((r) => r.kind === "note" && r.period_start).map((r) => ({ ...entry(r), period: r.period_start! })).reverse(),
    threads: rows.filter((r) => r.kind === "thread").map((r) => ({ ...entry(r), period: r.period_start, replies: replies.get(r.id) ?? [] })).reverse(),
  };
}

/** Counts this Workspace's entries about the Metric; refuses when full. */
async function assertRoom(actor: Actor, id: number): Promise<void> {
  const { count, error } = await db().from("offered_notes").select("id", { count: "exact", head: true }).eq("workspace_id", actor.workspaceId).eq("source_metric_id", id);
  if (error) throw new Error(NOT_SAVED);
  if ((count ?? 0) >= OFFERED_NOTES_PER_METRIC) throw new Refused("This number has as many notes as it can keep. Delete some first.");
}

async function insert(actor: Actor, id: number, row: Record<string, unknown>): Promise<number> {
  await assertRoom(actor, id);
  const { data, error } = await db().from("offered_notes").insert({ workspace_id: actor.workspaceId, source_metric_id: id, author_id: actor.personId, ...row }).select("id").single();
  if (error || !data) { console.error("Offered notes: the write failed"); throw new Error(NOT_SAVED); }
  return Number(data.id);
}

/** Writes a Value Note on one final period of an Offered Metric. The period must be one the Offer carries. */
export async function addOfferedNote(actor: Actor, id: unknown, period: unknown, words: unknown): Promise<number> {
  const use = await mayUse(actor, id);
  if (!use) throw new Forbidden(OFFERED_NOTES_UNAVAILABLE);
  const text = cleanWords(words);
  const p = typeof period === "string" && /^\d{4}-\d{2}-\d{2}$/.test(period) ? period : null;
  if (!p || !use.periods.has(p)) throw new Refused("Pick one of the periods shown.");
  return insert(actor, use.id, { kind: "note", period_start: p, words: text });
}

/** Starts a Thread (a question for the other members of this Workspace) on an Offered Metric, optionally about one period. */
export async function startOfferedThread(actor: Actor, id: unknown, words: unknown, period?: unknown): Promise<number> {
  const use = await mayUse(actor, id);
  if (!use) throw new Forbidden(OFFERED_NOTES_UNAVAILABLE);
  const text = cleanWords(words);
  const p = typeof period === "string" && period ? period : null;
  if (p !== null && !use.periods.has(p)) throw new Refused("Pick one of the periods shown.");
  return insert(actor, use.id, { kind: "thread", period_start: p, words: text });
}

/** Replies in a Thread of this Workspace on this Metric. */
export async function replyOfferedThread(actor: Actor, id: unknown, threadId: unknown, words: unknown): Promise<number> {
  const use = await mayUse(actor, id);
  if (!use) throw new Forbidden(OFFERED_NOTES_UNAVAILABLE);
  const text = cleanWords(words);
  if (typeof threadId !== "number" || !Number.isSafeInteger(threadId) || threadId <= 0) throw new Forbidden(OFFERED_NOTES_UNAVAILABLE);
  const { data } = await db().from("offered_notes").select("id").eq("id", threadId).eq("workspace_id", actor.workspaceId).eq("source_metric_id", use.id).eq("kind", "thread").maybeSingle();
  if (!data) throw new Forbidden(OFFERED_NOTES_UNAVAILABLE);
  return insert(actor, use.id, { kind: "reply", parent_id: threadId, words: text });
}

/** Deletes a note, a Thread with its replies or one reply: its author, or an Owner or Admin of this Workspace. */
export async function deleteOfferedNote(actor: Actor, id: unknown, entryId: unknown): Promise<void> {
  const use = await mayUse(actor, id);
  if (!use || typeof entryId !== "number" || !Number.isSafeInteger(entryId) || entryId <= 0) throw new Forbidden(OFFERED_NOTES_UNAVAILABLE);
  const { data } = await db().from("offered_notes").select("id, author_id").eq("id", entryId).eq("workspace_id", actor.workspaceId).eq("source_metric_id", use.id).maybeSingle();
  if (!data || (data.author_id !== actor.personId && actor.role !== "owner" && actor.role !== "admin")) throw new Forbidden(OFFERED_NOTES_UNAVAILABLE);
  const { error } = await db().from("offered_notes").delete().eq("id", entryId).eq("workspace_id", actor.workspaceId);
  if (error) throw new Error(NOT_SAVED);
}
