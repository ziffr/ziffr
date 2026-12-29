// Erase for good of a Value Note (GLOSSARY: Value Note, Snapshot, View Link) reaches the copies that kept its words: a Goal tile's note extract
// is stored with a Snapshot and with a frozen View Link as they were, with the note's id beside it (`CanvasData.goals`). The one thing that
// changes a stored copy afterwards is this: the words of that note, and only those, are emptied. Step, label, figures and period stay.
// The data of both kinds of copy is sealed as one text (spec 0028), so each candidate is opened, changed and sealed again for its own row.
import { db } from "./db";
import { openFrozenData, sealFrozenData } from "./sealed-words";
import { forgetWorkspaceKey, workspaceCipher, type WorkspaceCipher } from "./workspace-keys";
import type { CanvasData } from "./types";

const PAGE = 20;

type Kept = { data?: unknown };

/** The kept copy with the words of this note emptied, or null where it holds none of them. */
function emptied<T extends Kept>(kept: T, metricId: number, noteId: number): T | null {
  const data = kept.data as CanvasData | undefined;
  if (!data) return null;
  let next = data;
  const entry = data.goals?.[metricId];
  if (entry?.noteId === noteId) {
    const rest = { ...entry };
    delete rest.noteId;
    next = { ...next, goals: { ...next.goals, [metricId]: { ...rest, note: null } } };
  }
  const periods = data.notes?.[metricId];
  if (periods && Object.values(periods).some((rows) => rows.some((n) => n.id === noteId))) {
    next = { ...next, notes: { ...next.notes, [metricId]: Object.fromEntries(Object.entries(periods).map(([p, rows]) => [p, rows.filter((n) => n.id !== noteId)])) } };
  }
  return next === data ? null : { ...kept, data: next };
}

type Kind = "dashboard_snapshots" | "view_links";
type Stored = { id: number; frozen: Kept };
const ATTEMPTS = 4;
// The most note ids one request names.
const PER_REQUEST = 100;
const INCOMPLETE = "The note's words could not be deleted from every copy.";

/** Empties the note's words in one stored copy, read again and retried (a few times) when the row changed meanwhile or the database refused
 * a seal older than the row's (the cached keys were behind the job that moved it to a newer key version: they are dropped and loaded anew).
 * Throws when it cannot be done: never a silent miss. Returns whether the copy held the words. */
async function scrubRow(ws: string, held: { cipher: WorkspaceCipher }, kind: Kind, first: Stored, metricId: number, noteId: number, deadline?: number): Promise<boolean> {
  let row: Stored | null = first;
  for (let attempt = 0; attempt < ATTEMPTS && row; attempt++) {
    if (deadline !== undefined && Date.now() > deadline) throw new Error(INCOMPLETE);
    let opened = openFrozenData(held.cipher, kind, row.id, row.frozen);
    if (!opened && attempt === 0) {
      // A row sealed under a key version this process has not loaded yet reads as missing: look once with fresh keys before leaving it.
      forgetWorkspaceKey(ws);
      held.cipher = await workspaceCipher(ws);
      opened = openFrozenData(held.cipher, kind, row.id, row.frozen);
    }
    // A copy that cannot be opened (key missing, an old version, changed) is not a clean one: the words may be in it, so the erase stays unfinished.
    if (!opened) throw new Error(INCOMPLETE);
    const scrubbed = emptied(opened, metricId, noteId);
    if (!scrubbed) return false;
    // A stored copy never changes except through seal_json, which allows only the data to be sealed anew or, in plain data, a Goal entry's words
    // to go (the frozen-part triggers). It writes only if the row still holds what was read.
    const written = await db().rpc("seal_json", { p_workspace: ws, p_table: kind, p_column: "frozen", p_id: row.id, p_was: row.frozen, p_new: sealFrozenData(held.cipher, kind, row.id, scrubbed) });
    if (!written.error && written.data === true) return true;
    if (written.error) { forgetWorkspaceKey(ws); held.cipher = await workspaceCipher(ws); }
    const again = await db().from(kind).select("id, frozen").eq("workspace_id", ws).eq("id", row.id).maybeSingle();
    if (again.error) throw new Error(INCOMPLETE);
    const next = again.data as unknown as Stored | null;
    row = next?.frozen ? next : null; // gone or emptied meanwhile: nothing left to scrub
    if (!row) return false;
  }
  throw new Error(INCOMPLETE);
}

/** Empties the words of one Value Note from every stored copy of this Workspace: Snapshots (also deleted and draft ones; a deck's Snapshot Part
 * draws from its Snapshot and holds none of its own) and frozen View Links (also revoked or expired). Called by erase for good, after the note
 * itself is emptied. Returns how many copies were changed. Only when every copy was reached is the note's pending mark (`scrub_pending_at`)
 * cleared, so a failed run is finished by the next call or the job (`finishPendingGoalScrubs`). */
