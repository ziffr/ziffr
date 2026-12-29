// The GitHub repository Pack (packs/github-repository.pack.json, spec 0096 ticket 5): GLOSSARY: Pack, Feed, Breakdown.
// Its Metrics must be the ones this Feed fills, or the Feed would find nothing to send to.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { METRICS } from "./index.js";

type Entry = { key: string; comesFrom?: { by: string }; metric: { name: string; description?: string; calculationNote?: string; period: string; sources?: string[] } };
const pack = JSON.parse(readFileSync(new URL("../../../packs/github-repository.pack.json", import.meta.url), "utf8")) as {
  contents: { metrics: Entry[]; dashboards: { template: { slots: { suggests: string }[] } }[]; decks: { template: { slots: { suggests: string }[] } }[]; workflows: unknown[] };
  setUp: { next: { text: string; copy?: string; link?: string }[] };
};
// The slug a Metric gets in a Workspace is made from its name, as the app does when it makes a Metric.
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const template = readFileSync(new URL("../templates/ziffr-github-feed.yml", import.meta.url), "utf8");

describe("the GitHub repository Pack", () => {
  it("has a Metric for every figure of the Feed, with the slug the Feed sends to, and none for the dependency alerts or CI checkouts", () => {
    // CI checkouts is added by hand: it only helps beside the traffic figures, with a calculated Metric.
    const optional: string[] = [METRICS.dependencyAlerts.slug, METRICS.ciCheckouts.slug];
    const wanted = Object.values(METRICS).filter((m) => !optional.includes(m.slug)).map((m) => m.slug);
    expect(pack.contents.metrics.map((e) => slugify(e.metric.name)).sort()).toEqual(wanted.sort());
    expect(pack.contents.metrics.map((e) => e.key).sort()).toEqual(wanted.map((s) => s.replace(/^github-/, "")).sort());
  });

  it("says for every Metric what is counted and how it is calculated", () => {
    for (const { key, metric } of pack.contents.metrics) {
      expect(metric.description?.length, key).toBeGreaterThan(10);
      // The note names the sender; the generic sentence alone would say nothing about the figure.
      expect(metric.calculationNote?.length, key).toBeGreaterThan(200);
      expect(metric.calculationNote?.length, key).toBeLessThanOrEqual(1000);
    }
  });

  it("takes every number from the Feed: sent by a system, through the API Source, nobody asked", () => {
    for (const e of pack.contents.metrics) {
      expect(e.comesFrom?.by, e.key).toBe("system");
      expect(e.metric.sources, e.key).toEqual(["api"]);
    }
  });

  it("every Slot of every dashboard names a Metric of the Pack", () => {
    const keys = new Set(pack.contents.metrics.map((e) => e.key));
    const used = new Set<string>();
    for (const d of pack.contents.dashboards) for (const s of d.template.slots) { expect(keys.has(s.suggests), s.suggests).toBe(true); used.add(s.suggests); }
    expect([...keys].filter((k) => !used.has(k))).toEqual([]);
  });

  it("brings a deck whose Slots are Metrics of the Pack, and a Workflow, so nothing is made by hand", () => {
    const keys = new Set(pack.contents.metrics.map((e) => e.key));
    for (const s of pack.contents.decks[0].template.slots) expect(keys.has(s.suggests), s.suggests).toBe(true);
    expect(pack.contents.workflows).toHaveLength(1);
  });

  it("tells the developer five steps, and the file to copy is the workflow file itself", () => {
    const { next } = pack.setUp;
    expect(next).toHaveLength(5);
    expect(next.filter((s) => s.copy)).toEqual([expect.objectContaining({ copy: template })]);
    expect(template.length).toBeLessThanOrEqual(2000);
    expect(next[0].text).toContain("ZIFFR_FEED_KEY");
    expect(JSON.stringify(next)).not.toContain("{feedKey}");
    expect(next.find((s) => s.link)?.link).toBe("https://github.com/ziffr/ziffr/blob/main/docs/guides/github-feed.md");
  });
});
