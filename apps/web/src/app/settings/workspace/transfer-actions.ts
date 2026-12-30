"use server";
// Offering the Workspace to another Organisation and taking the offer back (GLOSSARY: Workspace Transfer; spec 0114): thin calls into
// the core, which checks that a signed-in Owner asks and that the screens are on. The Workspace is the current one, never from the browser.
import { revalidatePath } from "next/cache";
import { refuseInDemo } from "@ziffr/core/demo";
import { offerWorkspaceTransfer, withdrawWorkspaceTransfer } from "@ziffr/core/workspace-transfer";
import { attempt } from "@/lib/action-result";
import { currentActor } from "@/lib/viewer";

/** Offers this Workspace to the Organisation that this address administers; the answer is the same whether or not it does. */
export async function offerTransfer(email: string) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "settings/workspace/transfer-actions:offerTransfer");
    await offerWorkspaceTransfer(actor, { email: String(email ?? "").slice(0, 320) });
    revalidatePath("/settings/workspace");
  });
}

/** Takes the waiting offer back. */
export async function withdrawTransfer() {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "settings/workspace/transfer-actions:withdrawTransfer");
    await withdrawWorkspaceTransfer(actor);
    revalidatePath("/settings/workspace");
  });
}