export async function scrubGoalWords(workspaceId: string, metricId: number, noteId: number, deadline?: number): Promise<number> {
  const held = { cipher: await workspaceCipher(workspaceId) };
  let changed = 0;
  for (const kind of ["dashboard_snapshots", "view_links"] as const) {
    let last = 0;
    for (;;) {
      const base = db().from(kind).select("id, frozen").eq("workspace_id", workspaceId).not("frozen", "is", null).gt("id", last).order("id").limit(PAGE);
      const { data, error } = await (kind === "view_links" ? base.contains("metric_ids", [metricId]) : base.filter("frozen->metricIds", "cs", JSON.stringify([metricId])));
      if (error) throw new Error(INCOMPLETE);
      const rows = (data ?? []) as unknown as Stored[];
      for (const row of rows) {
        last = row.id;
        // Past the deadline it stops with the mark still set: the next run goes on (a copy already emptied is found clean then).
        if (deadline !== undefined && Date.now() > deadline) throw new Error(INCOMPLETE);
        if (await scrubRow(workspaceId, held, kind, row, metricId, noteId, deadline)) changed++;
      }
      if (rows.length < PAGE) break;
    }
  }
  for (const column of ["id", "note_id"]) {
    const { error } = await db().from("value_notes").update({ scrub_pending_at: null }).eq("workspace_id", workspaceId).eq(column, noteId);
    if (error) throw new Error(INCOMPLETE);
  }
  return changed;
}

/** The scrubs an erase for good left unfinished (a failure, a restart), finished: for the key job and any scheduler to call. Returns how many
 * notes were finished and how many failed again. A failed note is moved to the back of the queue (its mark gets the time of the failure), so notes
 * that never finish cannot starve newer ones; it stays marked and is tried again later. With `seconds` the run stops cleanly when the time is up,
 * leaving the marks of what it did not reach. */
export async function finishPendingGoalScrubs(limit = 20, opts: { seconds?: number } = {}): Promise<{ finished: number; failed: number }> {
  const deadline = opts.seconds === undefined ? undefined : Date.now() + opts.seconds * 1000;
  const { data, error } = await db().from("value_notes").select("id, workspace_id, metric_id").not("scrub_pending_at", "is", null).is("note_id", null).order("scrub_pending_at").limit(limit);
  if (error) throw new Error(INCOMPLETE);
  let finished = 0, failed = 0;
  for (const n of data ?? []) {
    if (deadline !== undefined && Date.now() > deadline) break;
    try { await scrubGoalWords(n.workspace_id as string, Number(n.metric_id), Number(n.id), deadline); finished++; } catch {
      // A note that ran out of time is not a failure and keeps its place; any other failure goes to the back.
      if (deadline !== undefined && Date.now() > deadline) break;
      failed++;
      await db().from("value_notes").update({ scrub_pending_at: new Date().toISOString() }).eq("workspace_id", n.workspace_id as string).eq("id", n.id as number).not("scrub_pending_at", "is", null);
    }
  }
  return { finished, failed };
}

/** Run after a copy (Snapshot, frozen View Link) is written: a note erased for good between reading its words and writing the copy would
 * otherwise live on in it, because the erase scrubbed before the copy existed. The erase marks the note first and scrubs after, so either this
 * sees the mark and scrubs, or the erase's scrub sees the written copy: no ordering keeps the words. */
export async function scrubErasedGoalWords(workspaceId: string, kept: Pick<CanvasData, "goals" | "notes">, copy?: { table: Kind; id: number }): Promise<void> {
  try {
    await scrubErased(workspaceId, kept);
  } catch (e) {
    // The copy just written may hold the words of an erased note, and nothing else knows of it yet (no audit line, no link given out): it is
    // taken away again, so that asking again makes a clean one. If even that fails the error is the one of the scrub, and the copy is found by the
    // note's pending mark (its scrub is run again by the job).
    if (copy) await db().from(copy.table).delete().eq("id", copy.id).eq("workspace_id", workspaceId);
    throw e;
  }
}

async function scrubErased(workspaceId: string, { goals, notes }: Pick<CanvasData, "goals" | "notes">): Promise<void> {
  const held = [
    ...Object.entries(goals ?? {}).flatMap(([metricId, g]) => (g.note && typeof g.noteId === "number" ? [[Number(metricId), g.noteId] as const] : [])),
    ...Object.entries(notes ?? {}).flatMap(([metricId, periods]) => Object.values(periods).flat().map((n) => [Number(metricId), n.id] as const)),
  ];
  if (!held.length) return;
  // In chunks: the ids travel in the request's address, which has a limit, and a copy may keep many notes.
  const erased = new Set<number>();
  for (let from = 0; from < held.length; from += PER_REQUEST) {
    const { data, error } = await db().from("value_notes").select("id, erased_at").eq("workspace_id", workspaceId).in("id", held.slice(from, from + PER_REQUEST).map(([, id]) => id));
    if (error) throw new Error("The note's words could not be checked.");
    for (const r of data ?? []) if (r.erased_at) erased.add(r.id as number);
  }
  for (const [metricId, id] of held) if (erased.has(id)) await scrubGoalWords(workspaceId, metricId, id);
}
