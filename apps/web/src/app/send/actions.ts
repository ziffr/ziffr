"use server";
// The server actions of "Send a value", the home page's way into Quick add (spec 0077 part 2; GLOSSARY: Quick add, Kept
// Message, Remembered Choice). Each calls only the core, as the current person.
// Security: every argument is untrusted. The core bounds the message, checks the pick, and finds a Kept Message or a
// Remembered Choice only among the person's own; a Kept Message is finished through finishKeptMessage alone.
import { revalidatePath } from "next/cache";
import { captureValue } from "@ziffr/core/capture";
import { finishKeptMessage } from "@ziffr/core/kept-message-finish";
import { discardKeptMessage, listKeptMessages } from "@ziffr/core/kept-messages";
import { quickAnswers, quickPickFrom, type QuickAnswer } from "@ziffr/core/quick-add-home";
import { removeRememberedChoice } from "@ziffr/core/remembered-choices";
import { attempt } from "@/lib/action-result";
import type { ActionError } from "@/lib/action-error";
import { currentActor } from "@/lib/viewer";

/** What became of a message: one answer per value, and the id of the Kept Message that holds it, if it waits as one. */
export type Sent = { answers: QuickAnswer[]; keptId: string | null };

/** Sends what the person wrote, or their choice for one value of it while the message is not kept. */
export async function sendQuickValue(message: string, choice?: unknown): Promise<Sent | ActionError> {
  return attempt(async () => {
    const actor = await currentActor();
    const text = String(message ?? "");
    if (!text.trim()) throw new Error("Write a Metric's name and a value.");
    const pick = quickPickFrom(choice);
    const { parts } = await captureValue(actor, { message: text, source: "web_form", pick });
    revalidatePath("/", "layout");
    const kept = (await listKeptMessages(actor)).find((k) => k.message === text);
    return { answers: await quickAnswers(actor, parts, pick), keptId: kept?.id ?? null };
  });
}

/** Sends one of the person's Kept Messages again, with their choice for one value of it if they made one. */
export async function finishKept(id: string, choice?: unknown): Promise<Sent | ActionError> {
  return attempt(async () => {
    const actor = await currentActor();
    const pick = quickPickFrom(choice);
    const { parts } = await finishKeptMessage(actor, String(id), { source: "web_form", pick });
    revalidatePath("/", "layout");
    const kept = (await listKeptMessages(actor)).find((k) => k.id === String(id));
    return { answers: await quickAnswers(actor, parts, pick), keptId: kept?.id ?? null };
  });
}

/** Removes one of the person's Kept Messages. */
export async function discardKept(id: string): Promise<{ ok: true } | ActionError> {
  return attempt(async () => {
    await discardKeptMessage(await currentActor(), String(id));
    revalidatePath("/send");
    return { ok: true as const };
  });
}

/** Removes one of the person's Remembered Choices, so that Ziffr asks again. */
export async function forgetChoice(id: string): Promise<{ ok: true } | ActionError> {
  return attempt(async () => {
    await removeRememberedChoice(await currentActor(), String(id));
    revalidatePath("/send");
    return { ok: true as const };
  });
}
