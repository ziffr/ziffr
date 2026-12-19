// What a Teams activity asks of Ziffr (spec 0076, tickets #1508 and #1511, and spec 0077, ticket #1553; GLOSSARY:
// Connector, Quick add): the app was installed or removed, somebody sent the bot `connect <code>`, `link <code>` or
// something else, or pressed a card's button. The
// body of a request is not signed, so every part is checked for shape and size here, and only these parts are taken from
// it. Pure: nothing is read or written.
import { CAPTURE_CHARS } from "./capture-reading";
import { teamsId } from "./teams-api";
import { TEAMS_CAPTURE_VERB, TEAMS_VERBS } from "./teams-card";

/** What an activity means, with the only parts of it Ziffr uses. Every event is of a private conversation. */
export type TeamsEvent =
  | { kind: "installed"; tenantId: string; conversationId: string; userId: string }
  | { kind: "removed"; tenantId: string; conversationId: string }
  /** `code` is what followed `connect`, unchecked but short; empty when nothing did. */
  | { kind: "connect"; tenantId: string; conversationId: string; userId: string | null; code: string }
  /** `userId` is who the body says sent it: Microsoft is asked about them before anything is made of it. */
  | { kind: "link"; tenantId: string; conversationId: string; userId: string; code: string }
  /** A button on a card Ziffr sent. It names the Delivery and the action; `value` and `text` are what the card's fields
   * held, empty when it had none. Whether this account may press it is checked later. */
  | { kind: "card"; tenantId: string; conversationId: string; userId: string; verb: TeamsVerb; deliveryId: number; value: string; text: string }
  /** A button under the answer to a value sent unasked. `data` is what it carries, unread. */
  | { kind: "capture"; tenantId: string; conversationId: string; userId: string; data: string; /** The id of the card's activity the press answers (`replyToId`), where Teams sent one: a Chat Proposal's press needs it (spec 0123). */ replyToId: string | null }
  /** Any other message, cut just past the longest a value sent unasked may be. `own` says it holds the sender's own
   * words and nothing else: no file, card, quote, forwarded message or command. */
  | { kind: "typed"; tenantId: string; conversationId: string; userId: string; text: string; own: boolean; /** The id of the person's own activity, which a Chat Proposal is tied to. */ activityId: string | null };

/** What a card's button asks for. */
export type TeamsVerb = keyof typeof TEAMS_VERBS;

/** A property of a value from outside, when the value is an object. */
export const of = (value: unknown, name: string): unknown => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>)[name] : undefined);

/** An id from Teams: printable ASCII without spaces, and no longer than the most given. */
const id = (value: unknown, most: number): string | null => (typeof value === "string" && value.length <= most && /^[\x21-\x7e]+$/.test(value) ? value : null);

/** The organisation an activity names, in lower case. Null when it names none, one that is not an id, or two that
 * differ. */
function organisation(activity: unknown): string | null {
  const named = [of(of(activity, "conversation"), "tenantId"), of(of(of(activity, "channelData"), "tenant"), "id")].filter((t) => t !== undefined && t !== null);
  if (!named.length || !named.every((t): t is string => typeof t === "string" && teamsId(t))) return null;
  const all = new Set(named.map((t) => t.toLowerCase()));
  return all.size === 1 ? [...all][0] : null;
}

/** Whether a list of members from outside names the account. */
const names = (members: unknown, account: string): boolean => Array.isArray(members) && members.slice(0, 100).some((m) => of(m, "id") === account);

/** What a card's field held, as text: a number field sends its value as text, and one sent as a number counts too. */
const field = (value: unknown, most: number): string => (typeof value === "string" ? value.slice(0, most) : typeof value === "number" && Number.isFinite(value) ? String(value) : "");

/** Whether a message holds only what its sender typed. Teams sends formatted words a second time as an HTML
 * attachment; every other attachment is a file, a card, or a quoted or forwarded message. */
