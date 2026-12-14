// Phone sees only phone pages (#1922; spec 0055; GLOSSARY: Route Tier): walks every page of ROUTE_TIERS through the real
// middleware with a realistic address and a phone User-Agent, so the pages a test Workspace cannot open (Installation
// settings, Pack Drafts, import, the Playground) are held to the same rule as the rest. Usability, not access control.
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { desktopScreen } from "@ziffr/core/desktop-screens";
import { middleware } from "./middleware";
import { noticeFor } from "./lib/phone-block";
import { ROUTE_TIERS } from "./lib/route-tiers";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36";
const IPAD = "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1";
const DESKTOP = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120 Safari/537.36";
const UUID = "0f8fad5b-d9cb-469f-a165-70867728950e";

/** A real-looking address for a route: Pack Drafts and the import take a UUID, the rest a number or a word. */
const address = (route: string) => route.replace(/\[id\]/, route.startsWith("/settings/starter-kits/drafts") || route.startsWith("/welcome/import") || route.startsWith("/decks/own-powerpoint") ? UUID : "12").replace(/\[[^\]]+\]/g, "abc");

const ask = (path: string, userAgent: string, headers: Record<string, string> = {}) =>
  middleware(new NextRequest(`http://localhost:3000${path}`, { headers: { "user-agent": userAgent, ...headers } }));
const noticed = (res: Awaited<ReturnType<typeof ask>>) => res.headers.get("x-middleware-rewrite") === "http://localhost:3000/phone-notice";

afterEach(() => vi.unstubAllEnvs());

describe("phone sees only phone pages: every route through the middleware", () => {
  const routes = Object.entries(ROUTE_TIERS);

  it("shows a phone the notice for exactly the Desktop-first pages, at an address like a real one", async () => {
    vi.stubEnv("ZIFFR_PHONE_BLOCK", "1");
    vi.stubEnv("ZIFFR_DEMO_ONLY", "1");
    for (const [route, tier] of routes) {
      for (const [ua, hint] of [[IPHONE, {}], [ANDROID, {}], [DESKTOP, { "sec-ch-ua-mobile": "?1" }]] as const) {
        expect(noticed(await ask(address(route), ua, hint)), `${route} (${tier}) on ${ua.slice(0, 30)}`).toBe(tier === "desktop-first");
      }
    }
  });

  it("never rewrites a computer or a tablet, whatever the page", async () => {
    vi.stubEnv("ZIFFR_PHONE_BLOCK", "1");
    vi.stubEnv("ZIFFR_DEMO_ONLY", "1");
    for (const [route] of routes) {
      for (const ua of [DESKTOP, IPAD]) expect(noticed(await ask(address(route), ua)), `${route} on ${ua.slice(0, 20)}`).toBe(false);
    }
  });

  it("keeps a Desktop-first page blocked with a query string, and the notice itself is never rewritten", async () => {
    vi.stubEnv("ZIFFR_PHONE_BLOCK", "1");
    vi.stubEnv("ZIFFR_DEMO_ONLY", "1");
    expect(noticed(await ask("/workflows?id=3", IPHONE))).toBe(true);
    expect(noticed(await ask("/installation/users/abc?tab=1", IPHONE))).toBe(true);
    expect(noticed(await ask("/phone-notice", IPHONE))).toBe(false);
  });

  it("has the words of the notice (name and why) for every Desktop-first page", () => {
    for (const [route, tier] of routes) {
      if (tier !== "desktop-first") continue;
      const path = address(route);
      expect(desktopScreen(path), `${route} has no desktop-screens.ts entry`).not.toBeNull();
      expect(noticeFor(path).name, route).toBeTruthy();
    }
  });
});
