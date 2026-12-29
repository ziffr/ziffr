// The pages docs.ziffr.net publishes, and where each lives (spec 0099). The tables mirror `pages` in apps/docs/scripts/sync.mjs, which is the
// one place that decides the site's addresses; test/docs-site.test.ts compares the two so they cannot drift apart unnoticed. The
// corpus (corpus.ts) allows only files that have a page here, so the agent never answers from a file the site does not publish.

/** Sections of the user guide chapters (by chapter number) that sync.mjs files under "getting-started". */
const GETTING_STARTED = [1, 2, 3, 4, 5];
/** docs/guides/<name>.md -> [section, slug] (the `guides` table of sync.mjs). */
export const GUIDE_PAGES: Readonly<Record<string, readonly [string, string]>> = {
  "integration-guide": ["integration", "guide"], "admin-guide": ["admin", "guide"], "marketplace-guide": ["marketplace", "guide"],
  "reading-a-takeaway": ["user-guide", "reading-a-takeaway"], methods: ["reference", "methods"], "pack-creators": ["packs-and-themes", "pack-creators"],
  "showcase-service": ["packs-and-themes", "showcase-service"], "showcase-self-hosted": ["packs-and-themes", "showcase-self-hosted"],
  "self-hosting": ["self-hosting", "self-hosting"], email: ["self-hosting", "email"], jobs: ["self-hosting", "jobs"],
  usage: ["self-hosting", "usage"],
  api: ["api", "guide"], mcp: ["mcp", "guide"], feeds: ["feeds", "guide"], "connect-any-system": ["feeds", "connect-any-system"], spreadsheets: ["feeds", "spreadsheets"], "github-feed": ["feeds", "github-feed"], zapier: ["feeds", "zapier"],
  "scheduled-exports": ["ways", "scheduled-exports"],
  webhooks: ["webhooks", "webhooks"], packs: ["packs-and-themes", "packs"], "powerpoint-to-pack": ["packs-and-themes", "powerpoint-to-pack"], "add-a-role": ["packs-and-themes", "add-a-role"], themes: ["packs-and-themes", "themes"],
  showcases: ["packs-and-themes", "showcases"], "view-designs": ["packs-and-themes", "view-designs"], "analysis-recipes": ["packs-and-themes", "analysis-recipes"],
  "answer-languages": ["packs-and-themes", "answer-languages"], "calculation-tests": ["contributing", "calculation-tests"], "test-your-pack": ["packs-and-themes", "test-your-pack"], "how-we-know-the-numbers-are-right": ["contributing", "how-we-know-the-numbers-are-right"],
  documentation: ["contributing", "documentation"], "phone-screens": ["contributing", "phone-screens"], components: ["contributing", "components"],
  "ways-in-and-out": ["ways", "ways-in-and-out"], "form-links": ["ways", "form-links"], "quick-add": ["ways", "quick-add"], "view-links": ["ways", "view-links"], "access-keys": ["ways", "access-keys"],
  "chat-apps": ["connect", "overview"], slack: ["connect", "slack"], teams: ["connect", "teams"], telegram: ["connect", "telegram"], whatsapp: ["connect", "whatsapp"],
};
/** packages/<name>/README.md -> [section, slug]. */
export const PACKAGE_PAGES: Readonly<Record<string, readonly [string, string]>> = {
  sdk: ["sdk", "index"], mcp: ["mcp", "package"], "feed-kit": ["feeds", "feed-kit"], "feed-sql": ["feeds", "feed-sql"], "feed-github": ["feeds", "feed-github"],
  "feed-usage": ["feeds", "feed-usage"], pack: ["packs-and-themes", "pack-package"], "design-tokens": ["packs-and-themes", "design-tokens"],
};

/** The page address (section and slug, as a path with trailing slash) for a repository path, or null when the site has none. */
export function pagePath(path: string): string | null {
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
