// The Page View Script's rules (GLOSSARY): off unless set, and nothing secret is ever counted or reported.
import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { countedAddress, countedReferrer, FIXED_PAGES, hideReferrer, MASKED_PAGES, maskedPath, openedFrom, pageViewSetting, uncounted } from "./page-views";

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

describe("names and ids", () => {
  it("never leave the browser, and the section stays", () => {
    expect(countedAddress(`${SITE}/metrics/salary-of-ann?tab=x#y`)).toBe(`${SITE}/metrics/:metric`);
    expect(maskedPath("/metrics/salary-of-ann/2026-01/")).toBe("/metrics/:metric/:period");
    expect(maskedPath("/metrics/offered/abc")).toBe("/metrics/offered/:metric");
    expect(maskedPath("/dashboards/12/snapshots/34")).toBe("/dashboards/:dashboard/snapshots/:snapshot");
    expect(maskedPath("//decks//12")).toBe("/decks/:deck");
    expect(maskedPath("/metrics/new")).toBe("/metrics/new");
    expect(maskedPath("/metrics")).toBe("/metrics");
    expect(maskedPath("/")).toBe("/");
    expect(maskedPath("/metrics/a/b/c")).toBe("/metrics/:other");
    expect(maskedPath("/Acme-revenue")).toBe("/:other");
  });
  it("stay masked on a second look", () => {
    for (const p of [...MASKED_PAGES, "/metrics/:other", "/:other"]) expect(maskedPath(p)).toBe(p);
  });
});

// A new page has to be listed in lib/page-views.ts (fixed or masked), or it is reported as `:other`.
describe("page routes", () => {
  const app = path.join(__dirname, "../app");
  const pages = (readdirSync(app, { recursive: true }) as string[])
    .filter((f) => path.basename(f) === "page.tsx").map((f) => `/${path.dirname(f).split(path.sep).join("/")}`.replace(/^\/\.$/, "/"))
    .filter((p) => !uncounted(p));
  it("without a changing part are each listed", () => {
    expect(pages.filter((p) => !p.includes("[")).sort()).toEqual([...FIXED_PAGES].sort());
  });
  it("with a changing part are each masked", () => {
    const shape = (p: string) => p.replace(/\[[^\]]+\]|:[a-z]+/g, "*");
    expect(pages.filter((p) => p.includes("[")).map(shape).sort()).toEqual(MASKED_PAGES.map(shape).sort());
  });
});
