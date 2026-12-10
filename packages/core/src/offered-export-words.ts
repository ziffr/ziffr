// The words around Offered Metrics where a Dashboard or Deck leaves Ziffr (GLOSSARY: Offered Metric, Offer, View Link, Deck; spec 0100
// ticket 5). Pure text, no reads: it can be imported anywhere without making a reader of offered numbers. A file a member saves for
// themselves carries the marker on every slide that shows an offered number; anything made on someone's behalf (a link, a send) reads
// as `beyond` and leaves offered slides out with a count, naming nothing.

/** What an exported slide's source line says after "Offered by ...": the numbers are on loan and an Offer may end (spec 0100 decision 9). */
export const OFFERED_EXPORT_MARK = "Offered numbers, may be withdrawn";

/** The start of the source line of an exported slide that shows numbers offered by these Workspaces ("Alder, Birch"). The marker goes first:
 * a long list of Metrics after it is cut by the box, and the marker must never be what is cut. */
export const offeredExportLine = (by: string): string => `${OFFERED_EXPORT_MARK} · Offered by ${by}`;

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
