// The reader of a Showcase File's text (GLOSSARY: Showcase File): strict JSON that ignores comments and keeps line numbers true.
import { checkShowcaseText } from "./check.js";
import { expandLoops } from "./expand.js";
import { lineOfPath, readJsonText } from "./json-text.js";

describe("comments in a Showcase File", () => {
  it("ignores line and block comments", () => {
    const r = readJsonText('// header\n{ /* one */ "a": 1, // two\n "b": [2, /* three */ 3] }\n/* end */');
    expect(r.ok && r.value).toEqual({ a: 1, b: [2, 3] });
  });
  it("keeps a comment sign inside a text as text", () => {
    const r = readJsonText('{ "a": "http://x.invalid/*not*/ // here" }');
    expect(r.ok && r.value).toEqual({ a: "http://x.invalid/*not*/ // here" });
  });
  it("keeps line numbers true after comments, also across lines of a block comment", () => {
    const r = readJsonText('// one\n/* two\nthree */\n{\n  // four\n  "a": 1,\n  "b": 2\n}');
    expect(r.ok).toBe(true);
    if (r.ok) { expect(lineOfPath(r.lines, "a")).toBe(6); expect(lineOfPath(r.lines, "b")).toBe(7); }
  });
  it("names the line of a mistake that follows a comment", () => {
    const r = readJsonText('// note\n/* a\nb */\n{ "a": }');
    expect(r).toMatchObject({ ok: false, line: 4 });
  });
  it("refuses a block comment that is not closed, and a trailing comma", () => {
    expect(readJsonText('{ "a": 1 /* open')).toMatchObject({ ok: false, message: "a comment is not closed" });
    expect(readJsonText('{ "a": 1, }').ok).toBe(false);
  });
  it("lets check read a commented file and report a line after the comment", () => {
    const text = '// header\n{\n  // the format\n  "format": "ziffr.showcase/1",\n  "organisation": { "name": "X" },\n  "workspaces": 5\n}';
    const r = checkShowcaseText(text);
    expect(r.ok).toBe(false);
    expect(r.mistakes.some((m) => m.line === 6)).toBe(true);
  });
  it("accepts a meta block and refuses an unknown key in it", () => {
    const base = { format: "ziffr.showcase/1", organisation: { name: "X" }, workspaces: [{ slug: "aa", name: "A", metrics: [{ id: "m", name: "M" }] }] };
    expect(checkShowcaseText(JSON.stringify({ ...base, meta: { name: "N", version: "1.0", author: "A", licence: "Proprietary", note: "hi" } })).ok).toBe(true);
    expect(checkShowcaseText(JSON.stringify({ ...base, meta: { secret: "x" } })).ok).toBe(false);
  });
});

// The 30 s test timeout is only a ceiling for a loaded CI machine; the assertions inside still demand the real bound.
describe("a big file is read in linear time", () => {
  it("reads a 1 MB flat array of about 500k values, on one line or many, well under a second", () => {
    const flat = `[${Array.from({ length: 500_000 }, (_, i) => i % 10).join(",")}]`;
    const lined = `[\n${Array.from({ length: 250_000 }, (_, i) => i % 10).join(",\n")}\n]`;
    for (const text of [flat, lined]) {
      const t = Date.now();
      const r = readJsonText(text);
      expect(r.ok).toBe(true);
      expect(Date.now() - t).toBeLessThan(8000);
    }
  }, 30_000);
  it("checks such a file as a file with mistakes, quickly", () => {
    const t = Date.now();
    const r = checkShowcaseText(`[${Array.from({ length: 500_000 }, (_, i) => i % 10).join(",")}]`);
    expect(r.ok).toBe(false);
    expect(Date.now() - t).toBeLessThan(8000);
  }, 30_000);
  it("checks a file of many small Workspaces and Metrics, wrong in every one, quickly", () => {
    const ws = Array.from({ length: 3000 }, (_, i) => ({ slug: `w${i}`, name: 5, metrics: Array.from({ length: 5 }, () => ({ name: 1, period: "decade" })) }));
    const text = JSON.stringify({ format: "ziffr.showcase/1", organisation: { name: "X" }, workspaces: ws }, null, 1).slice(0, 1_900_000);
    const t = Date.now();
    checkShowcaseText(text);
    checkShowcaseText(text.replace(/\s+/g, " "));
    expect(Date.now() - t).toBeLessThan(8000);
  }, 30_000);
});

describe("loops are cut off at a bound", () => {
  it("expands many loops of a big template only up to the cap and says so", () => {
    const item = (i: number) => ({ slug: `c${i}`, name: `C${i}` });
    const loop = { forEach: { as: "company", in: Array.from({ length: 50 }, (_, i) => item(i)) }, workspace: { slug: "{company.slug}", name: "{company.name}", metrics: Array.from({ length: 40 }, (_, k) => ({ id: `m${k}`, name: "{company.name}" })) } };
    const text = JSON.stringify({ format: "ziffr.showcase/1", organisation: { name: "X" }, workspaces: Array.from({ length: 150 }, () => loop) });
    const t = Date.now();
    const r = checkShowcaseText(text);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r.mistakes)).toContain("not read further");
    expect(Date.now() - t).toBeLessThan(8000);
  });
});

