// The workflow file a developer copies (templates/ziffr-github-feed.yml, spec 0096 ticket 6): GLOSSARY: Feed.
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { describe, expect, it } from "vitest";

const text = readFileSync(new URL("../templates/ziffr-github-feed.yml", import.meta.url), "utf8");
const cliSource = readFileSync(new URL("./index.ts", import.meta.url), "utf8") + readFileSync(new URL("./more.ts", import.meta.url), "utf8");
// Names the Feed reads from its environment; the settings code and its messages are the source.
const FEED_ENV = ["ZIFFR_GITHUB_FEED_KEY", "ZIFFR_GITHUB_FEED_URL", "ZIFFR_GITHUB_TRAFFIC_TOKEN", "ZIFFR_GITHUB_SECURITY", "GITHUB_TOKEN"];

describe("the workflow file", () => {
  it("is plain YAML with the three triggers and read-only permissions", () => {
    const doc = parse(text);
    expect(Object.keys(doc.on).sort()).toEqual(["push", "release", "schedule", "workflow_dispatch"]);
    expect(doc.on.workflow_dispatch.inputs.backfill).toBeTruthy();
    expect(doc.permissions).toEqual({ contents: "read", actions: "read" });
  });

  it("fits a Pack copy block (1,900 characters)", () => {
    expect(text.length).toBeLessThanOrEqual(1900);
  });

  it("has no placeholder braces other than GitHub's expressions", () => {
    expect(text.replace(/\$\{\{[^}]*\}\}/g, "")).not.toMatch(/[{}]/);
  });

  it("sets only environment names the Feed reads, and uses only a pinned setup-node", () => {
    const doc = parse(text);
    const step = doc.jobs.send.steps.find((s: { env?: object }) => s.env);
    const names = Object.keys(step.env).filter((n) => n !== "BACKFILL");
    for (const n of names) {
      expect(FEED_ENV).toContain(n);
      expect(cliSource).toContain(n);
    }
    const uses = doc.jobs.send.steps.map((s: { uses?: string }) => s.uses).filter(Boolean);
    expect(uses).toHaveLength(1);
    expect(uses[0]).toMatch(/^actions\/setup-node@[0-9a-f]{40}\b/);
  });

  it("pins the Feed to a version, never prints the key", () => {
    expect(text).toMatch(/^\s*VERSION=\d+\.\d+\.\d+$/m);
    expect(text).toContain('"@ziffr/feed-github@$VERSION" run');
    expect(text).not.toMatch(/echo[^\n]*(KEY|TOKEN)/);
  });
});
