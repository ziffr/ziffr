// What the Deck Mail endpoints answer refusals with (ticket #2934; GLOSSARY: Deck Mail).
import { Forbidden, Refused } from "@ziffr/core/actor";
import { apiError } from "@/lib/api";

/** A reason about the mail is 422 with its words; what the person's role or Workspace may not do is 403; anything else goes
 * on to keyRoute (another key's or person's mail, or a deck they may not open, stays "not found"). */
export async function deckMailAnswer(run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof Refused) return apiError("unprocessable", e.message);
    if (e instanceof Forbidden && e.message.includes("trial")) return apiError("forbidden", e.message);
    throw e;
  }
}
