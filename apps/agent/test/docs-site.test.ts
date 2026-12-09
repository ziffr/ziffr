import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { docsUrl, GUIDE_PAGES, PACKAGE_PAGES, sourceLinks, titlesFromChunks } from "../src/docs-site.ts";

const sync = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../docs/scripts/sync.mjs"), "utf8");

describe("docs.ziffr.net addresses", () => {
  it("maps real corpus files the way the docs sync files them", () => {
    expect(docsUrl("docs/user-guide/01-what-ziffr-is.md")).toBe("https://docs.ziffr.net/getting-started/what-ziffr-is/");
    expect(docsUrl("docs/user-guide/07-getting-started.md")).toBe("https://docs.ziffr.net/getting-started/getting-started/");
    expect(docsUrl("docs/user-guide/10-metrics.md")).toBe("https://docs.ziffr.net/user-guide/metrics/");
    expect(docsUrl("docs/guides/self-hosting.md")).toBe("https://docs.ziffr.net/self-hosting/self-hosting/");
    expect(docsUrl("docs/guides/slack.md")).toBe("https://docs.ziffr.net/connect/slack/");
    expect(docsUrl("docs/guides/feeds.md")).toBe("https://docs.ziffr.net/feeds/guide/");
    expect(docsUrl("docs/automations/hubspot-feed.md")).toBe("https://docs.ziffr.net/webhooks/automation-hubspot-feed/");
    expect(docsUrl("docs/automations/README.md")).toBe("https://docs.ziffr.net/webhooks/automation-templates/");
    expect(docsUrl("packages/mcp/README.md")).toBe("https://docs.ziffr.net/mcp/package/");
    expect(docsUrl("GLOSSARY.md")).toBe("https://docs.ziffr.net/contributing/glossary/");
    expect(docsUrl("docs/reference/api.md")).toBe("https://docs.ziffr.net/api/reference/");
  });
  it("gives no address to allowed files the site does not show, and none to anything outside the allow-list", () => {
    expect(docsUrl("docs/reference/workspace-export.md")).toBeNull();
    expect(docsUrl("packages/figures/README.md")).toBeNull();
    expect(docsUrl("docs/guides/not-a-page.md")).toBeNull();
    expect(docsUrl("docs/specs/0099-sales-agent.md")).toBeNull();
    expect(docsUrl("../etc/passwd")).toBeNull();
    expect(docsUrl("docs/user-guide/README.md")).toBeNull();
  });
  it("keeps title only for a file without a page and drops paths outside the allow-list", () => {
    const titles = titlesFromChunks([{ path: "docs/reference/workspace-export.md", heading: "Workspace export" }, { path: "docs/guides/slack.md", heading: "Slack" }]);
    expect(sourceLinks(["docs/guides/slack.md", "docs/reference/workspace-export.md", "docs/specs/0099-sales-agent.md", "docs/guides/slack.md", "/etc/passwd"], titles)).toEqual([
      { title: "Slack", url: "https://docs.ziffr.net/connect/slack/" },
      { title: "Workspace export" },
    ]);
  });
  it("uses the same tables as apps/docs/scripts/sync.mjs", () => {
    for (const [name, [section, slug]] of Object.entries(GUIDE_PAGES)) expect(sync).toContain(`${/^[a-z]+$/.test(name) ? name : JSON.stringify(name)}: ["${section}", "${slug}"]`);
    for (const [name, [section, slug]] of Object.entries(PACKAGE_PAGES)) expect(sync).toContain(`["${name}", "${section}", "${slug}"]`);
    expect(Object.keys(GUIDE_PAGES).length).toBe((/const guides = \{([\s\S]*?)\n\};/.exec(sync)?.[1].match(/"?[\w-]+"?: \[/g) ?? []).length);
    expect(sync).toContain('[1, 2, 3, 7].includes(n) ? "getting-started" : "user-guide"');
  });
});
