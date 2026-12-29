"use server";
// Server actions of Kit offers (GLOSSARY: Kit Offer). Each only calls the core, which checks who asks and every id and
// file again.
import { revalidatePath } from "next/cache";
import { connectKitFlow, planKitConnect } from "@ziffr/core/kit-connect";
import { downloadFlow } from "@ziffr/core/kit-flows";
import { acceptKitOffer, declineKitOffer, previewKitOffer } from "@ziffr/core/kit-offers";
import type { SolutionChoices } from "@ziffr/core/solutions";
import { attempt } from "@/lib/action-result";
import { AUTOMATION_URL, AUTOMATION_WEBHOOK_URL, N8N_REACHES_ZIFFR } from "@/lib/automation";
import { SITE_URL } from "@/lib/sign-in";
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
/** What "Connect n8n" asks before the click; nothing is made. */
export async function planConnect(offerId: string, file: string) {
  return attempt(async () => {
    const plan = await planKitConnect(await currentActor(), String(offerId), String(file));
    // The plan is refused to anyone but an Owner or Admin, so only they learn where the bundled Automation answers.
    return { ...plan, n8nAddress: plan.webhook === "sends" && AUTOMATION_URL ? AUTOMATION_WEBHOOK_URL : "" };
  });
}
/** Makes the Feed and key, or the Webhook, and the filled flow. Key and secret are in this answer only, never in the flow. */
export async function connectFlow(input: { offerId: string; file: string; metrics: Record<string, number>; feedName: string; n8nAddress: string; webhookId: string }) {
  return attempt(async () => {
    // Without ZIFFR_SITE_URL the address would be this computer's: a file for another machine would send its key there.
    if (!process.env.ZIFFR_SITE_URL && process.env.NODE_ENV === "production") throw new Error("Set ZIFFR_SITE_URL (this Ziffr's public address) first.");
    const done = await connectKitFlow(await currentActor(), SITE_URL, {
      offerId: String(input?.offerId), file: String(input?.file), feedName: String(input?.feedName ?? ""), n8nAddress: String(input?.n8nAddress ?? "").slice(0, 2000), webhookId: String(input?.webhookId ?? ""),
      metrics: Object.fromEntries(Object.entries(input?.metrics ?? {}).slice(0, 20).map(([k, v]) => [k, Number(v)])),
    }, N8N_REACHES_ZIFFR);
    revalidatePath("/", "layout");
    return done;
  });
}
