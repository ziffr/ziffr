// The actions of "Connect your Google Sheet" and "Connect your Excel workbook" (spec 0145; GLOSSARY: Feed, Feed Key,
// Automation Template): each only calls the core, which checks who asks and what was typed. Never in the demo.
"use server";

import { revalidatePath } from "next/cache";
import { Forbidden, Refused } from "@ziffr/core/actor";
import { createSheetKey, excelWorkflow, saveSheetNumbers } from "@ziffr/core/sheet-connect";
import { attempt } from "@/lib/action-result";
import { isDemo } from "@/lib/auth";
import { AUTOMATION_URL, AUTOMATION_WEBHOOK_URL, N8N_REACHES_ZIFFR } from "@/lib/automation";
import { SITE_URL } from "@/lib/sign-in";
import { currentActor } from "@/lib/viewer";

// Only while the person still looks at the Workspace the page was drawn for: a tab left open while another switched
// Workspaces must not write into the other one. The id is only compared, never used to pick a Workspace.
const drawnFor = async (workspaceId: string) => {
  if (await isDemo()) throw new Forbidden("The demo cannot be changed.");
  const current = await currentActor();
  if (current.workspaceId !== workspaceId) throw new Refused("You switched Workspaces in another tab. Reload this page.");
  return current;
};

/** Step 1: saves the ticked numbers and where they stand. */
export async function saveNumbers(workspaceId: string, tool: "google" | "excel", install: number | null, numbers: unknown) {
  return attempt(async () => {
    await saveSheetNumbers(await drawnFor(workspaceId), tool === "excel" ? "excel" : "google", typeof install === "number" ? install : null, numbers);
    revalidatePath("/connect-google-sheet");
    revalidatePath("/connect-excel");
  });
}

/** A new Feed Key for the Google Sheet, answered once to the person who asked and kept nowhere else. */
export async function newSheetKey(workspaceId: string) {
  return attempt(async () => ({ secret: await createSheetKey(await drawnFor(workspaceId)) }));
}

/** The filled n8n workflow for the Excel workbook. Only an Owner or Admin gets this far; the address is the
 * Installation's own setting. */
export async function downloadExcelWorkflow(workspaceId: string) {
  return attempt(async () => {
    const r = await excelWorkflow(await drawnFor(workspaceId), SITE_URL, N8N_REACHES_ZIFFR, AUTOMATION_WEBHOOK_URL);
    return { ...r, automationUrl: AUTOMATION_URL };
  });
}
