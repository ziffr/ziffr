// Finishing a Kept Message (spec 0077, "Capture"; GLOSSARY: Kept Message): its sender sends the kept words again,
// usually with the choice that was missing. It goes through the capture operation from the start, so what the sender may
// send to now, and every rule of any other value, decides; being kept gives no right to record anything.
// Visibility: only the sender's own message is found (kept-messages.ts); nobody else can finish it.
import type { Actor } from "./actor";
import { captureHeld, type Captured, type CaptureInput } from "./capture";
import { holdingKeptMessage } from "./kept-messages";
import { submissionEffects, type SubmissionEffects } from "./submissions";

/** How the sender finishes it: the way they do so now (not the way the message came), and their choice. */
export type FinishInput = Pick<CaptureInput, "source" | "sender" | "pick">;

/** Captures one of the acting person's Kept Messages again. Without a pick the whole message is read, which is refused
 * once one of its values was sent; a pick for a value that was sent is refused too. What became of the Kept Message
 * (gone, or still waiting) is in listKeptMessages. Throws where they have no such message. */
export async function finishKeptMessage(actor: Actor, id: string, input: FinishInput, effects: SubmissionEffects = submissionEffects): Promise<Captured> {
  const { source, sender, pick } = input;
  return holdingKeptMessage(actor, id, pick, (message) => captureHeld(actor, { message, source, sender, pick }, effects));
}
