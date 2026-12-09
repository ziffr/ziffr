// Where a corpus file lives on docs.ziffr.net (spec 0099). The tables mirror `pages` in apps/docs/scripts/sync.mjs, which is the one
// place that decides the site's addresses; test/docs-site.test.ts compares the two so they cannot drift apart unnoticed.
import { isAllowed } from "./corpus.ts";
import { pagePath } from "./published-pages.ts";

/** The docs site every source link points to. */
export const DOCS_SITE = "https://docs.ziffr.net";

/** One source shown with an answer: its title always, its address only when the docs site has a page for the file. */
export interface SourceLink { title: string; url?: string }

export { GUIDE_PAGES, PACKAGE_PAGES } from "./published-pages.ts";

/** The docs.ziffr.net address of an allow-listed corpus file, or null (not allowed, or no page on the site). */
export function docsUrl(path: string): string | null {
  if (!isAllowed(path)) return null;
  const p = pagePath(path);
  return p ? `${DOCS_SITE}/${p}` : null;
}

/** A readable title from a file name, for a file the index has no heading for ("self-hosting.md" gives "Self hosting"). */
function titleFromName(path: string): string {
  const base = (path.split("/").pop() ?? path).replace(/\.md$/i, "").replace(/^\d+-/, "").replace(/[-_]+/g, " ");
  return base.charAt(0).toUpperCase() + base.slice(1);
}

/** Turns the paths an answer drew on into links; a path outside the allow-list is dropped, never returned. */
export function sourceLinks(paths: readonly string[], titles?: ReadonlyMap<string, string>): SourceLink[] {
  const out: SourceLink[] = [];
  for (const path of new Set(paths)) {
    if (!isAllowed(path)) continue;
    const url = docsUrl(path);
    out.push({ title: titles?.get(path) ?? titleFromName(path), ...(url ? { url } : {}) });
  }
  return out;
}

/** The first heading of each file, in the order the chunks list them: the page title the docs site shows. */
export function titlesFromChunks(chunks: ReadonlyArray<{ path: string; heading: string }>): Map<string, string> {
  const m = new Map<string, string>();
  for (const c of chunks) if (!m.has(c.path)) m.set(c.path, c.heading);
  return m;
}
