"use server";
// Deck Mails (GLOSSARY: Deck Mail, Approved Address): the person sends or declines what an assistant prepared, and removes
// approved addresses, with their own sign-in, through the core. Never reachable with a key: currentActor is the signed-in
// person, and the core refuses a key anyway.
import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import { deckMailFile } from "@/lib/api-decks";
import { declineDeckMail, removeApprovedAddress, sendDeckMail } from "@ziffr/core/deck-mails";

/** The person's press of Send. `approve` is the tick: a spoken yes is enough for that address from then on. */
export async function pressSend(id: number, approve: boolean) {
  return attempt(async () => {
    const done = await sendDeckMail(await currentActor(), Number(id), { approve: approve === true }, deckMailFile);
    revalidatePath("/", "layout");
    return { message: `Sent to ${done.recipient}. A mail to you says what went out.` };
  });
}

/** Declines a prepared mail; nothing was sent. */
export async function declineMail(id: number) {
  return attempt(async () => {
    await declineDeckMail(await currentActor(), Number(id));
    revalidatePath("/", "layout");
    return { message: "Declined. Nothing was sent." };
  });
}

/** Removes an approved address: a spoken yes is no longer enough for it. */
export async function removeAddress(id: number) {
  return attempt(async () => {
    await removeApprovedAddress(await currentActor(), Number(id));
    revalidatePath("/settings/assistants");
    return { message: "Removed." };
  });
}
