// The reader of a Showcase File's text (GLOSSARY: Showcase File): strict JSON that ignores comments and keeps line numbers true.
import { checkShowcaseText } from "./check.js";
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
