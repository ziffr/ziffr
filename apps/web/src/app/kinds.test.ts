// The Content kinds' label colours (GLOSSARY: Content, Appearance) keep their contrast on their own ground in every set:
// WCAG AA in Light and Dark, AAA in High contrast.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const CSS = readFileSync(join(import.meta.dirname, "appearance.css"), "utf8");
const KINDS = ["dashboard", "deck", "deck-template", "finding", "snapshot", "view-link"];

/** The light and dark value of every `light-dark()` colour in the block that opens with `selector`. */
function block(selector: string): Record<string, [string, string]> {
  const body = CSS.slice(CSS.lastIndexOf(`${selector} {`)).split("}")[0];
  return Object.fromEntries([...body.matchAll(/--kind-([\w-]+): light-dark\((#\w{6}), (#\w{6})\);/g)].map((m) => [m[1], [m[2], m[3]]]));
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ratio = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe("the Content kinds' label colours", () => {
  for (const [name, selector, min] of [["Light and Dark", "\n:root", 4.5], ["High contrast", ':root[data-appearance="contrast"]', 7]] as const) {
    it(`${name}: every kind reads on its ground`, () => {
      const set = block(selector);
      for (const kind of KINDS) for (const i of [0, 1]) expect(ratio(set[kind][i], set.ground[i]), `${kind} ${i ? "dark" : "light"}`).toBeGreaterThanOrEqual(min);
    });
  }
});
