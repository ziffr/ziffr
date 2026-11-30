// What a Teams activity asks of Ziffr (spec 0076, ticket #1508; GLOSSARY: Connector): the app was installed or
// removed, or somebody sent the bot `connect <code>` or `link <code>`. The body of a request is not signed, so every part is checked
// for shape and size here, and only these ids are taken from it. Pure: nothing is read or written.
import { teamsId } from "./teams-api";

/** What an activity means, with the only parts of it Ziffr uses. Every event is of a private conversation. */
export type TeamsEvent =
  | { kind: "installed"; tenantId: string; conversationId: string; userId: string }
  | { kind: "removed"; tenantId: string; conversationId: string }
  /** `code` is what followed `connect`, unchecked but short; empty when nothing did. */
  | { kind: "connect"; tenantId: string; conversationId: string; code: string }
  /** `userId` is who the body says sent it: Microsoft is asked about them before anything is made of it. */
  | { kind: "link"; tenantId: string; conversationId: string; userId: string; code: string };

/** A property of a value from outside, when the value is an object. */
const of = (value: unknown, name: string): unknown => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>)[name] : undefined);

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

/** The event an activity holds, or null for anything Ziffr does nothing with: another type, a channel or group chat, a
 * card's answer, or ids that are missing or misshapen. */
export function teamsEventOf(activity: unknown): TeamsEvent | null {
  const conversation = of(activity, "conversation");
  if (of(conversation, "conversationType") !== "personal") return null;
  const tenantId = organisation(activity);
  const conversationId = id(of(conversation, "id"), 500);
  if (!tenantId || !conversationId) return null;
  const type = of(activity, "type");
  if (type === "message") {
    // A card's button arrives as a message with a value; it is never read as words.
    const text = of(activity, "text");
    if (of(activity, "value") !== undefined || typeof text !== "string" || text.length > 200) return null;
    const found = /^\s*(connect|link)(?:\s+(\S{1,64}))?\s*$/i.exec(text);
    if (!found) return null;
    const code = found[2] ?? "";
    if (found[1].toLowerCase() === "connect") return { kind: "connect", tenantId, conversationId, code };
    const userId = id(of(of(activity, "from"), "id"), 200);
    return userId ? { kind: "link", tenantId, conversationId, userId, code } : null;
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
