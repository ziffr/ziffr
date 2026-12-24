// App Looks in a Pack (GLOSSARY: App Look, Pack; spec 0121): what the file's checks hold a look to.
import { describe, expect, it } from "vitest";
import { checkPack } from "./pack";

const LOOK = { light: { "--color-accent": "#0B5563" }, dark: {} };
const pack = (looks: unknown, over: Record<string, unknown> = {}) =>
  JSON.stringify({ format: "ziffr.pack/6", id: "sam/looks", name: "Looks", version: "1.0.0", summary: "Two looks.", author: { name: "Sam" }, license: "CC-BY-4.0", ziffr: ">=0.47", contents: { looks }, ...over });
const one = (over: Record<string, unknown> = {}) => ({ key: "harbour", name: "Harbour", look: LOOK, ...over });
const said = (text: string) => { const r = checkPack(text); return r.ok ? "" : r.problems.map((p) => `${p.path} ${p.message}`).join(" | "); };

describe("App Looks in a Pack", () => {
  it("takes named looks and needs no Owner", () => {
    const r = checkPack(pack([one(), one({ key: "slate", name: "Slate" })]));
    expect(r.ok && [r.items, r.needsOwner]).toEqual([2, false]);
  });
  it("needs the Ziffr that reads them", () => {
    expect(said(pack([one()], { ziffr: ">=0.46" }))).toContain("at least “>=0.47”");
    expect(said(pack([one()], { ziffr: undefined }))).toContain("needs the field “ziffr”");
    expect(said(pack([one()], { format: "ziffr.pack/5" }))).toContain("is not a field here");
  });
  it.each([
    ["no name", one({ name: undefined })],
    ["a name with a hidden character", one({ name: "Har‮bour" })],
    ["a long name", one({ name: "x".repeat(61) })],
    ["another field", one({ look: { ...LOOK, css: "a{}" } })],
    ["a name that is no variable", one({ look: { light: { color: "#000000" } } })],
    ["a long value", one({ look: { light: { "--color-accent": "#".repeat(201) } } })],
    ["a value with a hidden character", one({ look: { light: { "--color-accent": "#000\n000" } } })],
    ["too many variables", one({ look: { light: Object.fromEntries(Array.from({ length: 81 }, (_, i) => [`--a${i}`, "1px"])) } })],
    ["nothing set", one({ look: { light: {}, dark: {} } })],
  ])("refuses %s", (_what, look) => {
    expect(checkPack(pack([look])).ok).toBe(false);
  });
  it("refuses the same name twice", () => {
    expect(said(pack([one(), one({ key: "two", name: "harbour" })]))).toContain("used by another look");
  });
});
