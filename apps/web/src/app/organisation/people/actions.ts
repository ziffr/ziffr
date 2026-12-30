"use server";
// The Organisation's people (GLOSSARY: Organisation, Organisation Admin; spec 0114): thin calls into the core, which checks the
// person administers the Organisation and that the screens exist for it. The Organisation is the current Workspace's, never an id from the browser.
import { revalidatePath } from "next/cache";
import { refuseInDemo } from "@ziffr/core/demo";
import { organisationOfWorkspaceId } from "@ziffr/core/organisations";
import { blockPerson, unblockDeletedAccount, unblockPerson } from "@ziffr/core/organisation-block";
import { requestRemoval } from "@ziffr/core/organisation-removal";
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

/** Pauses the person's access to every Workspace of the Organisation, with an optional note the Owners read. */
export async function blockOrganisationPerson(personId: string, note: string) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "organisation-people:blockOrganisationPerson");
    const organisation = await organisationOfWorkspaceId(actor.workspaceId);
    await blockPerson({ personId: actor.personId, organisationId: organisation.id }, String(personId), String(note ?? ""));
    revalidatePath("/organisation/people");
  });
}

/** Lifts the block; refused with no room in the Allowance. */
export async function unblockOrganisationPerson(personId: string) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "organisation-people:unblockOrganisationPerson");
    const organisation = await organisationOfWorkspaceId(actor.workspaceId);
    await unblockPerson({ personId: actor.personId, organisationId: organisation.id }, String(personId));
    revalidatePath("/organisation/people");
  });
}

/** Lifts a block kept from a deleted account. */
export async function unblockDeletedOrganisationAccount(blockId: string) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "organisation-people:unblockDeletedOrganisationAccount");
    const organisation = await organisationOfWorkspaceId(actor.workspaceId);
    await unblockDeletedAccount({ personId: actor.personId, organisationId: organisation.id }, String(blockId));
    revalidatePath("/organisation/people");
  });
}

/** Asks the Owners to remove a person from some Workspaces, or removes them at once ("remove now"); the Owners are told either way. */
export async function fileRemovalRequest(personId: string, workspaceIds: string[], removeNow: boolean) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "organisation-people:fileRemovalRequest");
    const organisation = await organisationOfWorkspaceId(actor.workspaceId);
    const ids = Array.isArray(workspaceIds) ? workspaceIds.slice(0, 100).map(String) : [];
    const done = await requestRemoval({ personId: actor.personId, organisationId: organisation.id }, { personId: String(personId), workspaces: ids, removeNow: removeNow === true });
    revalidatePath("/organisation/people");
    revalidatePath("/organisation/requests");
    return done;
  });
}
