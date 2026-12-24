import { afterEach, describe, expect, it, vi } from "vitest";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";

const getClaims = vi.hoisted(() => vi.fn(async () => ({ data: { claims: { sub: "u1" } } })));
vi.mock("@supabase/ssr", () => ({ createServerClient: () => ({ auth: { getClaims } }) }));
vi.mock("@/lib/auth-settings", () => ({ authSettings: () => ({ url: "http://auth.test", anonKey: "k" }) }));

import { config, middleware, SHOWCASE_BLOCKED } from "./middleware";

const withSession = (path: string, extra = "") => new NextRequest(`http://localhost:3000${path}`, { headers: { cookie: `sb-x-auth-token=abc; sb-x-auth-token.0=def${extra}` } });
const cleared = (res: Response) => res.headers.getSetCookie().filter((c) => /^sb-x-auth-token/.test(c) && /Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(c)).length;

describe("the middleware and a real session", () => {
  afterEach(() => { delete process.env.ZIFFR_DEMO_ONLY; getClaims.mockClear(); });

  it("in a demo-only Ziffr sends a leftover session to the demo entry unchecked and clears its cookies", async () => {
    process.env.ZIFFR_DEMO_ONLY = "1";
    const res = await middleware(withSession("/"));
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get("location")!).pathname).toBe("/login");
    expect(cleared(res)).toBe(2);
    expect(getClaims).not.toHaveBeenCalled();
  });

  it("in a demo-only Ziffr leaves the demo visit alone but still clears the session", async () => {
    process.env.ZIFFR_DEMO_ONLY = "1";
    const res = await middleware(withSession("/", `; ziffr-demo=${"a".repeat(32)}`));
    expect(res.headers.get("location")).toBeNull();
    expect(cleared(res)).toBe(2);
  });

  it("in a demo-only Ziffr does not send a leftover session to the confirm page", async () => {
    process.env.ZIFFR_DEMO_ONLY = "1";
    const res = await middleware(withSession("/demo"));
    expect(new URL(res.headers.get("location")!).pathname).toBe("/");
    expect(res.headers.getSetCookie().some((c) => c.startsWith("ziffr-demo="))).toBe(true);
    expect(getClaims).not.toHaveBeenCalled();
  });

  it("elsewhere keeps a real session: it passes and nothing is cleared", async () => {
    const res = await middleware(withSession("/"));
    expect(res.headers.get("location")).toBeNull();
    expect(cleared(res)).toBe(0);
    expect(getClaims).toHaveBeenCalled();
  });

  it("elsewhere sends a request without a session to /login, remembering where it was going", async () => {
    getClaims.mockResolvedValueOnce({ data: { claims: null as never } });
    const res = await middleware(new NextRequest("http://localhost:3000/metrics?x=1"));
    const to = new URL(res.headers.get("location")!);
    expect(to.pathname).toBe("/login");
    expect(to.searchParams.get("next")).toBe("/metrics?x=1");
  });

  it("elsewhere sends a stale session to the confirm page of the demo as before", async () => {
    const res = await middleware(withSession("/demo"));
    expect(new URL(res.headers.get("location")!).pathname).toBe("/demo/confirm");
  });
});

describe("the middleware and the Admin Address (spec 0066)", () => {
  afterEach(() => { delete process.env.ZIFFR_ADMIN_URL; delete process.env.ZIFFR_SITE_URL; });
  const at = (host: string, path: string, headers: Record<string, string> = {}) => middleware(new NextRequest(`http://${host}${path}`, { headers: { host, cookie: "sb-x-auth-token=abc", ...headers } }));
  const set = () => { process.env.ZIFFR_ADMIN_URL = "https://admin.example.com"; process.env.ZIFFR_SITE_URL = "https://app.example.com"; };

  it("unset, serves the panel wherever Ziffr answers", async () => {
    expect((await at("app.example.com", "/installation/users")).status).toBe(200);
  });

  it("set, serves the panel only there, and there nothing but signing in and the panel", async () => {
    set();
    expect((await at("app.example.com", "/installation")).status).toBe(404);
    expect((await at("app.example.com", "/installation/users")).status).toBe(404);
    expect((await at("app.example.com", "/metrics")).status).toBe(200);
    expect((await at("admin.example.com", "/installation/users")).status).toBe(200);
    expect((await at("admin.example.com", "/login")).status).toBe(200);
    for (const path of ["/metrics", "/api/v1/metrics", "/v/abc", "/demo", "/mcp"]) expect((await at("admin.example.com", path)).status).toBe(404);
    expect(new URL((await at("admin.example.com", "/")).headers.get("location")!).pathname).toBe("/installation");
  });

  it("set, does not take a forwarded header's word for it", async () => {
    set();
    expect((await at("app.example.com", "/installation", { "x-forwarded-host": "admin.example.com" })).status).toBe(404);
    expect((await at("app.example.com", "/", { "x-forwarded-host": "admin.example.com" })).status).toBe(404);
  });
});

describe("the headers only the middleware may set", () => {
  const OWN = ["x-ziffr-view-link", "x-ziffr-no-count", "x-ziffr-first-steps", "x-ziffr-use-pack"];
  const matches = (url: string, headers?: Record<string, string>) => unstable_doesMiddlewareMatch({ config, url, headers });
  // What reaches the app: Next lists the request's headers as the middleware left them.
  const passedOn = (res: Response) => (res.headers.get("x-middleware-override-headers") ?? "").split(",");

  it("are removed on paths that end like files too", async () => {
    for (const path of ["/first-steps.png", "/metrics/x.svg", "/flags/x", "/fonts/newsreader/font.css", "/fonts/newsreader/latin.woff2", "/_next/static/x.js"]) {
      expect(matches(path)).toBe(false);
      for (const name of OWN) expect(matches(path, { [name]: "1" })).toBe(true);
      const res = await middleware(new NextRequest(`http://localhost:3000${path}`, { headers: { ...Object.fromEntries(OWN.map((n) => [n, "1"])), accept: "*/*" } }));
      expect(res.headers.get("location")).toBeNull();
      expect(passedOn(res)).toContain("accept");
      for (const name of OWN) expect(passedOn(res)).not.toContain(name);
    }
  });

  it("are removed from a page that does not set them", async () => {
    const res = await middleware(withSession("/metrics", "; other=1"));
    for (const name of OWN) expect(passedOn(res)).not.toContain(name);
  });
});

