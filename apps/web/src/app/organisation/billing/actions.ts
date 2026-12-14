"use server";
// Handing over billing by consent (GLOSSARY: Billing Owner, Organisation, Organisation Admin; spec 0114a, ticket A4): thin calls into
// the core, which checks everything against the database. They act as the signed-in person only (never a Stand-in's Actor, never a
// key). The answer is ok, not_eligible (the person named cannot take billing) or one plain "not allowed" for everything else, so it
// never tells an unknown, a malformed, an implicit or someone else's Organisation apart, nor who holds which role.
import { revalidatePath } from "next/cache";
import { Forbidden, Refused } from "@ziffr/core/actor";
import { refuseInDemo } from "@ziffr/core/demo";
import { organisationOfWorkspaceId } from "@ziffr/core/organisations";
import { acceptOrganisationBilling, declineOrganisationBilling, offerOrganisationBilling, withdrawOrganisationBillingOffer } from "@ziffr/core/organisation-billing";
import { attempt } from "@/lib/action-result";
import { isDemo } from "@/lib/auth";
import { currentWorkspaceId, DEMO_WORKSPACE_ID, viewerId } from "@/lib/viewer";

/** What the browser learns: it worked, the person named cannot take billing, or nothing more than "not allowed". */
export type BillingAnswer = { ok: true } | { ok: false; reason: "not_eligible" | "not_allowed" };
const OK: BillingAnswer = { ok: true };
const NOT_ALLOWED: BillingAnswer = { ok: false, reason: "not_allowed" };
const NOT_ELIGIBLE: BillingAnswer = { ok: false, reason: "not_eligible" };

// The demo refuses first; then the signed-in person (never a Stand-in's) acts. Any refusal of the core is the one plain answer.
async function asSignedInPerson(operation: string, work: (personId: string) => Promise<BillingAnswer>): Promise<BillingAnswer> {
  if (await isDemo()) refuseInDemo({ workspaceId: DEMO_WORKSPACE_ID }, operation);
  const personId = await viewerId();
  try {
    return await work(personId);
  } catch (e) {
    if (e instanceof Forbidden || e instanceof Refused) return NOT_ALLOWED;
    throw e;
  }
}

/** The holder offers billing to a person of the Organisation of the Workspace being looked at (never an id from the browser for the Organisation). */
export async function offerBilling(toPersonId: string) {
  return attempt(async () => asSignedInPerson("organisation-billing:offerBilling", async (personId) => {
    const organisation = await organisationOfWorkspaceId(await currentWorkspaceId());
    try {
      await offerOrganisationBilling({ personId }, organisation.id, String(toPersonId));
    } catch (e) {
      // Only the person named being unable to take it is told apart; the core words for that start the same way every time.
      if (e instanceof Refused && /^(Billing goes to|That person was not found)/.test(e.message)) return NOT_ELIGIBLE;
      throw e;
    }
    revalidatePath("/organisation/billing");
    return OK;
  }));
}

/** The holder withdraws the open offer. */
export async function withdrawBillingOffer() {
  return attempt(async () => asSignedInPerson("organisation-billing:withdrawBillingOffer", async (personId) => {
    const organisation = await organisationOfWorkspaceId(await currentWorkspaceId());
    await withdrawOrganisationBillingOffer({ personId }, organisation.id);
    revalidatePath("/organisation/billing");
    return OK;
  }));
}

/** The person offered takes billing over. The Organisation comes from their own offer on Home, and the core checks it is theirs. */
export async function acceptBillingOffer(organisationId: string) {
  return attempt(async () => asSignedInPerson("organisation-billing:acceptBillingOffer", async (personId) => {
    await acceptOrganisationBilling({ personId }, String(organisationId));
    revalidatePath("/");
    revalidatePath("/organisation/billing");
    return OK;
  }));
}

/** The person offered says no; the holder stays. */
export async function declineBillingOffer(organisationId: string) {
  return attempt(async () => asSignedInPerson("organisation-billing:declineBillingOffer", async (personId) => {
    await declineOrganisationBilling({ personId }, String(organisationId));
    revalidatePath("/");
    revalidatePath("/organisation/billing");
    return OK;
  }));
}
