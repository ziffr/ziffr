// Runs before every page and server action (ADR 0003, GLOSSARY: View Link, Demo Mode).
// - View Links are seen by people outside the team: tell the root layout to leave out everything of the app around
//   them. The marker is removed from every other request, so a browser cannot set it itself.
// - The demo (ADR 0005): /demo starts a visit, /demo/leave ends it. During a visit no sign-in is needed; the pages
//   then only reach the demo workspace and its made-up people (viewer.ts), so the cookie grants nothing else.
// - The API (/api/v1/, spec 0002): programs sign in with an Access Key in each request, never with a session or the
//   demo cookie, so nothing here applies to it; the route handlers check the key. The same for the jobs a scheduler
//   calls (/api/jobs/, spec 0004), which check ZIFFR_JOB_SECRET themselves, the Showcase service's admin API (/api/showcase/v1/, spec 0101), which takes a Showcase Key and checks it on every call, and the inbound mail webhook
//   (/api/inbound/), which checks its signature, a Webhook's status back (/api/webhooks/{id}/in), signed with that Webhook's own secret, the Ziffr Cloud API (/api/cloud/, spec 0029), which checks its own, the one-click unsubscribe link (/api/unsubscribe/), the link that confirms a held reply by email (/api/confirm-reply/), the ones with which a Contact confirms a Telegram or Teams connection (/api/confirm-telegram/, /api/confirm-teams/) and the one that disconnects a chat account (/api/disconnect-chat/), which are
//   each their own token, and the health check (/api/health), which says only "ok", and Slack's events and button
//   presses (/api/slack/events, /api/slack/interactions, /api/slack/commands), which Slack signs, Telegram's webhook
//   (/api/telegram/updates), which carries the secret this Ziffr registered, and WhatsApp's: the link that confirms a
//   Contact's WhatsApp (/api/confirm-whatsapp/, its own token) and the webhook of a connection
//   (/api/whatsapp/updates/<key>, Meta signs it and the key is random per connection), and the Microsoft Teams bot's address
//   (/api/teams/messages), which Microsoft signs, and Supabase Auth's Send Email Hook
//   (/api/auth/send-email), which Auth signs. Amazon SNS posts SES's bounces and reports to
//   /api/email/ses-feedback, which it signs (ses-feedback.ts). The remote MCP Server (/mcp, spec 0023) takes
//   only a bearer credential in each request, like the API; the OAuth endpoints assistants call from their servers
//   (/oauth/register, /oauth/token, /oauth/revoke), the code exchange of the console sign-in (/console-signin/token, its own secret) and the metadata under /.well-known/ take no session either. The
//   consent screen (/oauth/authorize) needs the session like any page. An Import Link (/api/release-import/<secret>.csv, spec 0081) is its own secret, read by spreadsheets without cookies, checked by its route handler on every read. A Calendar Link (/cal/<secret>.ics, spec 0027) is its own
//   secret, fetched by calendar apps without cookies; its route handler checks it on every fetch. Slack's OAuth callback (/api/slack/oauth) needs the session like any page.
// - The Admin Address (spec 0066), where the server sets one: the Installation's pages answer only there, and it
//   answers only signing in and those pages. Asked first, before anything lets a path pass.
// - Everyone else: keep the sign-in session fresh and send anyone without one to sign in. The sign-in pages,
//   View Links, the personal submission form (used by Contacts, who have no login) and the user guide stay open.
import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { authSettings } from "@/lib/auth-settings";
import { ownOrigins } from "@/lib/own-origins";
import { adminAddress, adminOriginOk, adminResponseHeaders, adminRoute, requestSide } from "@ziffr/core/admin-address";
import { mayDifferOnPhone, phoneBlockOn, phoneBlocked } from "@/lib/phone-block";
import { countsAsSignedIn, staleSessionCookies } from "@/lib/demo-only-session";
import { DEMO_VISIT_COOKIE, newVisitId, visitCookieOptions, visitFromCookie, withCookie } from "@/lib/demo-visit-cookie";

// The same name as DEMO_COOKIE in lib/auth.ts, which is server-only and cannot be imported here. It holds the
// visit's id (spec 0051): 128 random bits, never derived from anything about the person.
const DEMO_COOKIE = DEMO_VISIT_COOKIE;

