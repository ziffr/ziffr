// Phone sees only phone pages (spec 0055, ticket 1 of #1915; GLOSSARY: Route Tier): the one rule that decides whether a
// phone is shown the notice "This page needs a larger screen" in place of a Desktop-first page. Pure: no I/O, so the
// middleware, the notice and the client check share it and a test walks the whole route table.
//
// This is usability, not access control. It changes who may see nothing: the same person sees the same data on a
// computer, and a phone is never given more or less data. A caller can send any User-Agent; nothing depends on it for
// safety. The block ships off (ZIFFR_PHONE_BLOCK); off, nothing here changes any response.
import { desktopScreen } from "@ziffr/core/desktop-screens";
import { ROUTE_TIERS, type RouteTier } from "./route-tiers";

/** The sentence every notice starts with, on the server and in the browser. */
const PHONE_NOTICE_TITLE = "This page needs a larger screen.";
/** What to do about it. */
const PHONE_NOTICE_ADVICE = "Open it on a computer.";

/** Whether the block is switched on: the environment variable ZIFFR_PHONE_BLOCK=1 (default off). */
export const phoneBlockOn = (value: string | undefined): boolean => value === "1";

// Pages and handlers a phone always reaches, whatever the table says: a program, a link that goes to people without a
// login, the way in. The table already puts none of them in Desktop-first; this keeps it so if a tier is ever mistyped.
const NEVER = [/^\/api\//, /^\/mcp$/, /^\/cal\//, /^\/oauth\//, /^\/\.well-known\//, /^\/_next\//, /^\/v\//, /^\/submit\//, /^\/act$/, /^\/r(\/|$)/, /^\/login(\/|$)/, /^\/auth\//, /^\/invite\//, /^\/demo(\/|$)/, /^\/try(\/|$)/, /^\/phone-notice$/];

const compiled = Object.entries(ROUTE_TIERS)
  .map(([route, tier]) => ({ tier: tier as RouteTier, params: (route.match(/\[/g) ?? []).length, re: new RegExp(`^${route.replace(/\[[^\]]+\]/g, "[^/]+")}$`) }))
  // Fewer parameters first: "/metrics/new" is its own page, not the Metric "new".
  .sort((a, b) => a.params - b.params);

/** The Route Tier of the page at this path, or null where no page is known (the route table is matched by pattern). */
export function tierOfPath(path: string): RouteTier | null {
  const clean = path.length > 1 ? path.replace(/\/+$/, "") : path;
  return compiled.find((c) => c.re.test(clean))?.tier ?? null;
}

/** Whether this is a phone: the client hint, else the User-Agent (an iPhone, or an Android with "Mobile"; an iPad or an
 * Android tablet counts as a computer). Safari sends no hint, so its User-Agent decides. */
export function isPhone(mobileHint: string | null | undefined, userAgent: string | null | undefined): boolean {
  if (mobileHint) return mobileHint.trim() === "?1";
  const ua = userAgent ?? "";
  return /iPhone/.test(ua) || (/Android/.test(ua) && /Mobile/.test(ua));
}

/** Whether a page at this path may be answered differently on a phone: only a Desktop-first page, only a browser's GET. */
export function mayDifferOnPhone(method: string, path: string): boolean {
  return method === "GET" && !NEVER.some((r) => r.test(path)) && tierOfPath(path) === "desktop-first";
}

/** Whether a phone is shown the notice for this request. */
export function phoneBlocked(r: { on: boolean; method: string; path: string; mobileHint?: string | null; userAgent?: string | null }): boolean {
  return r.on && mayDifferOnPhone(r.method, r.path) && isPhone(r.mobileHint, r.userAgent);
}

/** The words of the notice for this path: the screen's name and why where the path is known, else only the plain sentence.
 * They depend on the path alone, so the server and the browser's check show the same notice at any width. */
export function noticeFor(path: string): { title: string; advice: string; name: string | null; why: string | null } {
  const screen = desktopScreen(path);
  return { title: PHONE_NOTICE_TITLE, advice: PHONE_NOTICE_ADVICE, name: screen?.name ?? null, why: screen?.why ?? null };
}

/** The client's backup for "request desktop site" mode, where the server sees a computer: a narrow screen that is touched. */
export function phoneByScreen(width: number, coarsePointer: boolean): boolean {
  return width < 768 && coarsePointer;
}

/** Whether a menu entry for this path is left out: the block is on, the viewer is a phone and the page is Desktop-first.
 * The same decision as the notice, so no phone is offered a link that ends in "This page needs a larger screen". A path may
 * carry a query or a fragment. This changes what is listed, never who may see anything: a computer lists everything. */
export function phoneHidesRoute(path: string, isPhoneViewer: boolean, blockOn: boolean): boolean {
  if (!blockOn || !isPhoneViewer) return false;
  return mayDifferOnPhone("GET", path.split(/[?#]/)[0] || "/");
}

/** The entries a viewer is offered: with the block off or on a computer the list as it is; on a phone with the block on,
 * without Desktop-first pages and with phone-first pages ahead of the rest (the sort is stable). */
export function phoneMenu<T extends { href: string }>(items: readonly T[], isPhoneViewer: boolean, blockOn: boolean): T[] {
  if (!blockOn || !isPhoneViewer) return [...items];
  const kept = items.filter((i) => !phoneHidesRoute(i.href, true, true));
  const rank = (i: T) => (tierOfPath(i.href.split(/[?#]/)[0] || "/") === "phone-first" ? 0 : 1);
  return kept.map((item, n) => ({ item, n })).sort((a, b) => rank(a.item) - rank(b.item) || a.n - b.n).map((x) => x.item);
}
