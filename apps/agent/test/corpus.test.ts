import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { chunkMarkdown } from "../src/chunks.ts";
import { docsUrl } from "../src/docs-site.ts";
import { ALLOW_LIST, isAllowed, listCorpus } from "../src/corpus.ts";
import { buildDigest, SECTIONS, condense, type PlansBlock } from "../src/digest.ts";
import { DIGEST_MAX_TOKENS, estimateTokens } from "../src/tokens.ts";

const root = resolve(import.meta.dirname, "../../..");
const plans: PlansBlock = JSON.parse(readFileSync(resolve(import.meta.dirname, "../content/plans.json"), "utf8"));
const read = (p: string): string => readFileSync(resolve(root, p), "utf8");

describe("corpus allow-list", () => {
  it("accepts published docs", () => {
    for (const p of ["docs/user-guide/10-metrics.md", "docs/guides/packs.md", "docs/reference/api.md", "docs/automations/slack.md", "GLOSSARY.md", "packages/sdk/README.md"]) expect(isAllowed(p), p).toBe(true);
  });
  it("refuses everything else", () => {
    for (const p of ["docs/specs/0099-sales-agent.md", "docs/adr/0001.md", "docs/security/threat-model.md", "docs/reviews/x.md", "docs/brand/x.md", "CHANGELOG.md", "docs/guides/examples/a.md", "docs/automations/x/y.md",
      // allowed-looking but not published on docs.ziffr.net (not in the docs sync tables)
      "docs/reference/cloud-api.md", "docs/reference/license-format.md", "docs/reference/marketplace.md", "docs/reference/calculations.md", "docs/guides/analytics.md", "docs/guides/methods.md", "docs/guides/side-panel.md", "docs/guides/pack-creators.md", "packages/figures/README.md", "docs/user-guide/README.md",
      "docs/reference/metric.schema.json", "docs/guides/security-notes.md", "packages/sdk/CHANGELOG.md", "packages/sdk/src/README.md", "../secrets.md", "/etc/passwd", "docs/user-guide/../specs/a.md", "AGENTS.md"]) expect(isAllowed(p), p).toBe(false);
  });
  it("lists only allowed files, none with security in the path, from the real repository", () => {
    const files = listCorpus(root);
    expect(files.length).toBeGreaterThan(50);
    for (const f of files) {
      expect(isAllowed(f), f).toBe(true);
      expect(f.toLowerCase()).not.toContain("security");
      expect(/^(docs\/(specs|adr|security|reviews|brand)\/)/.test(f)).toBe(false);
    }
    expect(ALLOW_LIST.length).toBe(6);
    // Only pages the docs site publishes: every corpus file has an address there.
    for (const f of files) expect(docsUrl(f), f).not.toBeNull();
  });
  it("draws every digest section and every chunk only from allowed files", () => {
    for (const s of SECTIONS) for (const [p] of s.files) expect(isAllowed(p), p).toBe(true);
    const digest = buildDigest(read, plans, "faq");
    expect(digest).not.toMatch(/docs\/(specs|adr|security|reviews|brand)\//);
    expect(digest).not.toContain("apps/web/src");
    for (const f of listCorpus(root)) for (const c of chunkMarkdown(f, read(f))) expect(isAllowed(c.path)).toBe(true);
  });
});

describe("digest size", () => {
  it("is under 100k tokens and inside the 30-70k aim (offline estimate)", () => {
    const n = estimateTokens(buildDigest(read, plans, "faq"));
    expect(n).toBeLessThan(DIGEST_MAX_TOKENS);
    expect(n).toBeGreaterThan(30_000);
    expect(n).toBeLessThan(70_000);
  });
  it("condense keeps headings and respects the budget", () => {
    const md = `# A\n\nfirst\n\n${"para ".repeat(400)}\n\n## B\n\nsecond\n\n${"more ".repeat(400)}`;
    const out = condense(md, 700);
    expect(out).toContain("# A");
    expect(out).toContain("## B");
    expect(out.length).toBeLessThanOrEqual(1100);
  });
  it("quotes the published prices", () => {
    expect(plans.plans.map((p) => [p.name, p.pricePerMonth, p.pricePerYear])).toEqual([["Free", 0, 0], ["Founder", 9, 90], ["Team", null, null], ["Business", null, null]]);
    expect(plans.plans[1]?.limits[0]).toBe("3 Workspaces");
  });
});
