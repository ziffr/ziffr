"use server";
// Server actions of the Inbox (spec 0129; GLOSSARY: Inbox, Practice Workspace): thin wrappers over the core, which checks that the
// Workspace is a Practice Workspace and that the person is the one it was made for. Nothing here reaches a real address.
import { revalidatePath } from "next/cache";
import { markInboxRead as markRead, replyInInbox as reply, sendInboxChat as chat } from "@ziffr/core/practice-inbox";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";

/** Answers an email of the Inbox; what Ziffr says back comes into the thread. */
export async function replyInInbox(deliveryId: number, text: string) {
  return attempt(async () => { const done = await reply(await currentActor(), deliveryId, text); revalidatePath("/inbox"); return done; });
}

/** Writes to Ziffr in the chat of the Inbox; the answer comes into the chat. */
export async function sendInboxChat(text: string) {
  return attempt(async () => { await chat(await currentActor(), text); revalidatePath("/inbox"); return { ok: true as const }; });
}

/** Marks one thread of the Inbox read. */
export async function markInboxRead(threadKey: string) {
  return attempt(async () => { await markRead(await currentActor(), threadKey); revalidatePath("/inbox"); return { ok: true as const }; });
}
