// The "say it like this" words for a person (chat-say.ts; GLOSSARY: Quick add, Ask Ziffr).
// Visibility: only the Metrics this person sends values for and sees (candidatesOf) are ever named; nothing is recorded.
import type { Actor } from "./actor";
import { candidatesOf, contextOf, figuresOf } from "./capture";
import { cannotAnswerHere } from "./chat-router";
import { chatWish, howToSay, meantFigures } from "./chat-say";

/** "I cannot answer that here", followed by the exact message to send where the words hold a number, name a Metric of
 * theirs or ask to undo, correct or stop. Without that, or if their Metrics cannot be read, the fixed words stand alone. */
export async function cannotAnswerFor(actor: Actor, chat: string, text: string, language: "en" | "de"): Promise<string> {
  const fixed = cannotAnswerHere(language);
  try {
    const [{ mine }, context] = await Promise.all([candidatesOf(actor), contextOf(actor.workspaceId)]);
    const figures = figuresOf(mine);
    // WhatsApp takes no value nobody asked for, so no message to send is offered there.
    if (chat === "whatsapp") return fixed;
    if (!chatWish(text) && !/\p{Nd}/u.test(text) && !meantFigures(text, figures).length) return fixed;
    const say = howToSay(text, figures, context, language);
    return say ? `${fixed}\n${say}` : fixed;
  } catch {
    return fixed;
  }
}
