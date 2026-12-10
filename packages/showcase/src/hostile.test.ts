// Hostile Showcase Files (GLOSSARY: Showcase File): every one is read by `check` and, when it passes, `explain`, always with an
// answer and quickly. The cases come from a seeded generator, so a failure repeats.
import { checkShowcaseText } from "./check.js";
import { explain } from "./explain.js";

/** A small seeded random generator (mulberry32), so the cases are the same on every run. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const head = { format: "ziffr.showcase/1", organisation: { name: "X" } };
const items = (n: number, extra: Record<string, unknown> = {}) => Array.from({ length: n }, (_, i) => ({ slug: `c${i}`, name: `C${i}`, ...extra }));
const loop = (template: Record<string, unknown>, n = 50, extra: Record<string, unknown> = {}) => ({ forEach: { as: "c", in: items(n, extra) }, workspace: template });
const nested = (depth: number, leaf: unknown): unknown => (depth === 0 ? leaf : { a: nested(depth - 1, leaf) });
const nestedArray = (depth: number): unknown => (depth === 0 ? 1 : [nestedArray(depth - 1)]);
/** A text of `n` characters, cut to fit a file under the size limit. */
const big = (n: number, ch = "x") => ch.repeat(n);

type Make = (r: () => number) => unknown;
const shapes: Make[] = [
  (r) => ({ ...head, [big(500000 + Math.floor(r() * 400000))]: 1, workspaces: [{ slug: "a", name: "A" }] }),
  (r) => ({ ...head, workspaces: [{ slug: "a", name: big(900000 * (0.5 + r() / 2)) }] }),
  () => ({ ...head, workspaces: [loop({ slug: "{c.slug}", [big(800000)]: 1 })] }),
  () => ({ ...head, workspaces: [loop({ slug: "{c.slug}", name: "{c.t}".repeat(80) }, 50, { t: big(280) })] }),
  (r) => ({ ...head, workspaces: Array.from({ length: 50 }, () => loop({ slug: "{c.slug}", metrics: Array.from({ length: 20 + Math.floor(r() * 20) }, (_, k) => ({ id: `m${k}`, name: "{c.name}" })) }, 50)) }),
  () => ({ ...head, workspaces: [loop({ slug: "{c.slug}", deep: nested(200, "{c.zz}") })] }),
  () => ({ ...head, workspaces: [loop({ slug: "{c.slug}", rows: nestedArray(300) })] }),
  () => ({ ...head, workspaces: [loop({ slug: "{c.slug}", rows: new Array(150000).fill("{c.zz}") })] }),
  () => ({ ...head, workspaces: [loop({ slug: "{c.slug}", g: "{c.g}", more: Array.from({ length: 3000 }, () => "{c.g}") }, 50, { g: Object.fromEntries(Array.from({ length: 40 }, (_, k) => [`k${k}`, big(200)])) })] }),
  (r) => ({ ...head, workspaces: [{ slug: "a", name: "A", metrics: new Array(100000 + Math.floor(r() * 50000)).fill(1) }] }),
  () => ({ ...head, workspaces: [{ slug: "a", name: "A", people: Array.from({ length: 5000 }, (_, i) => ({ id: `p${i}`, name: big(100), role: big(60) })) }] }),
  (r) => ({ ...head, workspaces: [{ slug: "a", name: "A", metrics: Array.from({ length: 3000 }, (_, i) => ({ id: `m${i}`, name: big(80), [big(40 + Math.floor(r() * 200))]: 1 })) }] }),
  () => ({ ...head, workspaces: Array.from({ length: 3000 }, (_, i) => ({ slug: `w${i}`, name: `W${i}`, junk: i })) }),
  () => ({ ...head, workspaces: [{ slug: "a", name: "A", dashboards: [{ name: "D", widgets: Array.from({ length: 5000 }, () => ({ type: big(60), metric: big(200) })) }] }] }),
  () => ({ ...head, workspaces: [{ slug: "a", name: "A", metrics: [{ id: "m", name: "M", formula: big(900000) }] }] }),
  (r) => ({ ...head, workspaces: [{ slug: "a", name: "A", metrics: Array.from({ length: 200 }, (_, i) => ({ id: `m${i}`, name: "M", formula: Array.from({ length: 30 }, () => `{${big(1 + Math.floor(r() * 60))}}`).join("+") })) }] }),
  () => ({ ...head, workspaces: [{ slug: "a", name: "A", shares: Array.from({ length: 5000 }, (_, i) => ({ to: big(70), metric: `m${i}` })) }] }),
  () => ({ ...head, nested: nested(500, big(1000)), workspaces: [{ slug: "a", name: "A" }] }),
  () => ({ ...head, workspaces: [loop({ slug: "{c.slug}", metrics: [{ id: "m", name: "{x.y}{z.w}{c.q}".repeat(25) }] })] }),
  () => ({ ...head, themes: Array.from({ length: 5000 }, (_, i) => ({ name: big(70), [`k${i}`]: big(100) })), workspaces: [{ slug: "a", name: "A" }] }),
];

/** One hostile file: shape `i % shapes.length`, with the generator seeded by the case number. */
function hostile(i: number): string {
  const r = seeded(1000 + i);
  let text = JSON.stringify(shapes[i % shapes.length](r));
  // The size limit is checked first, so keep half of the cases just under it.
  if (i % 2 === 0 && text.length > 1_000_000) text = text.slice(0, 999_000) + "\"}]}";
  return text;
}

describe("hostile files are answered, never thrown at or hung on", () => {
  const started = Date.now();
  for (let i = 0; i < 40; i++) {
    it(`case ${i} (shape ${i % shapes.length})`, () => {
      const text = hostile(i);
      const t = Date.now();
      const result = checkShowcaseText(text);
      expect(typeof result.ok).toBe("boolean");
      expect(Array.isArray(result.mistakes)).toBe(true);
      expect(JSON.stringify(result.mistakes).length).toBeLessThan(400_000);
      if (result.ok && result.expanded) expect(Array.isArray(explain(result.expanded))).toBe(true);
      expect(Date.now() - t).toBeLessThan(10000);
    });
  }
  it("all cases together stay within a modest time", () => {
    expect(Date.now() - started).toBeLessThan(60_000);
  });
});
