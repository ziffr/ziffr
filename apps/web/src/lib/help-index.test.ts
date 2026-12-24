// The Help panel's data (spec 0050): the search index is current with docs/user-guide and covers every chapter, the route
// table points at real chapters and real pages, and searches find the chapter a person would expect.
// help-index.generated.json is a git-ignored build artifact (apps/web/scripts/help-index.mjs writes it before build, dev,
// test, typecheck and lint, and after install, and vitest.config.ts when the tests start); `pnpm --filter
// @ziffr/web help:index` rebuilds it by hand.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildHelpIndex, chapterSections, plainText, type HelpIndex } from "./help-index-build";
import { HELP_ROUTES, chapterForPath } from "./help-routes";
import { searchHelp } from "./help-search";
import { CHAPTER_FILE, appPath } from "./user-guide-render";

const guideDir = fileURLToPath(new URL("../../../../docs/user-guide", import.meta.url));
const appDir = fileURLToPath(new URL("../app", import.meta.url));
const indexPath = fileURLToPath(new URL("./help-index.generated.json", import.meta.url));
const files = readdirSync(guideDir).filter((f) => CHAPTER_FILE.test(f)).map((name) => ({ name, markdown: readFileSync(join(guideDir, name), "utf8") }));
const built = buildHelpIndex(files);

/** Every page.tsx under the app folder as a route pattern, e.g. `/metrics/[slug]`. */
function pageRoutes(dir = appDir, at = ""): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? pageRoutes(join(dir, e.name), `${at}/${e.name}`) : e.name === "page.tsx" ? [at || "/"] : []);
}

describe("the help index", () => {
  const index = JSON.parse(readFileSync(indexPath, "utf8")) as HelpIndex;
  it("is built from docs/user-guide and equals what the builder makes", () => {
    // The file is ignored by Git and rebuilt before each run: a mismatch means the script and the builder differ.
    expect(index, "help-index.generated.json differs from the builder: run `pnpm --filter @ziffr/web help:index`").toEqual(built);
  });
  it("covers every chapter file, each with sections and a title", () => {
    expect(built.chapters.map((c) => c.slug)).toEqual(files.map((f) => CHAPTER_FILE.exec(f.name)![2]));
    for (const c of index.chapters.filter((c) => c.slug !== "words-in-ziffr")) {
      expect(c.title, c.slug).not.toBe("");
      expect(c.sections.length, c.slug).toBeGreaterThan(0);
    }
  });
  it("stays small enough to ship", () => {
    // Each section is cut to a fixed length, so this grows only with the number of sections.
    expect(readFileSync(indexPath, "utf8").length).toBeLessThan(400_000);
  });
  it("keeps code and tables out of the text", () => {
    expect(plainText("Before\n\n```sh\nrm -rf /\n```\n\n| a | b |\n| - | - |\n\nAfter **bold** [link](x.md)")).toBe("Before\nAfter bold link");
    const s = chapterSections("# T\n\nLead.\n\n## One\n\n```\n## not a heading\n```\n\ntext\n\n### Two\n\nmore", "T");
    expect(s.map((x) => [x.id, x.heading, x.text])).toEqual([["", "T", "Lead."], ["one", "One", "text"], ["two", "Two", "more"]]);
  });
});

describe("the guide's app: links", () => {
  it("each name a page of the app by its fixed path", () => {
    const pages = new Set(pageRoutes().filter((p) => !p.includes("[")));
    // Inline links and reference definitions alike.
    const links = files.flatMap((f) => [...f.markdown.matchAll(/(?:\]\(|\]:\s*)<?(app:[^)>\s]*)/gi)].map((m) => [f.name, m[1]]));
    expect(links.length).toBeGreaterThan(0);
    for (const [name, href] of links) expect(pages.has(appPath(href) ?? ""), `${name}: ${href} is no page of the app`).toBe(true);
  });
});

describe("the route table", () => {
  it("points only at chapters that exist", () => {
    const slugs = new Set(built.chapters.map((c) => c.slug));
    for (const [prefix, slug] of HELP_ROUTES) expect(slugs.has(slug), `${prefix} → ${slug}`).toBe(true);
  });
  it("lists only routes that exist as pages", () => {
    const pages = pageRoutes();
    for (const [prefix] of HELP_ROUTES) {
      const exists = pages.some((p) => p === prefix || p.startsWith(prefix + "/"));
      expect(exists, `${prefix} has no page`).toBe(true);
    }
  });
  it("matches the longest prefix", () => {
    expect(chapterForPath("/")).toBe("getting-started");
    expect(chapterForPath("/metrics/revenue/2026-03")).toBe("metrics");
    expect(chapterForPath("/settings/starter-kits")).toBe("starter-kits");
    expect(chapterForPath("/settings/profile")).toBe("your-settings");
    expect(chapterForPath("/settings/keys")).toBe("connections-and-data");
    for (const p of ["/paste-values", "/send", "/submit/abc", "/metrics/new/from-file"]) expect(chapterForPath(p), p).toBe("adding-values");
    for (const p of ["/team", "/audit", "/content", "/settings/usage"]) expect(chapterForPath(p), p).toBe("members-and-access");
    for (const p of ["/connectors/coming-in", "/sources", "/settings/tags", "/inbox"]) expect(chapterForPath(p), p).toBe("connections-and-data");
    // The Setup Guide opens the chapter that describes it, the page and its steps alike (spec 0052).
    expect(chapterForPath("/setup")).toBe("getting-started");
    expect(chapterForPath("/setup/anything")).toBe("getting-started");
    expect(chapterForPath("/settingsx")).toBeNull();
    expect(chapterForPath("/guide/metrics")).toBeNull();
  });
});

describe("searching the help", () => {
  const index = JSON.parse(readFileSync(indexPath, "utf8")) as HelpIndex;
  it("finds the chapter a person would expect", () => {
    expect(searchHelp(index, "starter kit marketplace")[0]?.chapter).toBe("starter-kits");
    expect(searchHelp(index, "paste values spreadsheet")[0]?.chapter).toBe("adding-values");
    expect(searchHelp(index, "setup guide about you")[0]?.chapter).toBe("getting-started");
    expect(searchHelp(index, "audit log")[0]?.chapter).toBe("members-and-access");
    expect(searchHelp(index, "deck theme").some((h) => h.chapter === "decks-and-themes")).toBe(true);
  });
  it("needs every word, returns nothing for nothing, and snippets stay short", () => {
    expect(searchHelp(index, "zzzqqq")).toEqual([]);
    expect(searchHelp(index, "  ")).toEqual([]);
    for (const h of searchHelp(index, "metric")) expect(h.snippet.length).toBeLessThan(200);
  });
});
