"use server";
// The blocked person asks the Organisation's Admins to look again (GLOSSARY: Organisation Block; spec 0114). The person is the
// signed-in one; the core refuses anyone who is not blocked there and anyone asking twice in a day.
import { revalidatePath } from "next/cache";
import * as accountDeletion from "@ziffr/core/account-deletion";
import { Forbidden } from "@ziffr/core/actor";
import { DEMO_WORKSPACE_ID } from "@ziffr/core/team";
import { refuseInDemo } from "@ziffr/core/demo";
import { askAdminsToLookAgain } from "@ziffr/core/organisation-block";
import { attempt } from "@/lib/action-result";
import { isDemo } from "@/lib/auth";
import { viewerId } from "@/lib/viewer";
import { pausedPerson } from "./account";

/** Sends the Admins one message that the signed-in person asks them to look again. */
export async function askToLookAgain(organisationId: string) {
  return attempt(async () => {
    refuseInDemo({ workspaceId: (await isDemo()) ? DEMO_WORKSPACE_ID : "" }, "paused:askToLookAgain");
    await askAdminsToLookAgain({ personId: await viewerId() }, String(organisationId));
  });
}

async function self(action: string) {
  refuseInDemo({ workspaceId: (await isDemo()) ? DEMO_WORKSPACE_ID : "" }, `paused:${action}`);
  const actor = await pausedPerson();
  if (!actor) throw new Forbidden("Open your settings to delete your account.");
  return actor;
}

/** Emails the paused person a code to confirm that their account should be deleted. */
export async function sendDeletionCode() {
  return attempt(async () => { await accountDeletion.requestAccountDeletion(await self("sendDeletionCode")); });
}

/** Confirms the deletion with the emailed code; the core decides the way and the day. */
export async function confirmDeletion(code: string) {
  return attempt(async () => {
    const done = await accountDeletion.confirmAccountDeletion(await self("confirmDeletion"), String(code ?? "").slice(0, 16));
    revalidatePath("/paused", "layout");
    return done;
  });
}

/** Ends a deletion of the paused person's account that is waiting. */
export async function keepPausedAccount() {
  return attempt(async () => {
    await accountDeletion.keepMyAccount(await self("keepPausedAccount"));
    revalidatePath("/paused", "layout");
  });
}
