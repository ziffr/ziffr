// Appearance (#505): every set the screens are drawn in keeps WCAG contrast (AA for text and outlines in Light and Dark;
// AAA for text in High contrast), and High contrast defines every name that @ziffr/design-tokens does.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = (path: string) => readFileSync(path, "utf8");
const TOKENS = css(createRequire(import.meta.url).resolve("@ziffr/design-tokens/tokens.css"));
const APPEARANCE = css(join(import.meta.dirname, "appearance.css"));

type Set = Record<string, string>;

/** The `--name: value` pairs of a block of CSS. */
function declarations(block: string): Set {
  const out: Set = {};
  for (const m of block.matchAll(/(--[\w-]+):\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}

/** The body of the rule that starts at `selector` (balanced braces). */
function body(source: string, selector: string, from = 0): string {
  const start = source.indexOf(selector, from);
  if (start < 0) throw new Error(`no ${selector}`);
  let depth = 0;
  for (let i = source.indexOf("{", start); i < source.length; i++) {
    if (source[i] === "{") depth++;
    if (source[i] === "}" && --depth === 0) return source.slice(source.indexOf("{", start) + 1, i);
  }
  throw new Error("unbalanced");
}

const light = declarations(body(TOKENS, ":root {\n  color-scheme: light;"));
const dark = declarations(body(TOKENS, ':root[data-appearance="dark"]'));
const contrastLight = declarations(body(APPEARANCE, ':root[data-appearance="contrast"]'));
const contrastDark = declarations(body(body(APPEARANCE, "@media (prefers-color-scheme: dark) {\n  :root[data-appearance=\"contrast\"]"), ':root[data-appearance="contrast"]'));

/** An sRGB hex colour, or oklch(L% C h), as linear sRGB clipped to the gamut. */
function linear(value: string): [number, number, number] {
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(value);
  if (hex) {
    const [r, g, b] = hex.slice(1).map((x) => parseInt(x, 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return [r, g, b];
  }
  const m = /^oklch\(([\d.]+)%\s+([\d.]+)\s+([\d.]+)\)$/.exec(value);
  if (!m) throw new Error(`not an oklch colour: ${value}`);
  const L = Number(m[1]) / 100, C = Number(m[2]), h = (Number(m[3]) * Math.PI) / 180;
  const a = C * Math.cos(h), b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, mm = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const clip = (x: number) => Math.max(0, Math.min(1, x));
  return [clip(4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s), clip(-1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s), clip(-0.0041960863 * l - 0.7034186147 * mm + 1.707614701 * s)];
}
function luminance(value: string): number {
  const [r, g, b] = linear(value);
  const lin = (c: number) => c; // already linear
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
/** WCAG contrast ratio of two colours. */
export function ratio(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** What the screens draw text and outlines in, on what: the pairs that must hold. [foreground, background, minimum]. */
function pairs(textMin: number, outlineMin: number): [string, string, number][] {
  const text: [string, string][] = [
    ["--foreground", "--background"], ["--foreground", "--muted"], ["--foreground", "--accent"], ["--card-foreground", "--card"],
    ["--popover-foreground", "--popover"], ["--secondary-foreground", "--secondary"], ["--accent-foreground", "--accent"],
    ["--muted-foreground", "--background"], ["--muted-foreground", "--muted"], ["--muted-foreground", "--card"],
    ["--primary-foreground", "--primary"], ["--destructive-foreground", "--destructive"],
    ["--bad", "--background"], ["--bad", "--card"], ["--good", "--background"], ["--good", "--card"], ["--good", "--good-ground"], ["--bad", "--bad-ground"],
    ["--warn", "--background"], ["--warn", "--card"], ["--warn", "--warn-ground"],
    ["--ring", "--card"], ["--sidebar-foreground", "--sidebar"], ["--sidebar-accent-foreground", "--sidebar-accent"], ["--sidebar-primary", "--sidebar"],
  ];
  const outline: [string, string][] = [["--ring", "--background"], ["--chart-1", "--card"], ["--chart-2", "--card"], ["--chart-3", "--card"], ["--chart-4", "--card"], ["--chart-5", "--card"]];
  return [...text.map(([f, b]): [string, string, number] => [f, b, textMin]), ...outline.map(([f, b]): [string, string, number] => [f, b, outlineMin])];
}

const SETS: [string, Set, number, number][] = [
  ["light", light, 4.5, 3],
  ["dark", dark, 4.5, 3],
  ["high contrast, light", { ...light, ...contrastLight }, 7, 4.5],
  ["high contrast, dark", { ...light, ...contrastLight, ...contrastDark }, 7, 4.5],
];

describe("the appearance token sets", () => {
  for (const [name, set, textMin, outlineMin] of SETS) {
    it(`${name}: text, controls and data marks meet WCAG contrast`, () => {
      const low = pairs(textMin, outlineMin)
        .map(([f, b, min]) => ({ f, b, min, got: ratio(set[f], set[b]) }))
        .filter((p) => p.got < p.min)
        .map((p) => `${p.f} on ${p.b}: ${p.got.toFixed(2)} < ${p.min}`);
      expect(low).toEqual([]);
    });
  }
  it("outlines stay visible against the page in High contrast", () => {
    for (const set of [{ ...light, ...contrastLight }, { ...light, ...contrastLight, ...contrastDark }]) {
      expect(ratio(set["--border"], set["--background"])).toBeGreaterThanOrEqual(3);
      expect(ratio(set["--input"], set["--background"])).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("High contrast, light and dark, defines every colour the package does", () => {
    for (const set of [contrastLight, contrastDark]) {
      for (const k of Object.keys(dark)) expect(set, k).toHaveProperty(k);
      for (const k of Object.keys(set)) if (k !== "--card-edge") expect(light, k).toHaveProperty(k);
    }
  });
});
