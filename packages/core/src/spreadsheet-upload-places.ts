// The places for receiving a fetched file (GLOSSARY: Spreadsheet Source; spec 0147). A delivery is held in memory from
// the first byte of its body, so a place is taken before the body is read and given back when the request ends: one at a
// time per person and per Workspace, and a few for the whole process. A person may also hold places for only so long in
// an hour, so that many slow deliveries in a row cannot keep the others out. Per server process.

/** How many deliveries the process holds at once; one is up to 40 MB, and a small server has 640 MiB in all. */
export const UPLOADS_AT_ONCE = 2;

/** How long one person's deliveries may hold a place within an hour, all together: a tenth of it. */
export const HELD_MILLISECONDS_AN_HOUR = 6 * 60_000;

const HOUR = 60 * 60_000;
/** When each person's finished deliveries ended and how long they held their place. */
const held = new Map<string, { ended: number; ms: number }[]>();

function heldThisHour(personId: string): number {
  const recent = (held.get(personId) ?? []).filter((h) => h.ended > Date.now() - HOUR);
  if (recent.length) held.set(personId, recent);
  else held.delete(personId);
  return recent.reduce((sum, h) => sum + h.ms, 0);
}

const inHand = new Set<{ personId: string; workspaceId: string }>();

/** Takes a place for one delivery and returns how to give it back, or null when there is none. */
export function takeUploadPlace(owner: { personId: string; workspaceId: string }): (() => void) | null {
  if (inHand.size >= UPLOADS_AT_ONCE) return null;
  if ([...inHand].some((o) => o.personId === owner.personId || o.workspaceId === owner.workspaceId)) return null;
  if (heldThisHour(owner.personId) >= HELD_MILLISECONDS_AN_HOUR) return null;
  const mine = { ...owner };
  const taken = Date.now();
  inHand.add(mine);
  return () => {
    if (!inHand.delete(mine)) return;
    const ended = Date.now();
    held.set(mine.personId, [...(held.get(mine.personId) ?? []), { ended, ms: ended - taken }]);
  };
}
