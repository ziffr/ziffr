// The Page View Script (GLOSSARY): an Installation's own, Plausible-compatible counter of the pages opened, off unless
// ZIFFR_PAGE_VIEW_SCRIPT is set. Pure rules, imported by the root layout and the browser: which script address is taken,
// which pages are never counted, and what of an address may leave the browser (never a query string or a fragment).

/** What the browser is given to load the Page View Script: its address and the site's domain. */
export type PageViewSetting = { src: string; domain: string };

// Only scripts that send nothing by themselves: Plausible's manual script, or its per-site script (pa-<id>.js), which
// is told to send nothing by itself. Any other (script.js, outbound-links, file-downloads) reports whole addresses.
const SCRIPT_FILE = /\/(script\.manual|pa-[A-Za-z0-9_-]+)\.js$/;
const DOMAINS = /^[A-Za-z0-9.-]+(,[A-Za-z0-9.-]+)*$/;

/** The setting from the environment, or null (nothing is added) when unset or not an https script that stays quiet by itself. */
export function pageViewSetting(env: Record<string, string | undefined>, siteUrl: string): PageViewSetting | null {
  const raw = env.ZIFFR_PAGE_VIEW_SCRIPT?.trim();
  if (!raw) return null;
  let url: URL;
  try { url = new URL(raw); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || !SCRIPT_FILE.test(url.pathname)) return null;
  const given = env.ZIFFR_PAGE_VIEW_DOMAIN?.trim();
  if (given) return DOMAINS.test(given) ? { src: url.href, domain: given } : null;
  try { return { src: url.href, domain: new URL(siteUrl).hostname }; } catch { return null; }
}

/** The first parts of the addresses that carry a secret or a personal token, or lead straight to one. Never counted. */
export const UNCOUNTED = ["/v", "/invite", "/submit", "/schedule/submit", "/print-pass", "/cal", "/r", "/act", "/send", "/api", "/auth", "/oauth", "/showcase"];

/** Whether this path is one the Page View Script is never loaded on and never told about. */
export function uncounted(pathname: string): boolean {
  let path = pathname;
  try { path = decodeURIComponent(pathname); } catch { return true; }
  path = path.toLowerCase().replace(/\/{2,}/g, "/");
  return UNCOUNTED.some((p) => path === p || path.startsWith(`${p}/`));
}

/** The address of a page as it may be reported: origin and path only; null for an uncounted page. */
export function countedAddress(href: string): string | null {
  const url = new URL(href);
  return uncounted(url.pathname) ? null : url.origin + url.pathname;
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
