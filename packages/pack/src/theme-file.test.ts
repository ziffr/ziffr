// ziffr.theme/3 (spec 0074): the dark colours of a Theme file are untrusted input, held to the shape, the colour names
// and the contrast pairs the worked-out dark variant keeps; /1 and /2 are read as before.
import { describe, expect, it } from "vitest";
import { checkPackValue, PACK_FORMAT } from "./pack.js";
import { checkThemeFile, THEME_3_SINCE } from "./theme-file.js";

const colors = { canvas: "#FBFBFC", surface: "#FBFBFC", ink: "#131926", muted: "#5A6373", rule: "#D8DCE3", accent: "#2447D8", good: "#0A7450", bad: "#BF3419", band: "#F1F3F6", data: ["#131926", "#5A6373", "#2447D8"] };
const dark = { canvas: "#0C1017", surface: "#0C1017", ink: "#EDF0F5", muted: "#8F99AA", rule: "#222A37", accent: "#9DB2FF", good: "#6FDC9F", bad: "#FF9E7A", band: "#121824", data: ["#EDF0F5", "#8F99AA", "#9DB2FF"] };
const theme = { format: "ziffr.theme/3", name: "Front page", colors, dark, fonts: { heading: "inter", body: "source-serif", figures: "inter" }, radius: 0, cards: "plain" };
const problems = (file: unknown) => { const r = checkThemeFile(JSON.stringify(file)); return r.ok ? [] : r.problems.map((p) => `${p.path}: ${p.message}`); };

describe("a ziffr.theme/3 file", () => {
  it("may carry all of its dark colours, some of them, or none", () => {
    expect(problems(theme)).toEqual([]);
    expect(problems({ ...theme, dark: { accent: "#9DB2FF", cover: "#000000", soft: "#222833" } })).toEqual([]);
    expect(problems({ ...theme, dark: {} })).toEqual([]);
    expect(problems({ ...theme, dark: undefined })).toEqual([]);
  });

  it("is refused when a dark pair does not read, whether the file named both colours or one", () => {
    expect(problems({ ...theme, dark: { ...dark, ink: "#222833" } })).toEqual(expect.arrayContaining([expect.stringMatching(/^dark: .*ink on cards .* < 4\.5/)]));
    expect(problems({ ...theme, dark: { data: ["#101010"] } })).toEqual([expect.stringMatching(/^dark: .*data 1 on cards .* < 3/)]);
    // A light surface named alone: the words worked out for a dark ground no longer read on it.
    expect(problems({ ...theme, dark: { surface: "#FFFFFF" } }).length).toBeGreaterThan(0);
  });

  it("is refused when the cover or the pale accent a dark Appearance draws does not read", () => {
    // A light cover named alone: the words and the accent kept from the light colours vanish on it.
    expect(problems({ ...theme, dark: { cover: "#FFFFFF" } })).toEqual([expect.stringMatching(/^dark: .*coverText on cover .* < 4\.5/), expect.stringMatching(/^dark: .*coverAccent on cover .* < 4\.5/)]);
    expect(problems({ ...theme, dark: { coverText: "#131926" } })).toEqual([expect.stringMatching(/^dark: .*coverText on cover/)]);
    expect(problems({ ...theme, dark: { coverAccent: "#131926" } })).toEqual([expect.stringMatching(/^dark: .*coverAccent on cover/)]);
    expect(problems({ ...theme, dark: { soft: "#FFFFFF" } })).toEqual([expect.stringMatching(/^dark: .*ink on soft .* < 4\.5/)]);
    // The light cover colours are what a dark Appearance keeps.
    expect(problems({ ...theme, colors: { ...colors, cover: "#FFFFFF", coverText: "#EEEEEE" }, dark: {} })).not.toEqual([]);
    expect(problems({ ...theme, dark: { cover: "#FFFFFF", coverText: "#131926", coverAccent: "#2447D8" } })).toEqual([]);
  });

  it("is refused with dark colours when its colours are dark already", () => {
    expect(problems({ ...theme, colors: dark, dark: undefined })).toEqual([]);
    expect(problems({ ...theme, colors: dark })).toEqual([expect.stringMatching(/^dark: is not allowed/)]);
  });

  it("takes only known colour names and six-digit hex colours in dark", () => {
    for (const bad of [
      { glow: "#FFFFFF" }, { ink: "white" }, { ink: "#FFF" }, { ink: "url(https://example.com)" }, { ink: "#EDF0F5;color:red" }, { ink: null },
      { data: [] }, { data: "#FFFFFF" }, { data: Array(7).fill("#FFFFFF") }, { data: [["#FFFFFF"]] },
    ]) expect(problems({ ...theme, dark: bad }), JSON.stringify(bad)).not.toEqual([]);
    for (const bad of [null, [], "dark", 1]) expect(problems({ ...theme, dark: bad }), JSON.stringify(bad)).not.toEqual([]);
    expect(checkThemeFile(JSON.stringify(theme).replace('"dark":{', '"dark":{"__proto__":{"ink":"x"},')).ok).toBe(false);
  });

  it("leaves /1 and /2 as they were: no dark block, no check of their contrast", () => {
    const plain = { ...theme, dark: undefined };
    for (const format of ["ziffr.theme/1", "ziffr.theme/2"]) {
      expect(problems({ ...plain, format })).toEqual([]);
      expect(problems({ ...theme, format })).toEqual([expect.stringContaining("dark")]);
    }
  });
});

describe("a Pack that holds a ziffr.theme/3 Theme", () => {
  const pack = (held: unknown, more: object = {}) => ({ format: PACK_FORMAT, id: "ziffr/test", name: "Test", version: "1.0.0", summary: "A test.", author: { name: "Ziffr" }, license: "MIT", contents: { themes: [{ key: "front", theme: held }] }, ...more });
  const found = (value: unknown) => { const r = checkPackValue(value); return r.ok ? [] : r.problems.map((p) => `${p.path}: ${p.message}`); };

  it("states the Ziffr that reads it", () => {
    expect(found(pack(theme, { ziffr: `>=${THEME_3_SINCE}` }))).toEqual([]);
    expect(found(pack(theme))).toEqual([expect.stringContaining(`contents.themes: A ziffr.theme/3 Theme needs the field “ziffr”, at least “>=${THEME_3_SINCE}”`)]);
    expect(found(pack(theme, { ziffr: ">=0.22" }))).toEqual([expect.stringMatching(/^ziffr: A ziffr\.theme\/3 Theme needs/)]);
  });

  it("is not asked of a Pack whose Themes are older formats", () => {
    const older: Record<string, unknown> = { ...theme, format: "ziffr.theme/1" };
    delete older.dark;
    expect(found(pack(older))).toEqual([]);
  });
});
