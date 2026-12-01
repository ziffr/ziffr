// Finishing a Kept Message (spec 0077, "Capture"; GLOSSARY: Kept Message): its sender sends the kept words again,
// usually with the choice that was missing. It goes through the capture operation from the start, so what the sender may
// send to now, and every rule of any other value, decides; being kept gives no right to record anything.
// Visibility: only the sender's own message is found (kept-messages.ts); nobody else can finish it.
import type { Actor } from "./actor";
import { captureValue, type Captured, type CaptureInput } from "./capture";
import { claimKeptMessage, releaseKeptMessage } from "./kept-messages";
import { submissionEffects, type SubmissionEffects } from "./submissions";

/** How the sender finishes it: the way they do so now (not the way the message came), and their choice. */
export type FinishInput = Pick<CaptureInput, "source" | "sender" | "pick">;

/** Captures one of the acting person's Kept Messages again. Without a pick the whole message is read, which is refused
 * once one of its values was sent; a pick for a value that was sent is refused too. What became of the Kept Message
 * (gone, or still waiting) is in listKeptMessages. Throws where they have no such message. */
export async function finishKeptMessage(actor: Actor, id: string, input: FinishInput, effects: SubmissionEffects = submissionEffects): Promise<Captured> {
  const kept = await claimKeptMessage(actor, id);
  if (kept === null) throw new Error("That message is no longer kept.");
  if (kept === "busy") throw new Error("That message is being sent. Try again in a moment.");
  try {
    const { source, sender, pick } = input;
    if (kept.done.length) {
      if (pick === undefined || pick === null) throw new Error("Part of this message was sent. Choose which value is still to be sent.");
      if (kept.done.includes(pick.part ?? 0)) throw new Error("That value was sent already.");
    }
    return await captureValue(actor, { message: kept.message, source, sender, pick }, effects);
  } finally {
    // Never turns an answer into a failure: a claim that stays runs out by itself.
    await releaseKeptMessage(actor, id).catch(() => {});
  }
}
