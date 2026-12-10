// The words around Offered Metrics where a Dashboard or Deck is made into a link or sent (GLOSSARY: Offered Metric, Offer, View Link, Deck;
// spec 0100 ticket 5). Pure text, no reads: it can be imported anywhere without making a reader of offered numbers. A file a member saves
// for themselves is not marked and names no source Workspace (owner decision 2026-12-10); anything made on someone's behalf (a link, a
// send) reads as `beyond` and leaves offered slides out with a count, naming nothing.

/** What the link-making screen says before a link is made: a count, never a name (spec 0100 decision 8). Empty for none. */
export function offeredInLinkWords(n: number, type: "dashboard" | "deck" = "dashboard"): string {
  if (!Number.isSafeInteger(n) || n <= 0) return "";
  return `This ${type} shows ${n} ${n === 1 ? "number" : "numbers"} offered by other Workspaces. The link shows ${n === 1 ? "it" : "them"} only where the Offer allows it.`;
}

/** What a message that sends a Deck or Dashboard says about the slides or tiles it left out because they show offered numbers
 * and the recipient may not be reached by the Offer: a count only, no name. Empty for none. */
export function offeredLeftOutWords(n: number, what: "slide" | "tile" = "slide"): string {
  if (!Number.isSafeInteger(n) || n <= 0) return "";
  return `${n} ${what}${n === 1 ? "" : "s"} left out.`;
}
