"use server";
// Organisation Requests, the approver's side (GLOSSARY: Organisation Request; spec 0114): an Owner or Admin of this Workspace says yes or
// no. Thin calls into the core, which runs the invitations as the signed-in approver and checks the role again.
import { revalidatePath } from "next/cache";
import { refuseInDemo } from "@ziffr/core/demo";
import { approveRemovalRequest } from "@ziffr/core/organisation-removal";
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

/** An Owner says Remove: the person is removed and the chosen colleague takes over what they owned. */
export async function approveRemoval(id: number, successorId: string) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "organisation-requests:approveRemoval");
    await approveRemovalRequest(actor, Number(id), String(successorId));
    revalidatePath("/settings/organisation-requests");
  });
}
