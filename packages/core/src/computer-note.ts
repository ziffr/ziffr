// The one sentence that tells a person, before they tap, that the page a message links to is made for a computer
// (GLOSSARY: Screen Link; spec 0055). The Phone block shows a phone person a notice instead of such a page, so a message
// that links to one says so first. Pure words: no database, nothing about who is sent what or when.

/** The line a message adds above a link to the Workflows page, which needs a larger screen than a phone. */
export const NEEDS_COMPUTER = "This page needs a computer. On a phone, Ziffr offers to email you the link.";

/** `text` with the computer line after it, as its last paragraph before the link. */
export function withComputerNote(text: string): string {
  return `${text}\n\n${NEEDS_COMPUTER}`;
}
