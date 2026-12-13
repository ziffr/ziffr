"use server";
// The blocked person asks the Organisation's Admins to look again (GLOSSARY: Organisation Block; spec 0114). The person is the
// signed-in one; the core refuses anyone who is not blocked there and anyone asking twice in a day.
import { DEMO_WORKSPACE_ID } from "@ziffr/core/team";
import { refuseInDemo } from "@ziffr/core/demo";
import { askAdminsToLookAgain } from "@ziffr/core/organisation-block";
import { attempt } from "@/lib/action-result";
import { isDemo } from "@/lib/auth";
import { viewerId } from "@/lib/viewer";

/** Sends the Admins one message that the signed-in person asks them to look again. */
export async function askToLookAgain(organisationId: string) {
  return attempt(async () => {
    refuseInDemo({ workspaceId: (await isDemo()) ? DEMO_WORKSPACE_ID : "" }, "paused:askToLookAgain");
    await askAdminsToLookAgain({ personId: await viewerId() }, String(organisationId));
  });
}
