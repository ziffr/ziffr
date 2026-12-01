// Who a message says it is from (GLOSSARY: Delivery, Quick add address): one sender per message. Shared by the reply
// reader (inbound-email.ts) and the Quick add reader (mail-capture-read.ts). Pure: no database, no settings.
// Security: every header is written by whoever sends, so anything that does not read one way only counts as not one.
import { addressParser } from "postal-mime";

/** A header value without its quoted strings (each left as "q") and comments (each left as a space), and whether every
 * one of them was closed. What a quoted string or a comment holds is never a separator or an address of its own. */
export function unquoted(value: string): { bare: string; closed: boolean } {
  let bare = "";
  let depth = 0;
  let quoted = false;
  for (let i = 0; i < value.length; i++) {
    const c = value[i];
    if (c === "\\" && (quoted || depth > 0)) { i++; continue; }
    if (quoted) { if (c === '"') quoted = false; continue; }
    if (depth > 0) { if (c === "(") depth++; else if (c === ")") depth--; continue; }
    if (c === '"') { quoted = true; bare += "q"; continue; }
    if (c === "(") { depth = 1; bare += " "; continue; }
    bare += c;
  }
  return { bare, closed: !quoted && depth === 0 };
}

/** A From value longer than this is no ordinary one, and is not read. */
const FROM_MAX = 2000;

/** Whether a message names one sender: exactly one From header, however its name is spaced, holding exactly one
 * mailbox that is not a group. A quoted name or a comment may hold an "@" or a comma of its own. */
export function oneSender(headers: { key: string; value: string }[]): boolean {
  // The parser keeps the space of "From :" in the name, and a provider may read that as a From header: trimmed, so that
  // it counts as one here too.
  const from = headers.filter((h) => h.key.trim().toLowerCase() === "from");
  if (from.length !== 1) return false;
  const { value } = from[0]!;
  if (value.length > FROM_MAX) return false;
  const { bare, closed } = unquoted(value);
  // Without quoted strings and comments one address has one "@". A stray backslash or ")", or a quote or "(" inside
  // square brackets, could be read in more than one way.
  if (!closed || /[\\)]/.test(bare) || /\[[^[\]]*["(]/.test(value) || bare.split("@").length !== 2) return false;
  const named = addressParser(value);
  return named.length === 1 && !("group" in named[0]! && named[0]!.group);
}
