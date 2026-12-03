// Phone sees only phone pages, links (#1937): every Desktop-first route a phone-rendered link names is behind
// PhoneAwareLink or the hides() check, and the same rule keeps a computer, and the block off, unchanged.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { phoneHidesRoute } from "./phone-block";
import { ROUTE_TIERS } from "./route-tiers";

// Every file that links a phone-first or phone-ok screen to a Desktop-first route, with the routes it names.
const SOURCES: [string, string[]][] = [
  ["app/actions/[id]/page.tsx", ["/workflows"]],
  ["app/dashboards/start-screen.tsx", ["/metrics/new", "/settings/packs"]],
  ["app/first-steps/screens/workspace.tsx", ["/welcome/import"]],
  ["app/metrics/[slug]/analysis-tab.tsx", ["/analyze"]],
  ["app/metrics/[slug]/fill-past.tsx", ["/paste-values", "/connectors/send"]],
  ["app/metrics/[slug]/history-tab.tsx", ["/paste-values"]],
  ["app/metrics/[slug]/metric-toolbar.tsx", ["/analyze", "/metrics/new"]],
  ["app/metrics/[slug]/page.tsx", ["/connectors/sources"]],
  ["app/metrics/page.tsx", ["/paste-values", "/metrics/new"]],
  ["app/settings/library/recipes-section.tsx", ["/settings/library/playground"]],
  ["app/settings/release-lists/release-lists.tsx", ["/metrics/new"]],
  ["app/setup/ways.tsx", ["/paste-values"]],
  ["components/add-widget.tsx", ["/metrics/new"]],
  ["components/invite-lock.tsx", ["/metrics/new"]],
  ["components/metric-workflow.tsx", ["/workflows"]],
  ["components/pool.tsx", ["/metrics/new"]],
  ["app/changes/page.tsx", ["/decks/1"]],
  ["app/settings/usage/page.tsx", ["/decks/1"]],
  ["app/settings/library/page.tsx", ["/settings/packs"]],
  ["decks/slide-notice.tsx", ["/installation/feature-access"]],
];
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

describe("links from phone screens to Desktop-first pages", () => {
  it("each named route is Desktop-first, so a phone must not be linked to it", () => {
    for (const [, routes] of SOURCES) for (const r of routes) expect(phoneHidesRoute(r, true, true), r).toBe(true);
  });

  it("no source still links one with a bare Link", () => {
    for (const [file] of SOURCES) {
      const src = read(file);
      expect(src, file).toMatch(/PhoneAwareLink|hides\(/);
      expect(src, file).not.toMatch(/<Link [^>]*href=[{"`]+\/?(decks|workflows|connectors\/(send|sources|who)|settings\/packs|analyze|metrics\/new|paste-values|welcome\/import|installation)/);
    }
  });

  it("is only a phone with the block on; a computer or the block off lists everything", () => {
    const desktop = Object.entries(ROUTE_TIERS).filter(([, t]) => t === "desktop-first").map(([r]) => r.replace(/\[[^\]]+\]/g, "1"));
    for (const r of desktop) {
      expect(phoneHidesRoute(r, true, false), r).toBe(false);
      expect(phoneHidesRoute(r, false, true), r).toBe(false);
      expect(phoneHidesRoute(r, true, true), r).toBe(true);
    }
  });
});
