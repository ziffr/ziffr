// The customer handover page (GLOSSARY: Showcase File): built from the example with a brief, and never raw HTML from the file.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkShowcaseText } from "./check.js";
import { handoverHtml } from "./handover-html.js";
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

  it("gives every configured item a Change this link on the placeholder base address", () => {
    expect(html).toContain('href="https://showcase.example.invalid/metrics/portfolio-arr?workspace=fund"');
    expect(html).toContain("/workflows?workspace=alder-software");
    expect(handoverHtml(fund, { baseUrl: "https://x.example.invalid/" })).toContain('href="https://x.example.invalid/dashboards?workspace=fund"');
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

  it("accepts a PNG data address for the logo", () => {
    expect(handoverHtml(fund, { logoDataUri: "data:image/png;base64,iVBORw0KGgo=" })).toContain('<img src="data:image/png;base64,iVBORw0KGgo="');
  });

  it("is printed by `handover <folder> --html`, with the logo of the folder", () => {
    const r = run(["handover", dir, "--html"]);
    expect(r.code).toBe(0);
    expect(r.out[0]).toContain("<!doctype html>");
    expect(r.out[0]).toContain('<img src="data:image/png;base64,');
  });

  it("works on a file with no brief", () => {
    const plain = checkShowcaseText(readFileSync(join(dir, "../../../../docs/guides/examples/showcases/fund/showcase.json"), "utf8"), { readFile: (p) => new Uint8Array(readFileSync(join(dir, p))) }).expanded!;
    expect(handoverHtml(plain)).toContain("no brief");
  });
});