/** Whether the request came over HTTPS (behind a proxy, the forwarded protocol says): the cookie is Secure only then. */
const overHttps = (req: NextRequest) => (req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ?? req.nextUrl.protocol.replace(":", "")) === "https";

// The user guide holds only its own text, so it can be read before signing in.
/** What a Showcase visit never opens: its person is made up, so nothing that could make a key, a Webhook, an assistant, a plan or a way to sign in. */
export const SHOWCASE_BLOCKED = [/^\/settings\/(keys|your-webhooks|assistants|profile|plan|export|workspace|feeds|webhooks|deliveries|size|usage|emails|release-lists|promotions)(\/|$)/, /^\/(themes|connectors|organisation)(\/|$)/, /^\/api\/workspace-import(\/|$)/, /^\/installation(\/|$)/, /^\/showcase\/partner(\/|$)/, /^\/my-data(\/|$)/, /^\/first-steps(\/|$)/, /^\/welcome(\/|$)/, /^\/oauth(\/|$)/, /^\/console-signin(\/|$)/, /^\/connect-github(\/|$)/, /^\/connect-google-sheet(\/|$)/, /^\/connect-excel(\/|$)/];
const OPEN = [/^\/login(\/|$)/, /^\/auth\//, /^\/v\//, /^\/submit\//, /^\/act$/, /^\/r(\/|$)/, /^\/guide(\/|$)/];

// What assistants call without a session (spec 0023): exactly these paths, nothing under them.
const OAUTH_OPEN = new Set(["/oauth/register", "/oauth/token", "/oauth/revoke", "/console-signin/token", "/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/mcp", "/.well-known/oauth-authorization-server"]);

/** The signed-in person's token claims, checked locally against Supabase's published keys; null when there is none
 * or it cannot be read. Only reads: a refreshed session is written by the full check further down. */
async function sessionClaims(req: NextRequest) {
  const { url, anonKey } = authSettings();
  const supabase = createServerClient(url, anonKey, { cookies: { getAll: () => req.cookies.getAll(), setAll: () => {} } });
  return supabase.auth.getClaims().then(({ data }) => data?.claims ?? null, () => null);
}

/** Whether a session secret names a live session, asked of the database (the same function the pages use, showcase_visit_check for a
 * made-up person's visit or showcase_partner_check for a Partner's screen, through the service role: the hash of the secret is all
 * the database sees). Any failure to ask is no. */
async function showcaseSessionLives(secret: string, check: "showcase_visit_check" | "showcase_partner_check" = "showcase_visit_check"): Promise<boolean> {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return false;
  try {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
    const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    const res = await fetch(`${url.replace(/\/$/, "")}/rest/v1/rpc/${check}`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_session_hash: hash }),
      cache: "no-store",
    });
    if (!res.ok) return false;
    const rows: unknown = await res.json();
    return Array.isArray(rows) && rows.length === 1;
  } catch {
    return false;
  }
}

/** What a page of a visit is counted under (a fixed list of areas, never the path itself) and the class of device, for the visit log of
 * spec 0101 decision 38. Only the two words go to the database: the browser string and the address are read here and thrown away. */
function showcaseNote(path: string, userAgent: string): { area: string; device: string } {
  const first = path.split("/")[1] ?? "";
  const area = first === "" ? "home" : ["dashboards", "metrics", "decks", "content", "schedule", "workflows", "team", "search", "settings"].includes(first) ? first : "other";
  const device = /ipad|tablet/i.test(userAgent) ? "tablet" : /mobi|iphone|android/i.test(userAgent) ? "phone" : userAgent ? "computer" : "unknown";
  return { area, device };
}

/** Counts one page of a visit in its log. Best effort: a failure changes nothing for the visitor. */
async function noteShowcasePage(secret: string, path: string, userAgent: string): Promise<void> {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return;
  try {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
    const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    const { area, device } = showcaseNote(path, userAgent);
    await fetch(`${url.replace(/\/$/, "")}/rest/v1/rpc/showcase_visit_touch`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_session_hash: hash, p_area: area, p_device: device }),
      cache: "no-store",
    });
  } catch {
    // Nothing is lost but one count.
  }
}

/** In a demo-only Ziffr, expires the browser's leftover sign-in cookies on this response, best effort, so the stale token is not sent for ever. */
function dropStaleSession<T extends NextResponse>(req: NextRequest, res: T): T {
  for (const name of staleSessionCookies(process.env.ZIFFR_DEMO_ONLY === "1", req.cookies.getAll().map((c) => c.name))) res.cookies.delete(name);
  return res;
}

