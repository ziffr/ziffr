"use server";
// The Workspace Export page's check step (GLOSSARY: Workspace Export): what the file would hold for what the Owner ticked.
// The ticked ids come from a browser, so the core checks their shape and matches them only against what the Owner sees; nothing here
// queries the database.
import { attempt } from "@/lib/action-result";
import { currentActor } from "@/lib/viewer";
import { cleanExportSelection, previewWorkspaceExport, SelectionProblem } from "@ziffr/core/workspace-export";

/** What the file would hold for this selection, or what the Owner can act on. Owner only (the core refuses anyone else). */
export async function checkExportSelection(selection: unknown) {
  return attempt(async () => {
    try {
      return await previewWorkspaceExport(await currentActor(), cleanExportSelection(selection));
    } catch (e) {
      if (e instanceof SelectionProblem) return { error: e.message };
      throw e;
    }
  });
}