function ownWords(activity: unknown, text: string): boolean {
  const attachments = of(activity, "attachments") ?? [];
  if (!Array.isArray(attachments) || text.startsWith("/")) return false;
  return attachments.every((a) => {
    const content = of(a, "content");
    return of(a, "contentType") === "text/html" && (typeof content !== "string" || !/<blockquote/i.test(content));
  });
}

/** A card's button press (`adaptiveCard/action`), or null when it is not one Ziffr's cards make. */
function pressed(activity: unknown, ids: { tenantId: string; conversationId: string }): TeamsEvent | null {
  if (of(activity, "name") !== "adaptiveCard/action") return null;
  const action = of(of(activity, "value"), "action");
  const verb = (Object.keys(TEAMS_VERBS) as TeamsVerb[]).find((v) => TEAMS_VERBS[v] === of(action, "verb"));
  const data = of(action, "data");
  const deliveryId = of(data, "delivery");
  const userId = id(of(of(activity, "from"), "id"), 200);
  if (of(action, "verb") === TEAMS_CAPTURE_VERB) {
    // No longer than Telegram lets a button carry; what it says is read strictly where it is taken (capture-chat.ts).
    const capture = of(data, "capture");
    return userId && typeof capture === "string" && capture.length <= 64 ? { kind: "capture", ...ids, userId, data: capture, replyToId: id(of(activity, "replyToId"), 200) } : null;
  }
  if (!verb || !userId || typeof deliveryId !== "number" || !Number.isSafeInteger(deliveryId) || deliveryId <= 0) return null;
  return { kind: "card", ...ids, userId, verb, deliveryId, value: field(of(data, "value"), 100).trim(), text: field(of(data, "text"), 5000) };
}

/** The event an activity holds, or null for anything Ziffr does nothing with: another type, a channel or group chat, or
 * ids that are missing or misshapen. */
export function teamsEventOf(activity: unknown): TeamsEvent | null {
  const conversation = of(activity, "conversation");
  if (of(conversation, "conversationType") !== "personal") return null;
  const tenantId = organisation(activity);
  const conversationId = id(of(conversation, "id"), 500);
  if (!tenantId || !conversationId) return null;
  const type = of(activity, "type");
  if (type === "invoke") return pressed(activity, { tenantId, conversationId });
  if (type === "message") {
    // A message with a value is another kind of button; it is never read as words.
    const text = of(activity, "text");
    if (of(activity, "value") !== undefined || typeof text !== "string") return null;
    const found = text.length <= 200 ? /^\s*(connect|link)(?:\s+(\S{1,64}))?\s*$/i.exec(text) : null;
    const code = found?.[2] ?? "";
    const userId = id(of(of(activity, "from"), "id"), 200);
    if (found?.[1].toLowerCase() === "connect") return { kind: "connect", tenantId, conversationId, userId, code };
    if (found) return userId ? { kind: "link", tenantId, conversationId, userId, code } : null;
    // Words that begin like a code are not a number, and are not answered: a misspelt command stays silent.
    if (!userId || /^\s*(connect|link)\b/i.test(text)) return null;
    const said = text.trim().slice(0, CAPTURE_CHARS + 1);
    return { kind: "typed", tenantId, conversationId, userId, text: said, own: said !== "" && ownWords(activity, said), activityId: id(of(activity, "id"), 200) };
  }
  const bot = id(of(of(activity, "recipient"), "id"), 200);
  if (!bot) return null;
  const action = type === "installationUpdate" ? of(activity, "action") : undefined;
  const members = type === "conversationUpdate";
  if (action === "remove" || action === "remove-upgrade" || (members && names(of(activity, "membersRemoved"), bot))) return { kind: "removed", tenantId, conversationId };
  if (action === "add" || action === "add-upgrade" || (members && names(of(activity, "membersAdded"), bot))) {
    const userId = id(of(of(activity, "from"), "id"), 200);
    return userId && userId !== bot ? { kind: "installed", tenantId, conversationId, userId } : null;
  }
  return null;
}
