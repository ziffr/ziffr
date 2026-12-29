// Which Pack versions the Marketplace's own search answers named lately (spec 0072, GLOSSARY: Marketplace, Pack). Card
// drawings (marketplace-drawings.ts) fetch only those.
// Security: a browser names the Packs to draw, so only a name this server got from the Marketplace itself costs a
// request; a made-up one costs nothing. Written from searches only, kept in this process's memory, bounded in number and
// time, and the same for every Workspace. After a restart, or in another process than the one that searched, a name is
// unknown until a search here lists it again: until then its card is plain.

/** How many listed Pack versions are remembered, and for how long after a search last named one. */
export const MARKETPLACE_LISTED = { kept: 2000, pictures: 4000, keptMs: 60 * 60 * 1000 } as const;

// One list for the whole process: Next builds a page and a server action apart, each with its own copy of this module,
// and a page's search must count for the action that draws its cards.
const shared = globalThis as { [key: symbol]: Map<string, number> | undefined };
const listed = (shared[Symbol.for("ziffr.marketplace.listed")] ??= new Map<string, number>());
const pictures = (shared[Symbol.for("ziffr.marketplace.pictures")] ??= new Map<string, number>());
const nameOf = (marketplace: string, packId: string, version: string) => `${marketplace} ${packId}@${version}`;

/** Remembers the versions a search answer of this Marketplace (its address) listed, dropping the ones named longest ago. */
export function rememberListed(marketplace: string, packs: { id: string; version: string; icon?: string; screenshots?: { path: string }[] }[]): void {
  for (const p of packs) {
    for (const path of [p.icon, ...(p.screenshots ?? []).map((s) => s.path)]) {
      if (!path) continue;
      const picture = `${marketplace} ${path}`;
      pictures.delete(picture);
      pictures.set(picture, Date.now() + MARKETPLACE_LISTED.keptMs);
    }
    const name = nameOf(marketplace, p.id, p.version);
    listed.delete(name);
    listed.set(name, Date.now() + MARKETPLACE_LISTED.keptMs);
  }
  for (const oldest of listed.keys()) {
    if (listed.size <= MARKETPLACE_LISTED.kept) break;
    listed.delete(oldest);
  }
  for (const oldest of pictures.keys()) {
    if (pictures.size <= MARKETPLACE_LISTED.pictures) break;
    pictures.delete(oldest);
  }
}

/** Whether a search of this Marketplace named this picture lately. */
export const wasListedPicture = (marketplace: string, path: string): boolean => (pictures.get(`${marketplace} ${path}`) ?? 0) > Date.now();

/** Whether a search of this Marketplace listed this version lately. */
export const wasListed = (marketplace: string, packId: string, version: string): boolean =>
  (listed.get(nameOf(marketplace, packId, version)) ?? 0) > Date.now();

/** Whether a search of this Marketplace listed this Starter Kit lately, in any version. */
export const wasListedId = (marketplace: string, packId: string): boolean => {
  const prefix = `${marketplace} ${packId}@`;
  for (const [name, until] of listed) if (name.startsWith(prefix) && until > Date.now()) return true;
  return false;
};

/** Forgets every listed version; for tests. */
export function forgetListed(): void {
  listed.clear();
  pictures.clear();
}
