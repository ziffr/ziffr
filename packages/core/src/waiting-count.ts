// Home's count in the menu (spec 0080, ticket #1671; GLOSSARY: Home, Schedule). The number beside Home is the number of
// things in Waiting for you, taken from the very same read, so the menu and Home cannot disagree. It takes the Actor
// first and counts only what that person may see; a number is all that leaves here.
import type { Actor } from "./actor";
import { waitingForYou } from "./waiting-for-you";

/** How many things wait for the person (items, not rows); 0 where Home cannot be read, so no page fails over a badge. */
export async function waitingCount(actor: Actor, now = new Date()): Promise<number> {
  try {
    return (await waitingForYou(actor, now)).count;
  } catch {
    return 0;
  }
}
