// The App Look (GLOSSARY: App Look; spec 0121): the default equals Ziffr's design tokens, untrusted input is cleaned or
// refused with a reason, contrast is refused not adjusted, dark values are worked out and checked, and the emitter writes
// only plain values.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  APP_LOOK_COLOURS, APP_LOOK_NAMES, CONTRAST_PAIRS, runtimeName, DEFAULT_APP_LOOK, appLookVars, contrastRefusals, parseColour, parseShadow, resolveAppLook, validateAppLook,
} from "./app-look";
import { contrastRatio } from "./theme-look";

const css = readFileSync(new URL("../../design-tokens/generated/tokens.css", import.meta.url), "utf8");
/** The first block of a selector in the generated sheet, as name to value. */
const block = (selector: string) => {
  const start = css.indexOf(`${selector} {`);
  const body = css.slice(start, css.indexOf("\n}", start));
  return Object.fromEntries([...body.matchAll(/^\s*--([a-z0-9-]+): (#[0-9a-f]{6}|[^;]+);/gm)].map((m) => [m[1], m[2]]));
};

describe("the default App Look", () => {
  it("equals Ziffr's design tokens, light and dark", () => {
    const light = block(":root"), dark = block(':root[data-appearance="dark"]');
    // `:root` appears first for sizes and again for colours: the colour block starts at its colour-scheme line.
    const lightColours = Object.fromEntries([...css.slice(css.indexOf("color-scheme: light;"), css.indexOf(':root[data-appearance="dark"]')).matchAll(/--([a-z0-9-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]));
    for (const n of APP_LOOK_COLOURS) {
      const key = n.replace("--color-", "");
      expect(DEFAULT_APP_LOOK.light[n].toLowerCase(), n).toBe(lightColours[key]);
      expect(DEFAULT_APP_LOOK.dark[n].toLowerCase(), n).toBe(dark[key]);
    }
    expect(DEFAULT_APP_LOOK.light["--radius"]).toBe(light["radius"]);
    expect(DEFAULT_APP_LOOK.light["--radius-card"]).toBe(light["radius-card"]);
    expect(DEFAULT_APP_LOOK.light["--radius-control"]).toBe(light["radius-control"]);
  });
  it("passes its own contrast checks, light and dark", () => {
    expect(contrastRefusals(DEFAULT_APP_LOOK)).toEqual([]);
  });
  it("sets nothing when the look is empty", () => {
    const r = validateAppLook({});
    expect(r.ok && r.look).toEqual({ light: {}, dark: {} });
    expect(appLookVars({ light: {}, dark: {} })).toEqual({ vars: {}, fonts: [] });
  });
});

describe("reading values", () => {
  it("reads hex, rgb and oklch into capital #RRGGBB", () => {
    expect(parseColour("#abc")).toBe("#AABBCC");
    expect(parseColour(" #0b6e4f ")).toBe("#0B6E4F");
    expect(parseColour("rgb(11 110 79)")).toBe("#0B6E4F");
    expect(parseColour("rgb(11, 110, 79)")).toBe("#0B6E4F");
    expect(parseColour("oklch(100% 0 0)")).toBe("#FFFFFF");
    expect(parseColour("oklch(0 0 0)")).toBe("#000000");
    expect(parseColour("oklch(49.09% 0.1807 262.84)")).toBe("#2457C5");
  });
  it("refuses everything else", () => {
    for (const bad of ["red", "#12", "#12345678", "rgba(0,0,0,0.5)", "rgb(300 0 0)", "var(--x)", "url(http://x)", "#fff; background:url(x)", "oklch(2 0 0)", "oklch(50% 0.9 10)", "hsl(0 0% 0%)", 5, null, {}, "#" + "f".repeat(80)]) expect(parseColour(bad), String(bad)).toBeNull();
  });
  it("reads shadows of up to three layers and refuses the rest", () => {
    expect(parseShadow("0 1px 2px #000000")).toBeNull(); // 0 without unit
    expect(parseShadow("0px 1px 2px #0000001A")).toBe("0px 1px 2px 0px #0000001A");
    expect(parseShadow("0px 1px 2px -1px #000000, 0px 4px 12px 0px #00000012")).toBe("0px 1px 2px -1px #000000, 0px 4px 12px 0px #00000012");
    for (const bad of ["inset 0px 1px 2px #000000", "0px 1px 2px red", "0px 1px 2px url(x)", "0px 1px 200px #000000", "0px 1px 2px #000000, 0px 1px 2px #000000, 0px 1px 2px #000000, 0px 1px 2px #000000", "0px 1px 2px #000000; x", "calc(1px) 1px 2px #000000", ""]) expect(parseShadow(bad), bad).toBeNull();
  });
});

describe("validating an App Look", () => {
  const refused = (input: unknown) => { const r = validateAppLook(input); return r.ok ? null : r.refusals; };
  it("keeps cleaned values and resolves both appearances", () => {
    const r = validateAppLook({ light: { "--color-primary": "#0b6e4f", "--radius-card": "16px", "--font-sans": "ibm-plex-sans" } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.look.light).toEqual({ "--color-primary": "#0B6E4F", "--radius-card": "16px", "--font-sans": "ibm-plex-sans" });
    expect(r.resolved.light["--color-primary"]).toBe("#0B6E4F");
    expect(r.resolved.dark["--color-primary"]).not.toBe("#0B6E4F"); // worked out, lifted
    expect(contrastRatio(r.resolved.dark["--color-primary"], r.resolved.dark["--color-card"])).toBeGreaterThanOrEqual(3);
  });
  it("takes a bare map as light values", () => {
    expect(validateAppLook({ "--color-ring": "#2457C5" }).ok).toBe(true);
  });
  it("refuses unknown names, other kinds of value and bad shapes, each with a reason", () => {
    expect(refused({ light: { "--color-nope": "#000000" } })![0].reason).toMatch(/not a variable/);
    expect(refused({ light: { "--background-image": "url(x)" } })![0].reason).toMatch(/not a variable/);
    expect(refused({ light: { "--color-primary": "url(http://evil)" } })![0].reason).toMatch(/not a colour/);
    expect(refused({ light: { "--font-sans": "Comic Sans" } })![0].reason).toMatch(/fonts/);
    expect(refused({ light: { "--font-sans": "__proto__" } })![0].reason).toMatch(/fonts/);
    expect(refused({ light: { "--radius": "99px" } })![0].reason).toMatch(/corner/);
    expect(refused({ light: { "--shadow-card": "0 0 0 red" } })![0].reason).toMatch(/shadow/);
    expect(refused({ dark: { "--radius": "4px" } })![0].reason).toMatch(/only colours/);
    expect(refused({ light: { "--color-primary": "#" + "0".repeat(300) } })![0].reason).toMatch(/longer/);
    expect(refused({ light: {}, extra: {} })![0].reason).toMatch(/unknown part/);
    for (const bad of [null, 5, "x", [], { light: [] }, { light: "x" }]) expect(refused(bad), JSON.stringify(bad)).not.toBeNull();
    expect(refused({ light: Object.fromEntries(Array.from({ length: 90 }, (_, i) => [`--color-x${i}`, "#000000"])) })![0].reason).toMatch(/more than/);
    // Prototype keys are not own names of an allowed variable.
    expect(refused(JSON.parse('{"light":{"__proto__":"#000000"}}'))).not.toBeNull();
  });
  it("lists every name once and only these are accepted", () => {
    expect(new Set(APP_LOOK_NAMES).size).toBe(APP_LOOK_NAMES.length);
  });
  it("refuses text that is too pale on its surface, with the reason and the numbers", () => {
    const r = refused({ light: { "--color-foreground": "#E0E0E0" } })!;
    expect(r.some((x) => /--color-foreground on --color-background reads \d\.\d\d : 1 in light, it needs 4\.5 : 1/.test(x.reason))).toBe(true);
  });
  it("refuses a button whose text is as pale as its fill", () => {
    const r = refused({ light: { "--color-primary": "#FFFF99", "--color-primary-foreground": "#FFFFFF" } })!;
    expect(r.some((x) => x.name === "--color-primary-foreground" && /needs 4\.5/.test(x.reason))).toBe(true);
  });
  it("refuses a focus ring below 3 : 1, and good or bad that do not read on their ground", () => {
    expect(refused({ light: { "--color-ring": "#F0F0F0" } })!.some((x) => x.name === "--color-ring" && /needs 3 : 1/.test(x.reason))).toBe(true);
    expect(refused({ light: { "--color-good": "#C8F0D8" } })!.some((x) => x.name === "--color-good")).toBe(true);
    expect(refused({ light: { "--color-bad": "#FFD0C8" } })!.some((x) => x.name === "--color-bad")).toBe(true);
  });
  it("accepts a ratio of 3 : 1 for outlines but not for text", () => {
    // #8A8679 input border on white is above 3; a 3.2 : 1 grey is fine as an outline and not as muted text.
    expect(refused({ light: { "--color-input": "#949494" } })).toBeNull();
    expect(refused({ light: { "--color-muted-foreground": "#949494" } })).not.toBeNull();
  });
  it("checks the dark values it is given, and says so when it worked them out", () => {
    const own = refused({ light: { "--color-card": "#FFFFFF" }, dark: { "--color-card": "#303030", "--color-card-foreground": "#404040" } })!;
    expect(own.some((x) => /in dark/.test(x.reason) && !/worked out/.test(x.reason))).toBe(true);
  });
  it("works out a readable dark look from a light one", () => {
    const r = validateAppLook({ light: { "--color-background": "#EEF4EE", "--color-card": "#FAFFFA", "--color-foreground": "#10200F", "--color-primary": "#1D6B3A", "--color-primary-foreground": "#FFFFFF" } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(contrastRefusals(r.resolved)).toEqual([]);
    expect(contrastRatio(r.resolved.dark["--color-foreground"], r.resolved.dark["--color-background"])).toBeGreaterThanOrEqual(4.5);
    expect(toLum(r.resolved.dark["--color-background"])).toBeLessThan(toLum(r.resolved.light["--color-background"]));
  });
  it("keeps a dark value it is given", () => {
    const r = validateAppLook({ light: { "--color-primary": "#1D6B3A" }, dark: { "--color-primary": "#8FE0A8" } });
    expect(r.ok && r.resolved.dark["--color-primary"]).toBe("#8FE0A8");
  });
});
const toLum = (c: string) => contrastRatio(c, "#000000");

describe("what reaches the browser", () => {
  it("writes colours as light-dark pairs on the runtime names and nothing else", () => {
    const r = validateAppLook({ light: { "--color-primary": "#1D6B3A", "--radius": "12px", "--font-heading": "playfair", "--shadow-card": "0px 2px 4px 0px #00000020" }, dark: { "--color-primary": "#8FE0A8" } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const { vars, fonts } = appLookVars(r.look);
    expect(vars["--primary"]).toBe("light-dark(#1D6B3A, #8FE0A8)");
    expect(vars["--radius"]).toBe("12px");
    expect(vars["--font-heading"]).toContain("Playfair Display");
    expect(vars["--shadow-card"]).toBe("0px 2px 4px 0px #00000020");
    expect(fonts).toHaveLength(1);
    expect(Object.keys(vars).sort()).toEqual(["--font-heading", "--primary", "--radius", "--shadow-card"]);
  });
  it("re-reads values, so a look that was not validated cannot write anything but plain values", () => {
    const evil = { light: { "--color-primary": "red; background:url(x)", "--font-sans": "x", "--radius": "9999px", "--color-nope": "#000000", "--shadow-card": "0 0 0 url(x)" }, dark: {} };
    expect(appLookVars(evil).vars).toEqual({});
  });
  it("emits the same colours that were contrast-checked, also for a dark-only colour", () => {
    // The exploit: a pale-on-pale dark set with no light partner for any but foreground.
    const dark = Object.fromEntries(APP_LOOK_COLOURS.map((n) => [n, DEFAULT_APP_LOOK.light[n]]));
    const r = validateAppLook({ light: { "--color-foreground": "#1C1B18" }, dark });
    if (r.ok) {
      const { vars } = appLookVars(r.look);
      for (const [fg, bg, min] of CONTRAST_PAIRS) {
        const pick = (n: string, i: 0 | 1) => /light-dark\((#\w+), (#\w+)\)/.exec(vars[runtimeName(n)] ?? "")?.[i + 1];
        for (const i of [0, 1] as const) {
          const a = pick(fg, i) ?? (i ? DEFAULT_APP_LOOK.dark : DEFAULT_APP_LOOK.light)[fg];
          const b = pick(bg, i) ?? (i ? DEFAULT_APP_LOOK.dark : DEFAULT_APP_LOOK.light)[bg];
          if (a && b) expect(contrastRatio(a, b), `${fg} on ${bg}`).toBeGreaterThanOrEqual(min);
        }
      }
    } else expect(r.refusals.length).toBeGreaterThan(0);
  });
  it("emits a dark-only colour with the checked light value", () => {
    const r = validateAppLook({ dark: { "--color-primary": "#8FE0A8" } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(appLookVars(r.look).vars["--primary"]).toBe(`light-dark(${DEFAULT_APP_LOOK.light["--color-primary"]}, #8FE0A8)`);
  });
  it("stops listing unknown top-level parts after twenty", () => {
    const r = validateAppLook({ light: {}, ...Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`x${i}`, 1])) });
    expect(!r.ok && r.refusals.length).toBe(20);
  });
  it("resolves a look without touching the default", () => {
    const before = JSON.stringify(DEFAULT_APP_LOOK);
    resolveAppLook({ light: { "--color-primary": "#1D6B3A" }, dark: {} });
    expect(JSON.stringify(DEFAULT_APP_LOOK)).toBe(before);
  });
});
