// The phone block (spec 0055, #1915): every Desktop-first page is blocked on a phone and nothing else is.
import { describe, expect, it } from "vitest";
import { ROUTE_TIERS } from "./route-tiers";
import { isPhone, mayDifferOnPhone, noticeFor, phoneBlocked, phoneByScreen, phoneHidesRoute, phoneMenu, tierOfPath } from "./phone-block";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36";
const ANDROID_TABLET = "Mozilla/5.0 (Linux; Android 14; SM-X700) AppleWebKit/537.36 Chrome/120 Safari/537.36";
const IPAD = "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1";
const DESKTOP = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120 Safari/537.36";

const concrete = (route: string) => route.replace(/\[[^\]]+\]/g, "12");
const phones = [{ userAgent: IPHONE }, { userAgent: ANDROID }, { userAgent: DESKTOP, mobileHint: "?1" }];
const computers = [{ userAgent: IPAD }, { userAgent: ANDROID_TABLET }, { userAgent: DESKTOP }, { userAgent: IPHONE, mobileHint: "?0" }];

describe("phone block: the route table", () => {
  for (const [route, tier] of Object.entries(ROUTE_TIERS)) {
    it(`${route} (${tier}) on a phone`, () => {
      for (const p of phones) expect(phoneBlocked({ on: true, method: "GET", path: concrete(route), ...p })).toBe(tier === "desktop-first");
    });
    it(`${route} on a computer is never blocked`, () => {
      for (const c of computers) expect(phoneBlocked({ on: true, method: "GET", path: concrete(route), ...c })).toBe(false);
    });
  }

  it("keeps each tier's own page when a Metric slug could be \"new\"", () => {
    expect(tierOfPath("/metrics/new")).toBe("phone-first");
    expect(tierOfPath("/metrics/revenue")).toBe("phone-first");
    expect(tierOfPath("/connectors")).toBe("phone-ok");
    expect(tierOfPath("/decks/12/slides")).toBe("phone-ok");
    expect(tierOfPath("/decks/12/")).toBe("phone-ok");
    expect(tierOfPath("/dashboards/12/")).toBe("phone-first");
    expect(tierOfPath("/developer-tools/design/")).toBe("desktop-first");
  });
});

describe("phone block: never blocked", () => {
  const paths = [
    "/api/v1/metrics", "/api/cloud/x", "/api/jobs/tick", "/api/inbound/mail", "/api/webhooks/0f8fad5b-d9cb-469f-a165-70867728950e/in", "/api/unsubscribe/t", "/api/brand/logo/x/y",
    "/api/confirm-reply/t", "/api/confirm-telegram/t", "/api/confirm-teams/t", "/api/disconnect-chat/t", "/api/health", "/api/slack/events", "/api/slack/interactions",
    "/api/telegram/updates", "/api/teams/messages", "/api/auth/send-email", "/api/email/ses-feedback", "/mcp", "/cal/abc.ics", "/oauth/register", "/oauth/token", "/oauth/revoke", "/oauth/authorize",
    "/.well-known/oauth-authorization-server", "/settings/keys", "/connectors/coming-in/feeds", "/act", "/submit/abc", "/submit/all/abc", "/r", "/r/in", "/v/abc", "/v/open/abc", "/login",
    "/invite/abc", "/demo", "/demo/confirm", "/try", "/try/start", "/_next/static/x.js", "/favicon.ico", "/phone-notice",
  ];
  for (const path of paths) {
    it(`${path} passes on a phone`, () => expect(phoneBlocked({ on: true, method: "GET", path, userAgent: IPHONE })).toBe(false));
  }
  it("never blocks a path in the table's never-blocked list even if its tier were mistyped", () => {
    // A Desktop-first page under a never-blocked prefix cannot be blocked.
    expect(mayDifferOnPhone("GET", "/api/developer-tools/design")).toBe(false);
  });
  it("blocks only a browser's GET", () => {
    for (const method of ["POST", "HEAD", "PUT", "DELETE", "OPTIONS"]) expect(phoneBlocked({ on: true, method, path: "/developer-tools/design", userAgent: IPHONE })).toBe(false);
    expect(phoneBlocked({ on: true, method: "GET", path: "/developer-tools/design", userAgent: IPHONE })).toBe(true);
  });
});

describe("phone block: the setting", () => {
  it("off blocks nothing and marks nothing", () => {
    for (const route of Object.keys(ROUTE_TIERS)) expect(phoneBlocked({ on: false, method: "GET", path: concrete(route), userAgent: IPHONE })).toBe(false);
  });
});

describe("phone block: detecting a phone", () => {
  it("takes the client hint first, then the User-Agent", () => {
    expect(isPhone("?1", DESKTOP)).toBe(true);
    expect(isPhone("?0", IPHONE)).toBe(false);
    expect(isPhone(null, IPHONE)).toBe(true);
    expect(isPhone(null, ANDROID)).toBe(true);
    expect(isPhone(null, ANDROID_TABLET)).toBe(false);
    expect(isPhone(null, IPAD)).toBe(false);
    expect(isPhone(null, null)).toBe(false);
  });
});

describe("phone block: the notice and the client check", () => {
  it("says the same at any width, and the client check only ever adds the notice on a narrow touch screen", () => {
    // The words take the path and nothing else, so a width change cannot change them.
    expect(noticeFor("/developer-tools/design")).toEqual(noticeFor("/developer-tools/design"));
    expect(noticeFor("/developer-tools/design").name).toBe("the Playground");
    expect(noticeFor("/nowhere").name).toBeNull();
    expect(phoneByScreen(390, true)).toBe(true);
    expect(phoneByScreen(390, false)).toBe(false);
    expect(phoneByScreen(1024, true)).toBe(false);
  });
});

describe("phone sees only phone pages: the menu rule", () => {
  it("hides exactly the Desktop-first routes on a phone with the block on, and nothing otherwise", () => {
    for (const [route, tier] of Object.entries(ROUTE_TIERS)) {
      const path = concrete(route);
      expect(phoneHidesRoute(path, true, true), route).toBe(tier === "desktop-first" && mayDifferOnPhone("GET", path));
      expect(phoneHidesRoute(path, true, false), route).toBe(false);
      expect(phoneHidesRoute(path, false, true), route).toBe(false);
    }
  });
  it("ignores a query or a fragment, and keeps an unknown path", () => {
    expect(phoneHidesRoute("/settings/starter-kits/new?x=1", true, true)).toBe(true);
    expect(phoneHidesRoute("/settings/workspace#billing", true, true)).toBe(false);
    expect(phoneHidesRoute("/nowhere", true, true)).toBe(false);
  });
  it("phoneMenu changes nothing off a phone, drops Desktop-first entries and puts phone-first first", () => {
    const items = [{ href: "/decks" }, { href: "/paste-values" }, { href: "/schedule" }, { href: "/team" }, { href: "/workflows" }, { href: "/metrics" }];
    expect(phoneMenu(items, false, true)).toEqual(items);
    expect(phoneMenu(items, true, false)).toEqual(items);
    expect(phoneMenu(items, true, true).map((i) => i.href)).toEqual(["/schedule", "/metrics", "/decks", "/team"]);
  });
});
