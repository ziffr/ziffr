// The Page View Script (GLOSSARY): an Installation's own, Plausible-compatible counter of the pages opened, off unless
// ZIFFR_PAGE_VIEW_SCRIPT is set. Pure rules, imported by the root layout and the browser: which script address is taken,
// which pages are never counted, and what of an address may leave the browser (never a query string, a fragment or a part that names one thing).

/** What the browser is given to load the Page View Script: its address and the site's domain. */
export type PageViewSetting = { src: string; domain: string };

// Only scripts that send nothing by themselves: Plausible's manual script, or its per-site script (pa-<id>.js), which
// is told to send nothing by itself. Any other (script.js, outbound-links, file-downloads) reports whole addresses.
const SCRIPT_FILE = /\/(script\.manual|pa-[A-Za-z0-9_-]+)\.js$/;
const DOMAINS = /^[A-Za-z0-9.-]+(,[A-Za-z0-9.-]+)*$/;

/** The setting from the environment, or null (nothing is added) when unset, not an https script that stays quiet by itself,
 * or served from one of the Installation's own origins: such a request would carry Ziffr's cookies and the whole Referer. */
export function pageViewSetting(env: Record<string, string | undefined>, siteUrl: string, adminOrigin?: string): PageViewSetting | null {
  const raw = env.ZIFFR_PAGE_VIEW_SCRIPT?.trim();
  if (!raw) return null;
  let url: URL;
  try { url = new URL(raw); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || !SCRIPT_FILE.test(url.pathname)) return null;
  if ([siteUrl, adminOrigin].some((own) => own && URL.canParse(own) && new URL(own).origin === url.origin)) return null;
  const given = env.ZIFFR_PAGE_VIEW_DOMAIN?.trim();
  if (given) return DOMAINS.test(given) ? { src: url.href, domain: given } : null;
  try { return { src: url.href, domain: new URL(siteUrl).hostname }; } catch { return null; }
}

/** The first parts of the addresses that carry a secret or a personal token, or lead straight to one. Never counted. */
const UNCOUNTED = ["/v", "/invite", "/submit", "/schedule/submit", "/print-pass", "/cal", "/r", "/act", "/send", "/api", "/auth", "/oauth", "/showcase"];

/** Whether this path is one the Page View Script is never loaded on and never told about. */
export function uncounted(pathname: string): boolean {
  let path = pathname;
  try { path = decodeURIComponent(pathname); } catch { return true; }
  path = path.toLowerCase().replace(/\/{2,}/g, "/");
  return UNCOUNTED.some((p) => path === p || path.startsWith(`${p}/`));
}

/** Every counted page whose address has no changing part (the test holds this to the folders under app/). */
export const FIXED_PAGES = new Set([
  "/", "/actions", "/analyze", "/audit", "/changes", "/closed", "/connect-excel", "/connect-github", "/connect-google-sheet", "/connectors", "/connectors/coming-in",
  "/connectors/coming-in/arrived", "/connectors/coming-in/feeds", "/connectors/coming-in/form-links",
  "/connectors/coming-in/replies", "/connectors/coming-in/send", "/connectors/going-out",
  "/connectors/going-out/exports", "/connectors/going-out/exports/new", "/connectors/going-out/keys",
  "/connectors/going-out/links", "/connectors/going-out/messages", "/connectors/going-out/release-lists",
  "/connectors/going-out/webhooks", "/connectors/outbox", "/connectors/who-gets-what", "/content", "/dashboards",
  "/decks", "/decks/own-powerpoint", "/demo/confirm", "/first-steps", "/gallery", "/guide", "/hierarchies",
  "/hierarchies/new", "/hierarchies/values", "/inbox", "/installation", "/installation/announcements",
  "/installation/audit", "/installation/connections", "/installation/deletions", "/installation/feature-access",
  "/installation/feedback", "/installation/health", "/installation/license", "/installation/messaging-limits",
  "/installation/security/administrators", "/installation/security/keys", "/installation/security/practice", "/installation/start", "/installation/trials", "/installation/usage", "/installation/users",
  "/installation/workspaces", "/kit-offers", "/login", "/metrics", "/metrics/new", "/metrics/new/from-file",
  "/metrics/new/from-starter-kit", "/metrics/new/rating", "/my-data", "/my-data/owned", "/organisation/billing",
  "/organisation/log", "/organisation/people", "/organisation/plan", "/organisation/plan/activating",
  "/organisation/moves", "/organisation/requests", "/paste-values", "/paused", "/paused/delete-account", "/phone-notice", "/schedule", "/server", "/settings", "/settings/alerts",
  "/settings/appearance", "/settings/assistants", "/settings/deliveries", "/settings/emails", "/settings/export",
  "/settings/keys", "/settings/library", "/developer-tools", "/developer-tools/design", "/developer-tools/packs", "/developer-tools/test", "/settings/organisation-requests",
  "/settings/plan", "/settings/profile", "/settings/promotions", "/settings/schedule", "/settings/size/make-room",
  "/settings/starter-kits", "/settings/starter-kits/new", "/settings/tags", "/settings/usage", "/settings/workspace",
  "/settings/your-webhooks", "/setup", "/sources", "/sources/spreadsheet", "/stories", "/team", "/themes", "/try", "/try/n8n", "/try/start",
  "/welcome", "/welcome/import", "/workflows",
]);

