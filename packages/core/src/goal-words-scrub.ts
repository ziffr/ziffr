// Erase for good of a Value Note (GLOSSARY: Value Note, Snapshot, View Link) reaches the copies that kept its words: a Goal tile's note extract
// is stored with a Snapshot and with a frozen View Link as they were, with the note's id beside it (`CanvasData.goals`). The one thing that
// changes a stored copy afterwards is this: the words of that note, and only those, are emptied. Step, label, figures and period stay.
// The data of both kinds of copy is sealed as one text (spec 0028), so each candidate is opened, changed and sealed again for its own row.
import { db } from "./db";
import { openFrozenData, sealFrozenData } from "./sealed-words";
import { workspaceCipher } from "./workspace-keys";
import type { CanvasData } from "./types";

const PAGE = 20;

type Kept = { data?: unknown };

/** The kept copy with the words of this note emptied, or null where it holds none of them. */
function emptied<T extends Kept>(kept: T, metricId: number, noteId: number): T | null {
  const data = kept.data as CanvasData | undefined;
  const entry = data?.goals?.[metricId];
  if (!data || !entry || entry.noteId !== noteId) return null;
  const rest = { ...entry };
  delete rest.noteId;
  return { ...kept, data: { ...data, goals: { ...data.goals, [metricId]: { ...rest, note: null } } } };
}

/** Empties the words of one Value Note from every stored copy of this Workspace: Snapshots (also deleted and draft ones; a deck's Snapshot Part
 * draws from its Snapshot and holds none of its own) and frozen View Links (also revoked or expired). Called by erase for good, after the note
 * itself is emptied. Returns how many copies were changed. */
export async function scrubGoalWords(workspaceId: string, metricId: number, noteId: number): Promise<number> {
  const cipher = await workspaceCipher(workspaceId);
  let changed = 0;
  for (const kind of ["dashboard_snapshots", "view_links"] as const) {
    let last = 0;
    for (;;) {
      const base = db().from(kind).select("id, frozen").eq("workspace_id", workspaceId).not("frozen", "is", null).gt("id", last).order("id").limit(PAGE);
      const { data, error } = await (kind === "view_links" ? base.contains("metric_ids", [metricId]) : base.filter("frozen->metricIds", "cs", JSON.stringify([metricId])));
      if (error) throw new Error("The note's words could not be deleted from every copy.");
      const rows = (data ?? []) as unknown as { id: number; frozen: Kept }[];
      for (const row of rows) {
        last = row.id;
        const opened = openFrozenData(cipher, kind, row.id, row.frozen);
        const scrubbed = opened && emptied(opened, metricId, noteId);
        if (!scrubbed) continue;
        // A stored copy never changes except through seal_json, which allows only the data to be sealed anew (the frozen-part triggers); the words
        // are emptied inside that sealed text. It writes only if the row still holds what was read, so a row changed meanwhile is read again.
        const written = await db().rpc("seal_json", { p_workspace: workspaceId, p_table: kind, p_column: "frozen", p_id: row.id, p_was: row.frozen, p_new: sealFrozenData(cipher, kind, row.id, scrubbed) });
        if (written.error || written.data !== true) throw new Error("The note's words could not be deleted from every copy.");
        changed++;
      }
      if (rows.length < PAGE) break;
    }
  }
  return changed;
}

/** Run after a copy (Snapshot, frozen View Link) is written: a note erased for good between reading its words and writing the copy would
 * otherwise live on in it, because the erase scrubbed before the copy existed. The erase marks the note first and scrubs after, so either this
 * sees the mark and scrubs, or the erase's scrub sees the written copy: no ordering keeps the words. */
export async function scrubErasedGoalWords(workspaceId: string, goals: CanvasData["goals"] | undefined): Promise<void> {
  const kept = Object.entries(goals ?? {}).filter(([, g]) => g.note && typeof g.noteId === "number");
  if (!kept.length) return;
  const { data, error } = await db().from("value_notes").select("id, erased_at").eq("workspace_id", workspaceId).in("id", kept.map(([, g]) => g.noteId as number));
  if (error) throw new Error("The note's words could not be checked.");
  const erased = new Set((data ?? []).filter((r) => r.erased_at).map((r) => r.id as number));
  for (const [metricId, g] of kept) if (erased.has(g.noteId as number)) await scrubGoalWords(workspaceId, Number(metricId), g.noteId as number);
}
