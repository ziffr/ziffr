// ziffr.theme/3 (spec 0074): the dark colours of a Theme file are untrusted input, held to the shape, the colour names
// and the contrast pairs the worked-out dark variant keeps; /1 and /2 are read as before.
import { describe, expect, it } from "vitest";
import { checkThemeFile } from "./theme-file.js";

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
