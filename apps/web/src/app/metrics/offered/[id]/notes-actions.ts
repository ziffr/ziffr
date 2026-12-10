"use server";
// Server actions of the notes card on an Offered Metric's page (GLOSSARY: Value Note, Thread, Offered Metric; spec 0100, issue #2524).
// Each one only calls the core, which checks that this person reads the Metric now and writes only in this Workspace.
import { revalidatePath } from "next/cache";
import { attempt } from "@/lib/action-result";
import { currentActor } from "@/lib/viewer";
import * as notes from "@ziffr/core/offered-notes";

const done = () => revalidatePath("/metrics/offered/[id]", "page");

/** Writes a Value Note on a period. */
export async function addNote(id: number, period: string, words: string) {
  return attempt(async () => { await notes.addOfferedNote(await currentActor(), id, period, words); done(); });
}

/** Starts a Thread, optionally about a period. */
export async function startThread(id: number, words: string, period?: string) {
  return attempt(async () => { await notes.startOfferedThread(await currentActor(), id, words, period); done(); });
}

/** Replies in a Thread. */
export async function replyThread(id: number, threadId: number, words: string) {
  return attempt(async () => { await notes.replyOfferedThread(await currentActor(), id, threadId, words); done(); });
}

/** Deletes a note, a Thread or a reply. */
export async function deleteNote(id: number, entryId: number) {
  return attempt(async () => { await notes.deleteOfferedNote(await currentActor(), id, entryId); done(); });
}
