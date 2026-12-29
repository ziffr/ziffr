"use server";
// Paste values (spec 0026; GLOSSARY: Observation, Import): the preview and the recording of a paste from a
// spreadsheet, as thin calls into the core, which reads the text again and checks every value for the signed-in
// person. The browser sends only the text and the person's choices, never values it read itself.
import { revalidatePath } from "next/cache";
import { attempt } from "@/lib/action-result";
import { currentActor } from "@/lib/viewer";
import { inDemoVisit } from "@/lib/demo-visit-action";
import { demoPasteText } from "@ziffr/core/demo-text";
import { pasteReasons, previewValues as corePreviewValues, type PasteInput } from "@ziffr/core/paste-values";
import { sendPaste, type PasteCreate } from "@ziffr/core/paste-create";
import { pasteTemplate, type PasteTemplateInput } from "@ziffr/core/paste-template";

/** What each value of a paste would do, without recording anything. */
export async function previewPaste(input: PasteInput) {
  return attempt(async () => corePreviewValues(await currentActor(), input));
}

/** Records the paste's values that were not left out, each with the outcome it gets now, after creating the new
 * numbers the person ticked (none in the demo, which the core refuses). */
export async function recordPaste(input: PasteInput & { create?: PasteCreate[] }) {
  // A visitor's pasted cells go through the text rules line by line, at most 100 values (the core counts them), first (spec 0051).
  // Charged by the values it really holds once the core has read it (not by its lines: cells may be tab- or comma-separated).
  return attempt(() => inDemoVisit("paste-actions:recordPaste", async (visiting, charge) => {
    const r = await sendPaste(await currentActor(), visiting && typeof input?.text === "string" ? { ...input, text: demoPasteText(input.text) } : input, undefined, visiting ? { chargeValues: charge } : {});
    revalidatePath("/", "layout");
    return r;
  }));
}

/** A template file to fill in and paste back: the person's own Metrics by slug and the periods they wait for. Records nothing. */
export async function pasteTemplateFile(input: PasteTemplateInput) {
  return attempt(async () => pasteTemplate(await currentActor(), { kind: input?.kind, metricId: input?.metricId ?? null, period: input?.period ?? null, periods: input?.periods ?? null }));
}

/** Why the Metrics the typed text matches cannot be pasted into, for those the person sees. Reads only. */
export async function pasteReasonsFor(query: string) {
  return attempt(async () => pasteReasons(await currentActor(), query));
}