describe("the Admin Address (spec 0084 B2)", () => {
  const on = () => { process.env.ZIFFR_ADMIN_URL = "https://admin.example.com"; process.env.ZIFFR_SITE_URL = "https://app.example.com"; };
  afterEach(() => { delete process.env.ZIFFR_ADMIN_URL; delete process.env.ZIFFR_SITE_URL; });
  const at = (host: string, path = "/installation", init: { method?: string; origin?: string; forwarded?: string; nonce?: string } = {}) =>
    new NextRequest(`https://${host}${path}`, { method: init.method ?? "GET", headers: { host, cookie: "sb-x-auth-token=abc", ...(init.origin === undefined ? {} : { origin: init.origin }), ...(init.forwarded ? { "x-forwarded-host": init.forwarded } : {}), ...(init.nonce ? { "x-nonce": init.nonce } : {}) } });

  it("sends the strict headers on a page there", async () => {
    on();
    const res = await middleware(at("admin.example.com"));
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-robots-tag")).toContain("noindex");
    expect(res.headers.get("referrer-policy")).toBe("same-origin");
    expect(res.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(res.headers.get("content-security-policy")).toMatch(/'nonce-[A-Za-z0-9+/=]+'/);
  });

  it("uses a new nonce each time", async () => {
    on();
    const a = (await middleware(at("admin.example.com"))).headers.get("content-security-policy");
    const b = (await middleware(at("admin.example.com"))).headers.get("content-security-policy");
    expect(a).not.toBe(b);
  });

  it("refuses a change with no, another or look-alike Origin, and takes its own in any spelling", async () => {
    on();
    for (const origin of [undefined, "null", "https://app.example.com", "https://admin.example.com.evil.test"]) {
      const res = await middleware(at("admin.example.com", "/installation/users", { method: "POST", origin }));
      expect(res.status).toBe(403);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
    for (const origin of ["https://admin.example.com", "https://ADMIN.example.com:443"]) {
      expect((await middleware(at("admin.example.com", "/installation/users", { method: "POST", origin }))).status).not.toBe(403);
    }
  });

  it("refuses a differing forwarded host and a look-alike host", async () => {
    on();
    expect((await middleware(at("admin.example.com", "/installation", { forwarded: "app.example.com" }))).status).toBe(404);
    expect((await middleware(at("admin.example.com.", "/installation"))).status).toBe(404);
    expect((await middleware(at("admin.example.com.evil.test", "/installation"))).status).toBe(404);
  });

  it("leaves the app's own address without these headers and answers not found for the panel", async () => {
    on();
    const page = await middleware(at("app.example.com", "/metrics"));
    expect(page.headers.get("content-security-policy")).toBeNull();
    expect((await middleware(at("app.example.com", "/installation"))).status).toBe(404);
  });

  it("sends the strict headers on the phone notice and on a computer's page with the phone block on", async () => {
    on();
    vi.stubEnv("ZIFFR_PHONE_BLOCK", "1");
    try {
      const mk = (ua: string) => new NextRequest("https://admin.example.com/installation/users", { headers: { host: "admin.example.com", cookie: "sb-x-auth-token=abc", "user-agent": ua } });
      const phone = await middleware(mk("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148"));
      const computer = await middleware(mk("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15"));
      for (const res of [phone, computer]) {
        expect(res.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
        expect(res.headers.get("cache-control")).toBe("no-store");
        expect(res.headers.get("x-robots-tag")).toContain("noindex");
        expect(res.headers.get("referrer-policy")).toBe("same-origin");
      }
    } finally { vi.unstubAllEnvs(); }
  });

  it("does not let the browser choose the nonce", async () => {
    on();
    const res = await middleware(at("admin.example.com", "/installation", { nonce: "evil" }));
    expect(res.headers.get("content-security-policy")).not.toContain("evil");
  });
});

describe("the posts that use a Showcase's one-time links", () => {
  const post = (path: string, origin?: string) => middleware(new NextRequest(`http://localhost:3000${path}`, { method: "POST", headers: origin ? { origin } : {} }));

  it("are taken only from this app's own pages, so another site signs nobody in", async () => {
    for (const path of ["/showcase/enter/go", "/showcase/partner/enter/go"]) {
      expect((await post(path, "https://elsewhere.example")).status).toBe(403);
      expect((await post(path, "null")).status).toBe(403);
      expect((await post(path)).status).toBe(403);
      expect((await post(path, "http://localhost:3000")).status).toBe(200);
    }
  });
});

describe("what a Showcase visit never opens", () => {
  it("includes the Partner screen and everything under it, but not the Showcase front page", () => {
    const blocked = (path: string) => SHOWCASE_BLOCKED.some((r) => r.test(path));
    expect(blocked("/showcase/partner")).toBe(true);
    expect(blocked("/showcase/partner/anything")).toBe(true);
    expect(blocked("/showcase")).toBe(false);
  });

  it("includes Promotions, which writes into another Workspace", () => {
    expect(SHOWCASE_BLOCKED.some((r) => r.test("/settings/promotions"))).toBe(true);
  });
});
