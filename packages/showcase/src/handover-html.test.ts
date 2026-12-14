// The customer handover page (GLOSSARY: Showcase File): built from the example with a brief, and never raw HTML from the file.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkShowcaseText } from "./check.js";
import { handoverHtml, safeOrigin, seriesOf } from "./handover-html.js";
import { run } from "./run.js";

const dir = fileURLToPath(new URL("../examples/fund-with-brief/", import.meta.url));
const load = () => checkShowcaseText(readFileSync(join(dir, "showcase.json"), "utf8"), { readFile: (p) => new Uint8Array(readFileSync(join(dir, p))) });
const fund = load().expanded!;
const html = handoverHtml(fund);

describe("handoverHtml", () => {
  it("the example with a brief is a valid file", () => expect(load().mistakes).toEqual([]));

  it("opens with the requirement list, then arrival, workflows, who gets what, suggestion, still open and next steps", () => {
    const at = ["What you asked for", "How your numbers arrive", "What happens to a number", "Who gets what", "Our suggestion", "Still open", "Next steps"].map((h) => html.indexOf(h));
    expect(at.every((i) => i > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(html).toContain(">R1<");
    expect(html).toContain("Must");
    expect(html).toContain("Not set up yet: A direct accounting link");
    expect(html).toContain("O1");
    expect(html).toContain("2026-12-18");
    expect(html).toContain("Three working days after month end.");
  });

  it("gives every configured item a Change this link to a real screen of the Showcase's own https address", () => {
    const own = handoverHtml(fund, { baseUrl: "https://showcase.ziffr.net/" });
    expect(own).toMatch(/href="https:\/\/showcase\.ziffr\.net\/metrics\/[a-z0-9-]+"/);
    expect(own).toContain('href="https://showcase.ziffr.net/workflows"');
    expect(own).toContain('href="https://showcase.ziffr.net/dashboards"');
    expect(own).not.toContain("?workspace=");
    expect(html).toContain('href="https://showcase.example.invalid/');
  });

  it("uses only an https origin for links: anything else falls back to the placeholder", () => {
    for (const bad of ["http://evil.example", "javascript:alert(1)", "https://u:p@evil.example", '"><script>', "not an address"]) {
      const out = handoverHtml(fund, { baseUrl: bad });
      expect(out).toContain('href="https://showcase.example.invalid/');
      expect(out).not.toMatch(/evil\.example|javascript:|<script/);
    }
    expect(safeOrigin("https://showcase.ziffr.net/some/path?x=1")).toBe("https://showcase.ziffr.net");
  });

  it("draws the charts from the file's own numbers, seeded as the build seeds them", () => {
    const w = fund.workspaces[0]!;
    const m = { id: "x", name: "X", values: [1, 2, 4] } as (typeof w.metrics)[number];
    expect(seriesOf(w, m)).toEqual([1, 2, 4]);
    expect(seriesOf(w, { ...m, points: [{ at: 1, value: 9 }] } as typeof m)).toEqual([1, 9, 4]);
    expect(seriesOf(w, { id: "t", name: "T", totalOf: ["a", "b"] } as typeof m)).toEqual([]);
    const two = { ...w, metrics: [{ id: "a", name: "A", values: [1, 2] }, { id: "b", name: "B", values: [10, 20] }] } as typeof w;
    expect(seriesOf(two, { id: "t", name: "T", totalOf: ["a", "b"] } as typeof m)).toEqual([11, 22]);
    const gen = { id: "g", name: "G", periods: 12 } as typeof m;
    expect(seriesOf(w, gen)).toHaveLength(12);
    expect(seriesOf(w, gen)).toEqual(seriesOf(w, gen));
  });

  it("has a print stylesheet that keeps the Theme and sends no request", () => {
    expect(html).toContain("@media print");
    expect(html).toContain("print-color-adjust:exact");
    expect(html).not.toMatch(/https?:\/\/[^"' <]*\.(woff2?|css|js)|<link|<script|@import/);
  });

  it("is standalone: no script, no outside address to fetch, the Theme's accent colour", () => {
    expect(html).not.toMatch(/<script|<link|src="http|url\(http|@import/);
    expect(html).toContain("--accent:#1F4E79");
  });

  it("never prints a seed, a comment or meta.note", () => {
    expect(html).not.toMatch(/seed|brief:|structure:/i);
  });

  it("escapes every text from the file, and refuses a bad colour or logo", () => {
    const evil = structuredClone(fund);
    const x = '<img src=x onerror=alert(1)>"\'&';
    evil.organisation.name = x;
    evil.meta = { name: x };
    evil.workspaces[0]!.name = x;
    evil.workspaces[0]!.metrics[0]!.name = x;
    evil.workspaces[0]!.metrics[0]!.formula = x;
    evil.brief!.requirements![0]!.text = x;
    evil.brief!.openQuestions![0]!.owner = x;
    evil.brief!.openQuestions![0]!.assumption = x;
    evil.brief!.coverage![6]!.gap = x;
    evil.themes![0]!.colors = { accent: "#fff;}</style><script>alert(1)</script>" };
    const out = handoverHtml(evil, { logoDataUri: 'data:image/png;base64,AAA"><script>alert(1)</script>' });
    expect(out).not.toContain("<img src=x");
    expect(out).not.toMatch(/<script/i);
    expect(out).toContain("&lt;img src=x onerror=alert(1)&gt;&quot;&#39;&amp;");
    expect(out).toContain("--accent:#1F4E79");
    expect(out).not.toContain("<img src=\"data:");
  });

  it("escapes a hostile Metric name in the link and the label", () => {
    const evil = structuredClone(fund);
    evil.workspaces[0]!.metrics[0]!.name = '"><img src=x onerror=1>';
    const out = handoverHtml(evil, { baseUrl: "https://showcase.ziffr.net" });
    expect(out).not.toContain("<img src=x");
    expect(out).toContain('href="https://showcase.ziffr.net/metrics/img-src-x-onerror-1"');
  });

  it("accepts a PNG data address for the logo", () => {
    expect(handoverHtml(fund, { logoDataUri: "data:image/png;base64,iVBORw0KGgo=" })).toContain('<img src="data:image/png;base64,iVBORw0KGgo="');
  });

  it("is printed by `handover <folder> --html`, with the logo of the folder", () => {
    const r = run(["handover", dir, "--html"]);
    expect(r.code).toBe(0);
    expect(r.out[0]).toContain("<!doctype html>");
    expect(r.out[0]).toContain('<img src="data:image/png;base64,');
  });

  it("takes --base as the https address for the links, and refuses another", () => {
    expect(run(["handover", dir, "--html", "--base", "https://showcase.ziffr.net"]).out[0]).toContain('href="https://showcase.ziffr.net/');
    expect(run(["handover", dir, "--html", "--base", "http://x.example"]).code).toBe(2);
    expect(run(["handover", dir, "--html", "--base"]).code).toBe(2);
  });

  it("works on a file with no brief", () => {
    const plain = checkShowcaseText(readFileSync(join(dir, "../../../../docs/guides/examples/showcases/fund/showcase.json"), "utf8"), { readFile: (p) => new Uint8Array(readFileSync(join(dir, p))) }).expanded!;
    expect(handoverHtml(plain)).toContain("no brief");
  });
});
