"use server";
// The blocked person asks the Organisation's Admins to look again (GLOSSARY: Organisation Block; spec 0114). The person is the
// signed-in one; the core refuses anyone who is not blocked there and anyone asking twice in a day.
import { askAdminsToLookAgain } from "@ziffr/core/organisation-block";
import { attempt } from "@/lib/action-result";
import { viewerId } from "@/lib/viewer";

/** Sends the Admins one message that the signed-in person asks them to look again. */
export async function askToLookAgain(organisationId: string) {
  return attempt(async () => {
    await askAdminsToLookAgain({ personId: await viewerId() }, String(organisationId));
  });
}
