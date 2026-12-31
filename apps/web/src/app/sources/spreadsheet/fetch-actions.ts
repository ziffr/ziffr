// The actions of fetching a Spreadsheet Source's file by itself (GLOSSARY: Spreadsheet Source; spec 0147): they only
// call the core, which checks that the Source is the person's own and checks the pasted link. Never in the demo.
"use server";

import { revalidatePath } from "next/cache";
import { Forbidden, Refused } from "@ziffr/core/actor";
import { revokeSpreadsheetKey } from "@ziffr/core/spreadsheet-sources";
import { spreadsheetWorkflow } from "@ziffr/core/spreadsheet-workflow";
import { attempt } from "@/lib/action-result";
import { isDemo } from "@/lib/auth";
import { N8N_REACHES_ZIFFR } from "@/lib/automation";
import { currentActor } from "@/lib/viewer";

// Only while the person still looks at the Workspace the page was drawn for. The id is only compared, never used to
// pick a Workspace.
const drawnFor = async (workspaceId: string) => {
  if (await isDemo()) throw new Forbidden("The demo cannot be changed.");
  const current = await currentActor();
  if (current.workspaceId !== workspaceId) throw new Refused("You switched Workspaces in another tab. Reload this page.");
  return current;
};

/** Answers the ready n8n workflow. It holds a new key, so it goes only to the person who asked and is kept nowhere. */
export async function downloadFetchWorkflow(workspaceId: string, sourceId: number, place: unknown, link: unknown) {
  return attempt(async () => {
    const file = await spreadsheetWorkflow(await drawnFor(workspaceId), sourceId, place, link, N8N_REACHES_ZIFFR);
    revalidatePath("/sources/spreadsheet", "layout");
    return file;
  });
}

/** Ends the Source's key: the workflow that holds it stops being taken. */
export async function cancelFetchKey(workspaceId: string, sourceId: number) {
  return attempt(async () => {
    await revokeSpreadsheetKey(await drawnFor(workspaceId), sourceId);
    revalidatePath("/sources/spreadsheet", "layout");
    return { ok: true as const };
  });
}
