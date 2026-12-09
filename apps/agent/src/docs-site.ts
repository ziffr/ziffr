// Where a corpus file lives on docs.ziffr.net (spec 0099). The tables mirror `pages` in apps/docs/scripts/sync.mjs, which is the one
// place that decides the site's addresses; test/docs-site.test.ts compares the two so they cannot drift apart unnoticed.
import { isAllowed } from "./corpus.ts";

/** The docs site every source link points to. */
export const DOCS_SITE = "https://docs.ziffr.net";

/** One source shown with an answer: its title always, its address only when the docs site has a page for the file. */
export interface SourceLink { title: string; url?: string }

/** Sections of the user guide chapters (by chapter number) that sync.mjs files under "getting-started". */
const GETTING_STARTED = [1, 2, 3, 7];
/** docs/guides/<name>.md -> [section, slug] (the `guides` table of sync.mjs). */
export const GUIDE_PAGES: Readonly<Record<string, readonly [string, string]>> = {
  "self-hosting": ["self-hosting", "self-hosting"], email: ["self-hosting", "email"], jobs: ["self-hosting", "jobs"],
  usage: ["self-hosting", "usage"],
  api: ["api", "guide"], mcp: ["mcp", "guide"], feeds: ["feeds", "guide"], "connect-any-system": ["feeds", "connect-any-system"], "github-feed": ["feeds", "github-feed"],
  webhooks: ["webhooks", "webhooks"], packs: ["packs-and-themes", "packs"], "powerpoint-to-pack": ["packs-and-themes", "powerpoint-to-pack"], "add-a-role": ["packs-and-themes", "add-a-role"], themes: ["packs-and-themes", "themes"],
  "view-designs": ["packs-and-themes", "view-designs"], "analysis-recipes": ["packs-and-themes", "analysis-recipes"],
  "answer-languages": ["packs-and-themes", "answer-languages"], "calculation-tests": ["contributing", "calculation-tests"],
  documentation: ["contributing", "documentation"], "phone-screens": ["contributing", "phone-screens"], components: ["contributing", "components"],
  "chat-apps": ["connect", "overview"], slack: ["connect", "slack"], teams: ["connect", "teams"], telegram: ["connect", "telegram"], whatsapp: ["connect", "whatsapp"],
};
/** packages/<name>/README.md -> [section, slug]. */
export const PACKAGE_PAGES: Readonly<Record<string, readonly [string, string]>> = {
  sdk: ["sdk", "index"], mcp: ["mcp", "package"], "feed-kit": ["feeds", "feed-kit"], "feed-sql": ["feeds", "feed-sql"], "feed-github": ["feeds", "feed-github"],
  "feed-usage": ["feeds", "feed-usage"], pack: ["packs-and-themes", "pack-package"], "design-tokens": ["packs-and-themes", "design-tokens"],
};

/** The page address (section and slug, as a path with trailing slash) for a repository path, or null when the site has none. */
function pagePath(path: string): string | null {
  let m = /^docs\/user-guide\/(\d+)-(.+)\.md$/.exec(path);
  if (m) return `${GETTING_STARTED.includes(Number(m[1])) ? "getting-started" : "user-guide"}/${m[2]}/`;
  m = /^docs\/guides\/([^/]+)\.md$/.exec(path);
  if (m && Object.hasOwn(GUIDE_PAGES, m[1])) return GUIDE_PAGES[m[1]].join("/") + "/";
  m = /^docs\/automations\/([^/]+)\.md$/.exec(path); // only the folder's own files: sync.mjs does not go deeper
  if (m) return `webhooks/${m[1] === "README" ? "automation-templates" : `automation-${m[1]}`}/`;
  m = /^packages\/([^/]+)\/README\.md$/.exec(path);
  if (m && Object.hasOwn(PACKAGE_PAGES, m[1])) return PACKAGE_PAGES[m[1]].join("/") + "/";
  if (path === "GLOSSARY.md") return "contributing/glossary/";
  if (path === "docs/reference/api.md") return "api/reference/";
  return null;
}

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
