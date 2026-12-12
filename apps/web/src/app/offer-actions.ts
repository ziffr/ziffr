"use server";
// Offers (GLOSSARY: Offer, Offered Metric; spec 0088 ticket 4): thin calls into the core, which checks who may offer or withdraw
// and every id again. Making is refused while Offers are not switched on for this Installation; withdrawing always works.
import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import { offersAreOn } from "@ziffr/core/accepts-offers";
import { refuseInDemo } from "@ziffr/core/demo";
import { resumeCalculatedMetric } from "@ziffr/core/derived-metrics";
import { makeOffer as coreMakeOffer, setOfferAllowCalculations, setOfferAnonymousStanding, setOfferBeyondMembers, withdrawOffer as coreWithdrawOffer } from "@ziffr/core/offers";

/** Offers a Metric to another Workspace of the Organisation that accepts Offers. */
export async function makeOffer(metricId: number, targetWorkspaceId: string) {
  return attempt(async () => {
    const actor = await currentActor();
    // The demo's one sentence comes first, as in the other actions.
    refuseInDemo(actor, "offer-actions:makeOffer");
    if (!(await offersAreOn())) throw new Error("Offers are not available yet.");
    const made = await coreMakeOffer(actor, { metricId, targetWorkspaceId });
    revalidatePath("/metrics", "layout");
    return made;
  });
}

/** Withdraws an Offer; it stays possible when Offers are switched off, so none can be left standing. */
export async function withdrawOffer(offerId: string) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "offer-actions:withdrawOffer");
    const done = await coreWithdrawOffer(actor, offerId);
    revalidatePath("/metrics", "layout");
    return done;
  });
}

/** Switches whether people outside the target Workspace's members may see an Offer's number (View Links, Guests, Decks shared by
 * link, API and keys). The core checks who may and the ids, and records it in both Audit Logs in one step. */
export async function setOfferBeyond(offerId: string, on: boolean) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "offer-actions:setOfferBeyond");
    if (!(await offersAreOn())) throw new Error("Offers are not available yet.");
    const done = await setOfferBeyondMembers(actor, offerId, on);
    revalidatePath("/metrics", "layout");
    return done;
  });
}

/** The Metric Owner resumes a calculation that stopped when its Offer ended (spec 0104 decision 2). The core checks who and that every input is served again. */
export async function resumeCalculation(metricId: number) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "offer-actions:resumeCalculation");
    if (!(await offersAreOn())) throw new Error("Offers are not available yet.");
    const done = await resumeCalculatedMetric(actor, Number(metricId));
    revalidatePath("/metrics", "layout");
    return done;
  });
}

/** Switches "Allow use in calculated Metrics" of an Offer (spec 0104): whether the target may keep a copy of the numbers in a
 * calculation. The core checks who may, the Workspaces and the ids, and records it in the source's Audit Log in one step. */
export async function setOfferCalculations(offerId: string, on: boolean) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "offer-actions:setOfferCalculations");
    if (!(await offersAreOn())) throw new Error("Offers are not available yet.");
    const done = await setOfferAllowCalculations(actor, offerId, on);
    revalidatePath("/metrics", "layout");
    return done;
  });
}

/** Switches "May count in the fund's anonymous view" of an Offer (spec 0097 Part B): whether the target may count this Metric, never named, among
 * the peers of a view it publishes to this Workspace. The core checks who may and the ids, and records it in both Audit Logs in one step. */
export async function setOfferAnonymous(offerId: string, on: boolean) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "offer-actions:setOfferAnonymous");
    if (!(await offersAreOn())) throw new Error("Offers are not available yet.");
    const done = await setOfferAnonymousStanding(actor, offerId, on);
    revalidatePath("/metrics", "layout");
    return done;
  });
}
