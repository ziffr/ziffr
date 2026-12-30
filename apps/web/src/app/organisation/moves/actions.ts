"use server";
// Answering a Workspace Transfer (GLOSSARY: Workspace Transfer, Organisation Admin; spec 0114): thin calls into the core, which checks
// the person administers the Organisation and that the offer is addressed to them. The Organisation is the one the screen named, sent
// back with the answer: the current Workspace may have changed in another tab since, and the core checks the person administers it.
import { revalidatePath } from "next/cache";
import { refuseInDemo } from "@ziffr/core/demo";
import { acceptWorkspaceTransfer, declineWorkspaceTransfer } from "@ziffr/core/workspace-transfer";
import { attempt } from "@/lib/action-result";
import { currentActor } from "@/lib/viewer";

/** Takes the offered Workspace into the Organisation the screen named. */
export async function acceptTransfer(id: string, organisationId: string) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "organisation/moves/actions:acceptTransfer");
    await acceptWorkspaceTransfer({ personId: actor.personId, organisationId: String(organisationId).slice(0, 64) }, String(id).slice(0, 64));
    revalidatePath("/", "layout");
  });
}

/** Turns the offer down. */
export async function declineTransfer(id: string, organisationId: string) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "organisation/moves/actions:declineTransfer");
    await declineWorkspaceTransfer({ personId: actor.personId, organisationId: String(organisationId).slice(0, 64) }, String(id).slice(0, 64));
    revalidatePath("/organisation/moves");
  });
}
