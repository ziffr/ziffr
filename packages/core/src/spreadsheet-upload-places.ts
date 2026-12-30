// The places for receiving a fetched file (GLOSSARY: Spreadsheet Source; spec 0147). A delivery is held in memory from
// the first byte of its body, so a place is taken before the body is read and given back when the request ends: one at a
// time per person and per Workspace, and a few for the whole process. Per server process.

/** How many deliveries the process holds at once; one is up to 40 MB, and a small server has 640 MiB in all. */
export const UPLOADS_AT_ONCE = 2;

const inHand = new Set<{ personId: string; workspaceId: string }>();

/** Takes a place for one delivery and returns how to give it back, or null when there is none. */
export function takeUploadPlace(owner: { personId: string; workspaceId: string }): (() => void) | null {
  if (inHand.size >= UPLOADS_AT_ONCE) return null;
  if ([...inHand].some((o) => o.personId === owner.personId || o.workspaceId === owner.workspaceId)) return null;
  const mine = { ...owner };
  inHand.add(mine);
  return () => void inHand.delete(mine);
}
