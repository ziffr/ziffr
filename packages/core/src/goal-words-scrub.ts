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
  const { noteId: _gone, ...rest } = entry;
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
        const { error: failed } = await db().from(kind).update({ frozen: sealFrozenData(cipher, kind, row.id, scrubbed) }).eq("id", row.id).eq("workspace_id", workspaceId);
        if (failed) throw new Error("The note's words could not be deleted from every copy.");
        changed++;
      }
      if (rows.length < PAGE) break;
    }
  }
  return changed;
}
