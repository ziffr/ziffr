"use server";
// Feed Proposals (spec 0142; GLOSSARY: Feed Proposal): the proposer confirms, declines or asks for a new code, with their
// own sign-in, through the core. currentActor is the signed-in person, never a key; the core refuses a key anyway.
import { revalidatePath } from "next/cache";
import { confirmFeedProposal, declineFeedProposal, newFeedProposalCode } from "@ziffr/core/feed-proposals";
import { attempt } from "@/lib/action-result";
import { sessionSignedInAt } from "@/lib/sign-in-time";
import { currentActor } from "@/lib/viewer";

/** Confirms the proposal as the page showed it (`seen`), and answers the one-time code to this browser only. */
export async function confirmFeed(id: number, seen: string) {
  return attempt(async () => {
    const code = await confirmFeedProposal(await currentActor(), Number(id), { seen: typeof seen === "string" ? seen : "", signedInAt: await sessionSignedInAt() });
    revalidatePath("/", "layout");
    return code;
  });
}

/** A new one-time code for a confirmed proposal; the old one stops working. */
export async function newFeedCode(id: number) {
  return attempt(async () => newFeedProposalCode(await currentActor(), Number(id), { signedInAt: await sessionSignedInAt() }));
}

/** Declines the proposal; nothing was made. */
export async function declineFeed(id: number) {
  return attempt(async () => {
    await declineFeedProposal(await currentActor(), Number(id));
    revalidatePath("/", "layout");
    return { declined: true };
  });
}
