// The action of "Connect your Google Sheet" and "Connect your Excel workbook" (spec 0145; GLOSSARY: Feed, Feed Key,
// Automation Template): it only calls the core, which checks who asks and what was typed. Never in the demo.
"use server";

import { revalidatePath } from "next/cache";
import { Forbidden, Refused } from "@ziffr/core/actor";
import { connectSheet } from "@ziffr/core/sheet-connect";
import { attempt } from "@/lib/action-result";
import { isDemo } from "@/lib/auth";
import { AUTOMATION_WEBHOOK_URL, N8N_REACHES_ZIFFR } from "@/lib/automation";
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

/** Saves the clicked numbers and answers the filled n8n workflow. The file holds a new Feed Key, so it goes only to the
 * Owner or Admin who asked and is kept nowhere. */
export async function downloadWorkflow(workspaceId: string, tool: "google" | "excel", install: number | null, numbers: unknown, link: unknown) {
  return attempt(async () => {
    const file = await connectSheet(await drawnFor(workspaceId), tool === "excel" ? "excel" : "google", typeof install === "number" ? install : null, numbers, link, SITE_URL, N8N_REACHES_ZIFFR, AUTOMATION_WEBHOOK_URL);
    revalidatePath("/connect-google-sheet");
    revalidatePath("/connect-excel");
    return file;
  });
}
