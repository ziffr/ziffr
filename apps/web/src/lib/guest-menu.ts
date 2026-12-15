// A Guest's shorter menu (#3086; GLOSSARY: Guest, Workspace Role): Dashboards and Decks, and Schedule only while something
// waits for them. Home, Metrics and Analyze are left out of the menus and the search. Pure, so the sidebar, the phone bar and
// Search share one list. Usability only: the pages still open from a link and the server checks who may see what, as before.

/** The pages a Guest's menus and search do not list. */
export const GUEST_LEFT_OUT = ["/", "/metrics", "/analyze"] as const;

/** The menu rows a Guest gets from `items`: without the pages left out, and without Schedule while `waiting` is 0. Others get all. */
export function forGuest<T extends { href: string }>(items: readonly T[], guest: boolean | undefined, waiting: number): T[] {
  if (!guest) return [...items];
  return items.filter((l) => !(GUEST_LEFT_OUT as readonly string[]).includes(l.href) && !(l.href === "/schedule" && waiting === 0));
}
