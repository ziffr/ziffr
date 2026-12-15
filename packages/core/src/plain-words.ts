// Plain words (GLOSSARY: Access Key): text that came from a key, and so perhaps from an assistant that read something it
// should not trust, loses control and invisible format characters (bidi overrides, zero-width marks) before it is
// stored or sent, so the person reads what is really there, and has its links broken so no chat app or mail program
// makes them clickable. The packages/mcp Starters' `quoted` strips the same set.

/** The text without control and invisible format characters; line breaks and tabs stay, and the joiner inside emoji stays.
 * Also the Hangul fillers (U+115F, U+1160, U+3164, U+FFA0), which draw as blank space but are letters to Unicode. */
export function plainWords(text: string): string {
  return String(text ?? "").replace(/(?:(?!\u200d)(?![\n\t])[\p{Cc}\p{Cf}\u2028\u2029])+/gu, "").replace(/[\u115f\u1160\u3164\uffa0]+/g, "");
}

// What a chat app or mail program turns into a link: a scheme with "://", the schemes that start a mail or a call, a host name
// (letters, digits and hyphens between dots, ending in a top-level domain of two letters or more, so "3.5", "e.g." and "U.S.A."
// stay as they are) and an IPv4 address. A host name may be followed by a path; only its dots are changed.
const HOST = /(?<![\p{L}\p{N}])[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?(?:\.[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?)*\.\p{L}{2,}(?![\p{L}\p{N}])|\b\d{1,3}(?:\.\d{1,3}){3}\b/gu;

/** The text with everything a chat app or mail program would make clickable broken: "://" gets a space ("https: //"), "mailto:",
 * "tel:", "sms:" and "callto:" lose their colon to "[:]", and the dots of anything that looks like a host name or an address
 * become "[.]" ("www.x.example/login" reads "www[.]x[.]example/login"). Ordinary prose stays: decimals ("3.5"), abbreviations ("e.g.",
 * "U.S.A.") and sentences keep their dots; a file name such as "report.pdf" does change. It cannot catch a number a chat app turns
 * into a call link on its own. Pure. */
export function defanged(text: string): string {
  return String(text ?? "")
    .replace(/[\u3002\uff0e\uff61]/g, ".")
    .replace(/:\/\//g, ": //")
    .replace(/\b(mailto|tel|sms|smsto|callto|facetime)\s*:/gi, "$1[:]")
    .replace(HOST, (host) => host.replace(/\./g, "[.]"));
}

/** Words that came through a key (a reply, a note, a comment, a reason): control and invisible characters gone, links broken. The ONE
 * function for key-written text; `plainWords` alone is for text that is only cleaned. */
export function keyWords(text: string): string {
  // "(via" becomes "[via": words a key wrote never read as the label the system adds at the end of a question.
  return defanged(plainWords(text)).replace(/\(\s*via\b/gi, "[via");
}

/** The key an Action was asked through: the name in the "(via …)" that `ask` keeps at the end of its question, or null. */
export function viaOf(question: string): string | null {
  return /\(via ([^()\n]{1,130})\)$/.exec(String(question ?? "").trimEnd())?.[1] ?? null;
}

/** The longest reason or comment a key may give when it approves or sends a value back (the engine keeps up to 1,000). */
export const MAX_REASON = 1000;

/** The longest name shown after "via". */
export const VIA_NAME_MAX = 40;

/** A key's name as it is shown in "(via …)": the name is not written by the person who made the key (an assistant's connection takes the
 * name its remote client chose), so it is untrusted text: one line, control characters gone, cut to VIA_NAME_MAX characters, links broken. */
export function viaName(name: unknown): string {
  // No brackets: the label is read back from the end of the question, so a name must not hold its closing bracket.
  const line = plainWords(String(name ?? "")).replace(/[()]/g, "").replace(/\s+/g, " ").trim().slice(0, VIA_NAME_MAX).trim();
  return defanged(line) || "an assistant";
}
