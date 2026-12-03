"use server";
// Billing in Workspace settings (spec 0081, GLOSSARY: Billing Owner, Owner): thin calls into the core, which checks again
// that the person is a signed-in Owner and that billing only moves by consent. The demo refuses every write. Ids come
// from a browser, so their shape is checked here before the core is asked.
import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import { Refused } from "@ziffr/core/actor";
import { refuseInDemo } from "@ziffr/core/demo";
import { acceptBilling, cancelBillingOffer, declineBilling, offerBilling } from "@ziffr/core/billing-owner";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const refresh = () => revalidatePath("/settings/workspace");

/** Offers billing to another Owner of this Workspace; they must accept. */
export async function offerBillingTo(personId: string) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor);
    const to = typeof personId === "string" ? personId.trim() : "";
    if (!UUID.test(to)) throw new Refused("Choose an Owner.");
    await offerBilling(actor, to);
    refresh();
  });
}

/** Takes billing over when the Workspace has none: an offer to yourself, which you accept in the same step. Both steps are
 * your own consent; the core refuses the offer while another Owner is the Billing Owner. */
export async function takeOverBilling() {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor);
    await offerBilling(actor, actor.personId);
    await acceptBilling(actor);
    refresh();
  });
}

/** Accepts billing offered to you. */
export async function acceptBillingOffer() {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor);
    await acceptBilling(actor);
    refresh();
  });
}

/** Declines billing offered to you. */
export async function declineBillingOffer() {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor);
    await declineBilling(actor);
    refresh();
  });
}

/** Withdraws an open offer. */
export async function withdrawBillingOffer() {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor);
    await cancelBillingOffer(actor);
    refresh();
  });
}