// The headers only this file sets, which the app then believes. Every one is removed first, so a browser cannot set it.
// The matcher at the end names each too.
const OWN_HEADERS = ["x-ziffr-view-link", "x-ziffr-no-count", "x-ziffr-first-steps", "x-ziffr-use-pack", "x-ziffr-phone-block", "x-ziffr-my-data"];

// The files the matcher's first entry leaves out. A path that ends like one can still render a page.
const FILES = /^\/(?:_next\/static|_next\/image|favicon\.ico|flags\/|fonts\/|manifest\.webmanifest$|sw\.js$|offline\.html$|tips\/[a-z-]+\.gif$|.*\.(?:svg|png|jpg|jpeg|webp|ico)$)/;

const PHONE_VARY = "User-Agent, Sec-CH-UA-Mobile";

/** Runs for every request; the phone block (spec 0055, #1915) is the first thing it decides and the headers it needs are the last. */
export async function middleware(req: NextRequest) {
  return handleAdmin(req, phoneAware);
}

/** The phone block, then the page. */
async function phoneAware(req: NextRequest) {
  const on = phoneBlockOn(process.env.ZIFFR_PHONE_BLOCK);
  const path = req.nextUrl.pathname;
  // Off, nothing below runs: no rewrite and no header.
  if (on && mayDifferOnPhone(req.method, path)) {
    // Usability, not access control (phone-block.ts): the notice reads no data, and a computer gets the page as ever.
    if (phoneBlocked({ on, method: req.method, path, mobileHint: req.headers.get("sec-ch-ua-mobile"), userAgent: req.headers.get("user-agent") })) {
      const headers = new Headers(req.headers);
      for (const name of OWN_HEADERS) headers.delete(name);
      headers.set("x-ziffr-phone-block", path);
      const to = req.nextUrl.clone();
      to.pathname = "/phone-notice";
      to.search = "";
      // A rewrite, not a redirect: the address stays, so Copy link copies the real link. Answered 200 with the notice.
      const res = NextResponse.rewrite(to, { request: { headers } });
      res.headers.set("cache-control", "private, no-store");
      res.headers.set("vary", PHONE_VARY);
      return res;
    }
    // A computer asking for the same page: the answer must not be cached for a phone, nor the reverse.
    const res = await handle(req);
    res.headers.append("vary", PHONE_VARY);
    return res;
  }
  return handle(req);
}

/** At the Admin Address (spec 0084, Security 5 and 6): a change must come from its own origin, and every answer carries the
 * strict headers. The nonce goes to Next in the request's own CSP header, so its inline scripts carry it. Elsewhere this
 * only calls next(). It wraps the phone block too, so the phone notice and every page there carry the headers. */
async function handleAdmin(req: NextRequest, next: (req: NextRequest) => Promise<NextResponse>) {
  const address = adminAddress();
  if (address.state !== "on" || requestSide(req.headers, address) !== "admin") return next(req);
  const safe = req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS";
  const nonce = btoa(crypto.randomUUID());
  let connectTo: string[] = [];
  try { connectTo = [new URL(authSettings().url).origin]; } catch { /* no sign-in service address: nothing more to allow */ }
  const own = adminResponseHeaders(nonce, connectTo, process.env.NODE_ENV !== "production", req.nextUrl.pathname === "/login");
  const stamp = (res: NextResponse) => {
    for (const [k, v] of Object.entries(own)) res.headers.set(k, v);
    return res;
  };
  if (!safe && !adminOriginOk(req.headers.get("origin"), address)) return stamp(new NextResponse("Not from this site.", { status: 403, headers: { "content-type": "text/plain; charset=utf-8" } }));
  const headers = new Headers(req.headers);
  headers.set("content-security-policy", own["content-security-policy"]);
  headers.set("x-nonce", nonce);
  return stamp(await next(new NextRequest(req, { headers })));
}

/** What the sign-in page is given: the page to go back to, or for the front page only a sign-up link's Partner Code (the page checks its shape). */
function signInQuery(path: string, url: NextRequest["nextUrl"]): string {
  if (path !== "/") return `?next=${encodeURIComponent(path + url.search)}`;
  const partner = url.searchParams.get("partner");
  return partner ? `?partner=${encodeURIComponent(partner.slice(0, 41))}` : "";
}

