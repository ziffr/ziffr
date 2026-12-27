"use server";
// Server actions of Kit offers (GLOSSARY: Kit Offer). Each only calls the core, which checks who asks and every id and
// file again.
import { revalidatePath } from "next/cache";
import { downloadFlow } from "@ziffr/core/kit-flows";
import { acceptKitOffer, declineKitOffer, previewKitOffer } from "@ziffr/core/kit-offers";
import type { SolutionChoices } from "@ziffr/core/solutions";
import { attempt } from "@/lib/action-result";
import { currentActor } from "@/lib/viewer";

/** What accepting an offer would do; nothing is written. */
export async function previewOffer(id: string) { return attempt(async () => previewKitOffer(await currentActor(), id)); }
/** Installs or updates what an offer brings, after its confirmations. */
export async function acceptOffer(id: string, confirmed: { unsigned: boolean; assistantTexts: boolean; terms?: string; flows?: boolean } & Pick<SolutionChoices, "people" | "lines" | "shares" | "templates">) {
  return attempt(async () => {
    const done = await acceptKitOffer(await currentActor(), id, { unsigned: confirmed?.unsigned === true, assistantTexts: confirmed?.assistantTexts === true, flows: confirmed?.flows === true, terms: confirmed?.terms, people: confirmed?.people, lines: confirmed?.lines, shares: confirmed?.shares, templates: confirmed?.templates });
    revalidatePath("/", "layout");
    return done;
  });
}
/** Declines an offer. */
export async function declineOffer(id: string) {
  return attempt(async () => {
    await declineKitOffer(await currentActor(), id);
    revalidatePath("/kit-offers");
  });
}
/** One accepted flow's file, for the person to import into n8n. */
export async function downloadKitFlow(offerId: string, file: string) { return attempt(async () => downloadFlow(await currentActor(), offerId, file)); }