/** Every counted page with a changing part, as it is reported: `:word` stands for the name or id that stays in the browser.
 * The first that fits wins, so a pattern with a fixed word comes before one with a placeholder there. */
export const MASKED_PAGES = [
  "/actions/:action", "/actions/deck/:deck", "/actions/feed/:proposal", "/actions/share/:share", "/connectors/apps/:app",
  "/connectors/going-out/exports/:export", "/dashboards/:dashboard", "/dashboards/:dashboard/present",
  "/dashboards/:dashboard/snapshots/:snapshot",
  "/dashboards/:dashboard/snapshots/:snapshot/present", "/decks/:deck", "/decks/:deck/present", "/decks/:deck/print",
  "/decks/:deck/slides", "/decks/own-powerpoint/:deck", "/decks/own-powerpoint/:deck/check", "/guide/:chapter",
  "/hierarchies/:hierarchy", "/hierarchies/items/:item", "/installation/users/:user",
  "/installation/users/:user/delete", "/installation/workspaces/:workspace", "/metrics/:metric",
  "/metrics/offered/:metric", "/metrics/:metric/:period", "/server/:section", "/settings/starter-kits/drafts/:draft",
  "/settings/starter-kits/drafts/:draft/about", "/settings/starter-kits/drafts/:draft/preview",
  "/settings/starter-kits/drafts/:draft/publish", "/settings/starter-kits/drafts/:draft/publish/send",
  "/settings/starter-kits/drafts/:draft/questions", "/settings/starter-kits/installed/:id",
  "/settings/starter-kits/kit/:publisher/:slug", "/sources/spreadsheet/:source", "/stories/:story", "/use-pack/:pack", "/use-pack/:pack/:task",
  "/welcome/import/:import", "/workflows/:workflow",
];

const PATTERNS = MASKED_PAGES.map((p) => p.split("/"));
const SECTIONS = new Set([...FIXED_PAGES, ...MASKED_PAGES].map((p) => p.split("/")[1]));

/** A path with everything that names one thing replaced: names people chose (a Metric's address comes from its name) and ids.
 * A path that is no page of ours keeps only its section, so a mistyped address names nothing either. */
export function maskedPath(pathname: string): string {
  const path = pathname.replace(/\/{2,}/g, "/").replace(/(.)\/$/, "$1");
  if (FIXED_PAGES.has(path)) return path;
  const parts = path.split("/");
  const unknown = SECTIONS.has(parts[1]) ? `/${parts[1]}/:other` : "/:other";
  if (path === unknown) return path; // already masked
  const pattern = PATTERNS.find((p) => p.length === parts.length && p.every((part, i) => part.startsWith(":") || part === parts[i]));
  if (pattern) return pattern.join("/");
  return unknown;
}

/** The address of a page as it may be reported: origin and masked path only; null for an uncounted page. */
export function countedAddress(href: string): string | null {
  const url = new URL(href);
  return uncounted(url.pathname) ? null : url.origin + maskedPath(url.pathname);
}

/** A referrer as it may be reported: another site's origin and nothing more. Our own pages are no referrer, so a
 * secret address left a moment ago is never named. */
export function countedReferrer(referrer: string, origin: string): string {
  try {
    const from = new URL(referrer).origin;
    return from === origin || from === "null" ? "" : `${from}/`;
  } catch {
    return "";
  }
}

let arrivedFrom: string | undefined;

/** Gives the document another site's origin as referrer, or nothing: a script reads it by itself, and ours can hold a whole
 * secret address. The original stays here, in the page, for the Back button. */
export function hideReferrer(doc: { referrer: string }, origin: string): string {
  arrivedFrom ??= doc.referrer;
  const referrer = countedReferrer(arrivedFrom, origin);
  Object.defineProperty(doc, "referrer", { configurable: true, get: () => referrer });
  return referrer;
}

/** The referrer the browser gave, also once hideReferrer has blanked it. */
export function openedFrom(doc: { referrer: string }): string {
  return arrivedFrom ?? doc.referrer;
}
