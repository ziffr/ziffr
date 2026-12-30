"use server";
// Answering a Workspace Transfer (GLOSSARY: Workspace Transfer, Organisation Admin; spec 0114): thin calls into the core, which checks
// the person administers the Organisation and that the offer is addressed to them. The Organisation is the current Workspace's.
import { revalidatePath } from "next/cache";
import { refuseInDemo } from "@ziffr/core/demo";
import { organisationOfWorkspaceId } from "@ziffr/core/organisations";
import { acceptWorkspaceTransfer, declineWorkspaceTransfer } from "@ziffr/core/workspace-transfer";
import { attempt } from "@/lib/action-result";
import { currentActor } from "@/lib/viewer";

/** Takes the offered Workspace into this Organisation. */
export async function acceptTransfer(id: string) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "organisation/moves/actions:acceptTransfer");
    const organisation = await organisationOfWorkspaceId(actor.workspaceId);
    await acceptWorkspaceTransfer({ personId: actor.personId, organisationId: organisation.id }, String(id).slice(0, 64));
    revalidatePath("/", "layout");
  });
}

/** Turns the offer down. */
export async function declineTransfer(id: string) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "organisation/moves/actions:declineTransfer");
    const organisation = await organisationOfWorkspaceId(actor.workspaceId);
    await declineWorkspaceTransfer({ personId: actor.personId, organisationId: organisation.id }, String(id).slice(0, 64));
    revalidatePath("/organisation/moves");
  });
}
