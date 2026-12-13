"use server";
// Organisation Requests, the approver's side (GLOSSARY: Organisation Request; spec 0114): an Owner or Admin of this Workspace says yes or
// no. Thin calls into the core, which runs the invitations as the signed-in approver and checks the role again.
import { revalidatePath } from "next/cache";
import { refuseInDemo } from "@ziffr/core/demo";
import { setAddWithoutAsking } from "@ziffr/core/organisation-auto-approval";
import { approveOrganisationRequest, declineOrganisationRequest } from "@ziffr/core/organisation-requests";
import { attempt } from "@/lib/action-result";
import { currentActor } from "@/lib/viewer";

/** Says yes: the invitations are made by the signed-in approver, under the usual rules. */
export async function approveRequest(id: number) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "organisation-requests:approveRequest");
    const done = await approveOrganisationRequest(actor, Number(id));
    revalidatePath("/settings/organisation-requests");
    return done;
  });
}

/** Says no: nothing is sent. */
export async function declineRequest(id: number) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "organisation-requests:declineRequest");
    await declineOrganisationRequest(actor, Number(id));
    revalidatePath("/settings/organisation-requests");
  });
}

/** An Owner switches "Organisation Admins may add people here without asking" on or off; the core checks the role again. */
export async function setAddWithoutAskingSwitch(on: boolean) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "organisation-requests:setAddWithoutAskingSwitch");
    await setAddWithoutAsking(actor, on === true);
    revalidatePath("/settings/organisation-requests");
  });
}
