// The cheap checks that run before any model call: the origin, the size and shape of the conversation, and a filter for
// empty or gibberish input (spec 0099, layers 1, 3 and 4). Everything here is pure.

/** One message of the visitor's conversation as the widget sends it. */
export interface Turn { role: "user" | "assistant"; content: string }

/** The most characters in one message. */
export const MAX_MESSAGE_CHARS = 500;
/** The most user turns in a session. */
export const MAX_TURNS = 6;
/** The most history messages accepted in one request (user and assistant together). */
export const MAX_HISTORY = 2 * MAX_TURNS + 2;

/** True when the request's Origin header is one of the allowed origins (a missing Origin is refused). */
export function originAllowed(origin: string | undefined, allowed: readonly string[]): boolean {
  return !!origin && allowed.includes(origin);
}

/** Removes format characters (zero-width, bidi marks, tags): invisible, never part of a question. Applied once when the conversation is
 * read, so the filter, the answer cache key and the model all see the same text. */
export const stripInvisible = (text: string): string => text.replace(/\p{Cf}/gu, "");

/** Why a message is refused without a model call, or null when it may go on. Invisible format characters are ignored here, not refused. */
export function filterMessage(raw: string): "empty" | "too_long" | "gibberish" | null {
  const text = stripInvisible(raw);
  const t = text.trim();
  if (t.length === 0) return "empty";
  if (text.length > MAX_MESSAGE_CHARS) return "too_long";
  // Control characters (except tab and newline) and combining marks are never needed for a question and are refused.
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\p{M}]/u.test(text)) return "gibberish";
  const letters = (t.match(/\p{L}/gu) ?? []).length;
  if (letters < 2 || letters / t.length < 0.3) return "gibberish";
  // One character or one word repeated over and over.
  if (t.length > 20 && /^(.{1,12}?)(\s*\1){4,}$/su.test(t)) return "gibberish";
  // A very long word is a pasted blob, not a question.
  if (/\S{60,}/.test(t)) return "gibberish";
  return null;
}

/** Validates the request body's conversation: text only, alternating, ending with a user message, within the caps. Returns the
 * cleaned turns or a refusal reason. */
export function parseConversation(body: unknown): { ok: true; turns: Turn[] } | { ok: false; reason: string } {
  const msgs = (body as { messages?: unknown } | null)?.messages;
  if (!Array.isArray(msgs) || msgs.length === 0 || msgs.length > MAX_HISTORY) return { ok: false, reason: "bad_shape" };
  const turns: Turn[] = [];
  for (const [i, m] of msgs.entries()) {
    const role = (m as Turn | null)?.role;
    const content = (m as Turn | null)?.content;
    if ((role !== "user" && role !== "assistant") || typeof content !== "string") return { ok: false, reason: "bad_shape" };
    if (role !== (i % 2 === 0 ? "user" : "assistant")) return { ok: false, reason: "bad_shape" };
    // Earlier assistant text is bounded too, so a visitor cannot smuggle a long forged answer into the history.
    if (content.length > (role === "user" ? MAX_MESSAGE_CHARS : 4000)) return { ok: false, reason: "too_long" };
    // NFC first, so an accent typed as two code points is one letter and is not mistaken for a stray combining mark.
    // Users' invisible format characters go silently, so what is filtered, cached and sent to the model is one and the same text.
    turns.push({ role, content: role === "user" ? stripInvisible(content.normalize("NFC")) : content.normalize("NFC") });
  }
  if (turns[turns.length - 1].role !== "user") return { ok: false, reason: "bad_shape" };
  const users = turns.filter((t) => t.role === "user").length;
  if (users > MAX_TURNS) return { ok: false, reason: "too_many_turns" };
  return { ok: true, turns };
}

/** Normalises a question for the answer cache: lower case, single spaces, no trailing punctuation. */
export function normalise(text: string): string {
  return text.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
}
