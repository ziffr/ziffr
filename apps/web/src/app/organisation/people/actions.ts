"use server";
// The Organisation's people (GLOSSARY: Organisation, Organisation Admin; spec 0114): thin calls into the core, which checks the
// person administers the Organisation and that the screens exist for it. The Organisation is the current Workspace's, never an id from the browser.
import { revalidatePath } from "next/cache";
import { refuseInDemo } from "@ziffr/core/demo";
import { organisationOfWorkspaceId } from "@ziffr/core/organisations";
import { appointOrganisationAdmin, stepDownOrganisationAdmin } from "@ziffr/core/organisation-people";
import { attempt } from "@/lib/action-result";
import { currentActor } from "@/lib/viewer";

/** Makes a person of the Organisation an Organisation Admin. */
export async function makeOrganisationAdmin(personId: string) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "organisation-people:makeOrganisationAdmin");
    const organisation = await organisationOfWorkspaceId(actor.workspaceId);
    await appointOrganisationAdmin({ personId: actor.personId, organisationId: organisation.id }, String(personId));
    revalidatePath("/organisation/people");
  });
}

/** The signed-in Organisation Admin steps down; the last one cannot. */
export async function stepDownAsOrganisationAdmin() {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "organisation-people:stepDownAsOrganisationAdmin");
    const organisation = await organisationOfWorkspaceId(actor.workspaceId);
    await stepDownOrganisationAdmin({ personId: actor.personId, organisationId: organisation.id });
    revalidatePath("/organisation/people");
  });
}
