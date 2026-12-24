// The Page View Script's rules (GLOSSARY): off unless set, and nothing secret is ever counted or reported.
import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { countedAddress, countedReferrer, hideReferrer, openedFrom, pageViewSetting, uncounted } from "./page-views";

const SITE = "https://ziffr.example.com";
const set = (script?: string, domain?: string) => pageViewSetting({ ZIFFR_PAGE_VIEW_SCRIPT: script, ZIFFR_PAGE_VIEW_DOMAIN: domain }, SITE);

describe("pageViewSetting", () => {
  it("is off unless set", () => {
    expect(set()).toBeNull();
    expect(set("  ")).toBeNull();
  });
  it("takes the Installation's host unless a domain is given", () => {
    expect(set("https://plausible.example/js/script.manual.js")).toEqual({ src: "https://plausible.example/js/script.manual.js", domain: "ziffr.example.com" });
    expect(set("https://plausible.io/js/pa-Ab_1-2.js", "a.example")?.domain).toBe("a.example");
  });
  it("refuses other addresses, among them scripts that report whole addresses by themselves", () => {
    for (const bad of ["http://p.example/js/script.manual.js", "https://u:p@p.example/js/script.manual.js", "script.manual.js", "https://p.example/js/script.js", "https://p.example/js/script.manual.outbound-links.js"]) {
      expect(set(bad)).toBeNull();
    }
    expect(set("https://p.example/js/script.manual.js", "a b")).toBeNull();
  });
  it("refuses a script on the Installation's own origin or the Admin Address", () => {
    expect(set(`${SITE}/js/script.manual.js`, "a.example")).toBeNull();
    const env = { ZIFFR_PAGE_VIEW_SCRIPT: "https://admin.example.com/js/script.manual.js" };
    expect(pageViewSetting(env, SITE, "https://admin.example.com")).toBeNull();
    expect(pageViewSetting(env, SITE)).not.toBeNull();
  });
});

describe("the referrer", () => {
  it("is blanked for the script and kept for the Back button", () => {
    const doc = { referrer: `${SITE}/metrics` };
    expect(openedFrom(doc)).toBe(`${SITE}/metrics`);
    expect(hideReferrer(doc, SITE)).toBe("");
    expect(doc.referrer).toBe("");
    expect(openedFrom(doc)).toBe(`${SITE}/metrics`);
  });
});

describe("what is never counted", () => {
  it("covers every address with a secret or a personal token, whatever its spelling", () => {
    for (const p of ["/v/abc", "/v/open/k", "/invite/t", "/submit/c", "/submit/all/c", "/schedule/submit/s", "/print-pass/1", "/cal/x.ics", "/r", "/r/in", "/act", "/send", "/api/confirm-reply/t", "/auth/callback", "/oauth/authorize", "/showcase/enter", "/V/abc", "//invite/t", "/%69nvite/t", "/%"]) {
      expect(uncounted(p), p).toBe(true);
    }
    for (const p of ["/", "/metrics", "/actions", "/schedule", "/sources", "/reports", "/login"]) expect(uncounted(p), p).toBe(false);
  });
  it("drops query and fragment, and our own referrer", () => {
    expect(countedAddress(`${SITE}/login?next=/invite/secret#x`)).toBe(`${SITE}/login`);
    expect(countedAddress(`${SITE}/invite/secret`)).toBeNull();
    expect(countedReferrer(`${SITE}/invite/secret`, SITE)).toBe("");
    expect(countedReferrer("https://news.example/a?t=1", SITE)).toBe("https://news.example/");
    expect(countedReferrer("", SITE)).toBe("");
  });
});

// A new route with a changing part has to be decided here: counted (its ids open nothing by themselves) or not.
const COUNTED_DYNAMIC = [
  "/actions/[id]", "/actions/deck/[id]", "/actions/share/[id]", "/connectors/apps/[app]", "/connectors/going-out/exports/[id]",
  "/dashboards/[id]", "/dashboards/[id]/present", "/dashboards/[id]/snapshots/[sid]", "/decks/[id]", "/decks/[id]/present", "/decks/[id]/print",
  "/decks/[id]/slides", "/decks/own-powerpoint/[id]", "/decks/own-powerpoint/[id]/check", "/guide/[chapter]", "/hierarchies/[id]",
  "/hierarchies/items/[itemId]", "/installation/users/[id]", "/installation/users/[id]/delete", "/installation/workspaces/[id]",
  "/metrics/[slug]", "/metrics/[slug]/[period]", "/metrics/offered/[id]", "/settings/starter-kits/drafts/[id]", "/settings/starter-kits/drafts/[id]/about",
  "/settings/starter-kits/drafts/[id]/preview", "/settings/starter-kits/drafts/[id]/publish", "/settings/starter-kits/drafts/[id]/publish/send",
  "/settings/starter-kits/drafts/[id]/questions", "/stories/[id]", "/use-pack/[ref]", "/use-pack/[ref]/[task]", "/welcome/import/[id]",
];

describe("page routes with a changing part", () => {
  it("are each decided", () => {
    const app = path.join(__dirname, "../app");
    const pages = (readdirSync(app, { recursive: true }) as string[])
      .filter((f) => f.endsWith("page.tsx") && f.includes("[")).map((f) => `/${path.dirname(f).split(path.sep).join("/")}`);
    expect(pages.filter((p) => !uncounted(p) && !COUNTED_DYNAMIC.includes(p))).toEqual([]);
  });
});