async function handle(req: NextRequest) {
  const headers = new Headers(req.headers);
  for (const name of OWN_HEADERS) headers.delete(name);
  const path = req.nextUrl.pathname;
  // Here only because it carried one of them: it goes on without it, and nothing else happens.
  if (FILES.test(path)) return NextResponse.next({ request: { headers } });
  // A HEAD request opens nothing, but a page renders for it as for a GET: mark it so no View Count is made (spec 0031).
  if (req.method === "HEAD") headers.set("x-ziffr-no-count", "1");
  // Which address serves which page (spec 0066). Server actions check again: one can be posted to any path.
  const admin = adminRoute(path, req.headers);
  if (admin === "not_found") return new NextResponse("Not found.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  if (admin === "panel") {
    const to = req.nextUrl.clone();
    to.pathname = "/installation";
    return NextResponse.redirect(to);
  }
  // First Steps (specs 0067 and 0093): the root layout learns from a header only this sets that it is asked for, and
  // whether for one more Workspace, whose frame shows nothing of the current one.
  if (path === "/first-steps") headers.set("x-ziffr-first-steps", req.nextUrl.searchParams.get("another") === "1" ? "another" : "1");
  // The import of a Workspace Export (spec 0040): in the app's frame, which before a first Workspace shows nothing of one (the layout reads "import" as "only without a Workspace").
  if (path === "/welcome/import" || path.startsWith("/welcome/import/")) headers.set("x-ziffr-first-steps", "import");
  // And Download my data, which also opens without a Workspace and after an ended trial.
  if (path === "/my-data") headers.set("x-ziffr-my-data", "1");
  // And "Use this pack" (spec 0068), over which the Feedback Prompt is not shown.
  if (path.startsWith("/use-pack/")) headers.set("x-ziffr-use-pack", "1");
  // /v/ (a View Link) and /r (a Recipient's page, spec 0081) get the page and nothing of the app around it: the Recipient is no
  // member, the page draws its own <main>, and a signed-in Owner must not see their navigation on it.
  // The page the PDF service opens (ticket #2732, ADR 0022): no session is read for it, its Print Pass is the only way in and
  // the page takes it. Only ever read, so nothing can be posted to it; drawn without the app around it.
  if (/^\/print-pass\/[1-9]\d*$/.test(path)) {
    if (req.method !== "GET") return new NextResponse(null, { status: 405 });
    headers.set("x-ziffr-view-link", "1");
    return NextResponse.next({ request: { headers } });
  }
  if (path.startsWith("/v/") || path === "/r" || path.startsWith("/r/")) {
    headers.set("x-ziffr-view-link", "1");
    return NextResponse.next({ request: { headers } });
  }
  // Only the API itself: a page added elsewhere under /api would still need sign-in.
  if (path.startsWith("/api/v1/") || path.startsWith("/api/cloud/") || path.startsWith("/api/showcase/v1/") || path.startsWith("/api/jobs/") || path.startsWith("/api/inbound/") || /^\/api\/webhooks\/[0-9a-fA-F-]{36}\/in$/.test(path) || path.startsWith("/api/unsubscribe/") || /^\/api\/brand\/logo\/[0-9a-fA-F-]{36}\/[0-9a-f]{16}$/.test(path) || path.startsWith("/api/confirm-reply/") || path.startsWith("/api/confirm-telegram/") || path.startsWith("/api/confirm-teams/") || path.startsWith("/api/confirm-whatsapp/") || /^\/api\/whatsapp\/updates\/[A-Za-z0-9_-]{43}$/.test(path) || path.startsWith("/api/disconnect-chat/") || path === "/api/health" || path === "/api/slack/events" || path === "/api/slack/interactions" || path === "/api/slack/commands" || path === "/api/telegram/updates" || path === "/api/teams/messages" || path === "/api/auth/send-email" || path === "/api/email/ses-feedback" || path === "/mcp" || /^\/cal\/[A-Za-z0-9_-]{43}\.ics$/.test(path) || /^\/api\/release-import\/[A-Za-z0-9_-]{43}\.csv$/.test(path) || /^\/api\/spreadsheet\/[A-Za-z0-9_-]{43}\.csv$/.test(path) || OAUTH_OPEN.has(path)) return NextResponse.next({ request: { headers } });
  // Showcase Visit (spec 0098): the entry and the exit need no session; the link's secret is checked by the route itself.
  // The front page that asks for an Access Word (ticket 5) is open too: it answers 404 itself where Showcases are off.
  if (path === "/showcase" || path === "/showcase/leave") return NextResponse.next({ request: { headers } });
  // The one-time links of a visit and of a Showcase Partner (spec 0101 decision 35): their pages, the posts that use them and the Partner's
  // sign-out need no session. The posts must come from this app's own pages, so another site cannot sign anyone in (as someone else) or out.
  if (path === "/showcase/enter" || path === "/showcase/enter/go" || path === "/showcase/partner/enter" || path === "/showcase/partner/enter/go" || path === "/showcase/partner/leave") {
    if (req.method === "POST" && !ownOrigins(req.nextUrl.origin).has(req.headers.get("origin") ?? "")) return new NextResponse("Not from this site.", { status: 403 });
    return NextResponse.next({ request: { headers } });
  }
  let res = NextResponse.next({ request: { headers } });
  // A Showcase visit (cookie of the same name as SHOWCASE_COOKIE in lib/auth.ts, which is server-only): a cookie that merely has
  // the right shape passes nothing. The session is confirmed against the database (showcase_visit_check) here; anything else
  // falls through to the normal sign-in check below. The pages that could change who may sign in, or reach outside the
  // Showcase, are not for a visit at all (the core refuses those operations to a made-up person as well).
  const showcaseCookie = req.cookies.get("ziffr-showcase")?.value ?? "";
  if (process.env.ZIFFR_DEMO_ONLY !== "1" && /^[A-Za-z0-9_-]{43}$/.test(showcaseCookie) && path !== "/demo" && path !== "/demo/leave" && (await showcaseSessionLives(showcaseCookie))) {
    if (SHOWCASE_BLOCKED.some((r) => r.test(path))) return NextResponse.redirect(new URL("/", req.url));
    // A page opened (not a prefetch, not a data call) is counted in the visit log under its area.
    if (req.method === "GET" && !req.headers.get("next-router-prefetch") && (req.headers.get("sec-fetch-dest") === "document" || (req.headers.get("accept") ?? "").includes("text/html"))) await noteShowcasePage(showcaseCookie, path, req.headers.get("user-agent") ?? "");
    return res;
  }
  // A Partner session (cookie of the same name as PARTNER_COOKIE in lib/showcase-partner.ts, sent only under this path): it opens the
  // Partner's screen and nothing else; every other path goes on to the normal check, where it counts for nothing. Confirmed against the database.
  const partnerCookie = req.cookies.get("ziffr-showcase-partner")?.value ?? "";
  if (process.env.ZIFFR_DEMO_ONLY !== "1" && (path === "/showcase/partner" || path.startsWith("/showcase/partner/")) && /^[A-Za-z0-9_-]{43}$/.test(partnerCookie) && (await showcaseSessionLives(partnerCookie, "showcase_partner_check"))) return res;
  // Whether the demo is offered is an Installation Setting (spec 0025). The middleware reads only the environment,
  // which wins over the page: there ZIFFR_DEMO=0 closes the demo outright. Otherwise the page may decide, so the
  // middleware sets and passes the demo's cookie and every page and action asks isDemo(), which reads the setting in
  // effect: a visit to a demo that is not offered counts as no visit and is sent to sign in.
  const demoOffered = process.env.ZIFFR_DEMO_ONLY === "1" || process.env.ZIFFR_DEMO !== "0";
  if (path === "/demo" || path === "/demo/leave") {
    // A signed-in person enters the shared demo, where they might type real numbers, only by its confirm page's
    // button (spec 0009): a link opens that page, and the button's POST counts only from this app's own pages. Every
    // browser sends Origin with a form post, so another site's link or form switches no one.
    // A session cookie alone is not enough: an expired or ended session would send the person to the confirm page,
    // which asks for a valid one and sends them to sign in, whose "Try the demo" leads here again (a loop). So the
    // token is checked as for every other page; a stale cookie counts as signed out.
    // A demo-only Ziffr counts nobody as signed in: a leftover session goes to the demo like a visitor.
    const hasCookie = countsAsSignedIn(process.env.ZIFFR_DEMO_ONLY === "1", req.cookies.getAll().some((c) => c.name.startsWith("sb-") && c.name.includes("auth-token")));
    const signedIn = hasCookie && (await sessionClaims(req)) !== null;
    // Every POST is checked, signed in or not: a browser leaves the session cookie (SameSite=Lax) off a post from
    // another site, so such a post would look like a visitor's, and the GET after it would carry the session.
    if (path === "/demo" && req.method === "POST" && !ownOrigins(req.nextUrl.origin).has(req.headers.get("origin") ?? "")) return new NextResponse("Not from this site.", { status: 403 });
    if (path === "/demo" && signedIn && req.method !== "POST") return NextResponse.redirect(new URL("/demo/confirm", req.url));
    const starts = path === "/demo" && demoOffered;
    // 303 so a POST is followed by a GET of the page.
    const out = NextResponse.redirect(new URL(starts ? "/" : "/login", req.url), 303);
    if (starts) out.cookies.set(DEMO_COOKIE, newVisitId(), visitCookieOptions(overHttps(req)));
    else out.cookies.delete(DEMO_COOKIE);
    out.cookies.delete("ziffr-showcase");
    return dropStaleSession(req, out);
  }
  const visit = demoOffered ? visitFromCookie(req.cookies.get(DEMO_COOKIE)?.value) : null;
  if (visit) {
    // A cookie that is not an id (the "1" of before ids, or a forged value) is replaced by a fresh one, for this
    // request's page too; a valid id passes unchanged.
    if (visit.fresh) {
      headers.set("cookie", withCookie(req.headers.get("cookie"), DEMO_COOKIE, visit.id));
      res = NextResponse.next({ request: { headers } });
      res.cookies.set(DEMO_COOKIE, visit.id, visitCookieOptions(overHttps(req)));
    }
    return dropStaleSession(req, res);
  }

  // A demo-only Ziffr ignores any real session: no check of it, so the visitor is sent to the demo entry (/login) as if signed out.
  if (process.env.ZIFFR_DEMO_ONLY === "1") {
    if (OPEN.some((r) => r.test(path))) return dropStaleSession(req, res);
    const to = req.nextUrl.clone();
    to.pathname = "/login";
    to.search = "";
    return dropStaleSession(req, NextResponse.redirect(to));
  }

  const { url, anonKey } = authSettings();
  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        for (const c of list) req.cookies.set(c.name, c.value);
        res = NextResponse.next({ request: { headers } });
        for (const c of list) res.cookies.set(c.name, c.value, c.options);
      },
    },
  });
  // Only "is someone signed in?" here, so the token's signature and expiry are checked locally against Supabase's
  // published keys (cached), and an expired session is refreshed. Pages ask Supabase itself once per request
  // (sessionUser), which also catches a session ended elsewhere; asking here too cost a round trip on every click.
  // A token Supabase's library cannot even read (an unsupported algorithm) counts as no session, not as an error.
  const claims = await supabase.auth.getClaims().then(({ data }) => data?.claims ?? null, () => null);
  if (!claims && !OPEN.some((r) => r.test(path))) {
    const to = req.nextUrl.clone();
    to.pathname = "/login";
    to.search = signInQuery(path, req.nextUrl);
    return NextResponse.redirect(to);
  }
  return res;
}

