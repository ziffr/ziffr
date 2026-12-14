"use server";
// Organisation Requests, the Admin's side (GLOSSARY: Organisation Request, Organisation Admin; spec 0114): thin calls into the core,
// which checks the person administers the Organisation and that the screens exist for it. The Organisation is the current Workspace's,
// never an id from the browser; the addresses are split here and every shape is checked again in the core.
import { revalidatePath } from "next/cache";
import { refuseInDemo } from "@ziffr/core/demo";
import { organisationOfWorkspaceId } from "@ziffr/core/organisations";
import { requestAddPeople, withdrawOrganisationRequest } from "@ziffr/core/organisation-requests";
import { attempt } from "@/lib/action-result";
import { currentActor } from "@/lib/viewer";

/** Files a request to add people (addresses split on commas, spaces and lines) to one Workspace. */
export async function fileAddRequest(addresses: string, workspaceId: string, role: string) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "organisation-requests:fileAddRequest");
    const organisation = await organisationOfWorkspaceId(actor.workspaceId);
    const emails = String(addresses ?? "").slice(0, 5000).split(/[\s,;]+/).filter(Boolean);
    const result = await requestAddPeople({ personId: actor.personId, organisationId: organisation.id }, { emails, workspace: String(workspaceId), role: String(role) });
    revalidatePath("/organisation/requests");
    return { state: result.state };
  });
}

/** Takes a waiting request back. */
export async function withdrawRequest(id: number) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "organisation-requests:withdrawRequest");
    const organisation = await organisationOfWorkspaceId(actor.workspaceId);
    await withdrawOrganisationRequest({ personId: actor.personId, organisationId: organisation.id }, Number(id));
    revalidatePath("/organisation/requests");
  });
}