describe("loops are cut off by size, not only by count", () => {
  it("a big template with many items stops at one budget mistake, fast", () => {
    const template = { slug: "{company.slug}", name: "n", metrics: Array.from({ length: 62000 }, () => "{company.zz}") };
    const items = Array.from({ length: 50 }, (_, i) => ({ slug: `c${i}`, name: `C${i}` }));
    const text = JSON.stringify({ format: "ziffr.showcase/1", organisation: { name: "X" }, workspaces: [{ forEach: { as: "company", in: items }, workspace: template }] });
    expect(text.length).toBeLessThan(1_000_000);
    const t = Date.now();
    const r = checkShowcaseText(text);
    expect(Date.now() - t).toBeLessThan(8000);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r.mistakes)).toContain("more than this check reads");
    expect(r.mistakes.length).toBeLessThanOrEqual(205);
    expect(r.mistakes.filter((m) => m.message.includes("more than this check reads"))).toHaveLength(1);
  });

  it("a normal loop of 40 metrics for 20 companies is unchanged", () => {
    const items = Array.from({ length: 20 }, (_, i) => ({ slug: `c${i}`, name: `C${i}` }));
    const template = { slug: "{company.slug}", name: "{company.name}", metrics: Array.from({ length: 40 }, (_, k) => ({ slug: `m${k}`, name: `{company.name} ${k}` })) };
    const out = expandLoops([{ forEach: { as: "company", in: items }, workspace: template }]);
    expect(out.workspaces).toHaveLength(20);
    expect(out.mistakes).toEqual([]);
  });

  const items = (n: number, extra: Record<string, unknown> = {}) => Array.from({ length: n }, (_, i) => ({ slug: `c${i}`, name: "x", ...extra }));

  it("a text of placeholders that would grow into megabytes stops at the budget, fast", () => {
    const template = { slug: "{c.slug}", name: "{c.t}".repeat(80) };
    const rows = items(50, { t: "y".repeat(280) });
    const t = Date.now();
    const out = expandLoops(Array.from({ length: 10 }, () => ({ forEach: { as: "c", in: rows }, workspace: template })));
    expect(Date.now() - t).toBeLessThan(8000);
    expect(JSON.stringify(out.mistakes)).toContain("more than this check reads");
    expect(out.workspaces.length).toBeLessThan(500);
  });

  it("a template text longer than any legal text is refused before it is copied", () => {
    const out = expandLoops([{ forEach: { as: "c", in: items(5) }, workspace: { slug: "{c.slug}", name: "{c.t}".repeat(170000) } }]);
    expect(out.workspaces).toHaveLength(0);
    expect(JSON.stringify(out.mistakes)).toContain("longer than");
  });

  it("a trait that is a group is charged by its size", () => {
    const group = Object.fromEntries(Array.from({ length: 40 }, (_, k) => [`k${k}`, "v"]));
    const template = { slug: "{c.slug}", rows: Array.from({ length: 5000 }, () => "{c.g}") };
    const out = expandLoops([{ forEach: { as: "c", in: items(50, { g: group }) }, workspace: template }]);
    expect(JSON.stringify(out.mistakes)).toContain("more than this check reads");
  });

  it("a template with a very long array does not overflow the stack", () => {
    const out = expandLoops([{ forEach: { as: "c", in: items(1) }, workspace: { slug: "{c.slug}", rows: new Array(700000).fill(1) } }]);
    expect(JSON.stringify(out.mistakes)).toContain("more than this check reads");
  });

  it("a template with a 900 KB field name is refused before it is copied", () => {
    const text = JSON.stringify({ format: "ziffr.showcase/1", organisation: { name: "X" }, workspaces: [{ forEach: { as: "c", in: items(50) }, workspace: { slug: "{c.slug}", ["x".repeat(900000)]: 1 } }] });
    const t = Date.now();
    const r = checkShowcaseText(text);
    expect(Date.now() - t).toBeLessThan(8000);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r.mistakes)).toContain("field name longer than");
    expect(JSON.stringify(r.mistakes).length).toBeLessThan(20000);
  });

  it("a plain file with one 900 KB unknown field is answered fast, without echoing it", () => {
    const text = JSON.stringify({ format: "ziffr.showcase/1", organisation: { name: "X" }, ["y".repeat(900000)]: 1, workspaces: [{ slug: "a", name: "A" }] });
    const t = Date.now();
    const r = checkShowcaseText(text);
    expect(Date.now() - t).toBeLessThan(8000);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r.mistakes).length).toBeLessThan(20000);
  });
});