// Everything except Next's own files and static assets. The installable app's files (#143) are the same for everyone
// and must load signed out too: a browser fetches the manifest without cookies, and the offline page is shown when
// nothing else can be reached. So are the Tips' moving pictures (spec 0091): a mail app
// fetches them with no session. Any request carrying one of OWN_HEADERS comes here too, to have it removed. Next reads
// this without running the file, so each entry is written out.
// The spreadsheet upload is left out: the middleware would hold its body and cut it at 10 MB; the route checks the key itself.
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|flags/|fonts/|api/v1/spreadsheet-files$|manifest.webmanifest$|sw.js$|offline.html$|tips/[a-z-]+\\.gif$|.*\\.(?:svg|png|jpg|jpeg|webp|ico)$).*)",
    { source: "/:path*", has: [{ type: "header", key: "x-ziffr-view-link" }] },
    { source: "/:path*", has: [{ type: "header", key: "x-ziffr-no-count" }] },
    { source: "/:path*", has: [{ type: "header", key: "x-ziffr-first-steps" }] },
    { source: "/:path*", has: [{ type: "header", key: "x-ziffr-use-pack" }] },
    { source: "/:path*", has: [{ type: "header", key: "x-ziffr-phone-block" }] },
    { source: "/:path*", has: [{ type: "header", key: "x-ziffr-my-data" }] },
  ],
};
