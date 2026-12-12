// A Workspace name made safe to put into a message from Ziffr's shared identity (Workspace, Combined Prompt, WhatsApp template).
// Its own file, with no imports, so any message module can use it without pulling in the database or the connectors.

/** How long the Workspace's name may be in a template: short, so the whole message stays one glance. */
export const WORKSPACE_NAME_MAX = 40;

/** The Workspace's own name made safe for a template variable: web addresses and control characters removed, line breaks
 * and runs of white space one space, cut to 40 characters, never empty. It is the Workspace's words and Ziffr's, passed
 * as data; a name can never carry a link or a second line into a message from the shared number. */
export function workspaceNameValue(name: unknown): string {
  // Square brackets go too: the place where a Combined Prompt puts its link is written in them, so a name can never spell it.
  // A bare domain ("acme-pay.com/verify": no space, letters right after a dot) is dropped too, as WhatsApp would make it a link;
  // "Inc." followed by a space is not one.
  const plain = String(name ?? "").replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, " ").replace(/(?:https?:\/\/|www\.)\S*/gi, " ").replace(/\S+\.[a-z]{2,}\S*/gi, " ").replace(/[\[\]]/g, " ").replace(/\s+/g, " ").trim();
  return [...plain].slice(0, WORKSPACE_NAME_MAX).join("").trim() || "your workspace";
}
