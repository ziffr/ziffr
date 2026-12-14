// Simulation of the strength words of the correlation-type Methods on pairs of INDEPENDENT Metrics, and on pairs that share a real driver
// (GLOSSARY: Takeaway, Analysis; issue 2488). The real code paths of rank correlation, partial correlation, lagged correlation and the
// fit's "What moves B?" are run on seeded series; the share that gets a strength word other than "can't tell from these numbers" is the false-claim
// rate (the chance rule allows about 5 %), and for planted pairs the share found "strong" or "moderate" is the power. Seeded and
// deterministic. Used by takeaways/chance-rule-simulation.test.ts at two sizes and by the measurement that docs/guides/methods.md quotes.
import { basisFor, changes } from "../../basis";
import { fit } from "../../methods/fit";
import { laggedTakeaway } from "../../methods/lagged-correlation";
import { partialTakeaway } from "../../methods/partial-correlation";
import { spearmanTakeaway } from "../../methods/spearman";
import type { Point } from "../../types";
import { months } from "../fixtures";
import { FAMILIES, normalsOf, rng } from "./strength-simulation";

/** The Methods the chance rule is read for. */
export const METHODS = ["rank", "partial", "lagged", "fit"] as const;
export type SimMethod = (typeof METHODS)[number];

const ctx = { style: "1,234.5" as const };
const cents = (v: number[]) => v.map((x) => Math.round(x * 100) / 100);
const points = (v: number[]) => months("2020-01", cents(v));
const word = (w: string | null | undefined) => (w === null || w === undefined || w === "cant-tell" ? null : w);

// The word of one run for the series given: what the Method said, the way the app runs it (the basis the pair rule chooses).
export function wordOf(method: SimMethod, a: Point[], b: Point[], c: Point[]): string | null {
  const pair = () => {
    const basis = basisFor(a, b, "month");
    return { basis, a: basis === "changes" ? changes(a, "month") : a, b: basis === "changes" ? changes(b, "month") : b };
  };
  if (method === "rank") {
    const p = pair();
    const t = spearmanTakeaway("A", "B", p.a, p.b, "month", p.basis, ctx);
    return t.kind === "answer" ? word(t.strength) : null;
  }
  if (method === "lagged") {
    const p = pair();
    const t = laggedTakeaway("A", "B", p.a, p.b, "month", p.basis, ctx);
    return t.kind === "answer" ? word(t.strength) : null;
  }
  if (method === "partial") {
    const t = partialTakeaway({ a: "A", b: "B", held: ["C"] }, a, b, [c], "month", ctx);
    return t.kind === "answer" ? word(t.strength) : null;
  }
  const f = fit({ target: { name: "B", points: b }, drivers: [{ name: "A", points: a }], span: "month" });
  return f.ok ? word(f.drivers[0].strength) : null;
}

/** Of `pairs` runs on independent series of one kind (`walk`, `ar0.8`, `white`...), the share that get a strength word. */
export function falseWordRate(method: SimMethod, family: string, n: number, pairs: number, seed = 1): number {
  let found = 0;
  for (let i = 0; i < pairs; i++) {
    const s = seed * 1_000_003 + i * 7919 + n;
    const z = normalsOf(s);
    const u = rng(s ^ 0x5bd1e995);
    const [a, b, c] = [0, 1, 2].map(() => points(FAMILIES[family](n, z, u)));
    if (wordOf(method, a, b, c) !== null) found++;
  }
  return found / pairs;
}

/** Two series that share a real driver (A and B are each the driver plus noise half its spread, so their link is about 0.8; for the
 * lagged Method B is A two months later), the driver of one kind (`white`, `ar0.8`, `walk`). The share found "strong" or "moderate". */
export function powerRate(method: SimMethod, driver: string, n: number, pairs: number, seed = 1): number {
  let found = 0;
  for (let i = 0; i < pairs; i++) {
    const s = seed * 1_000_003 + i * 7919 + n + 17;
    const z = normalsOf(s);
    const u = rng(s ^ 0x5bd1e995);
    const lead = method === "lagged" ? 2 : 0;
    const d = FAMILIES[driver](n + lead, z, u);
    const mean = d.reduce((t, x) => t + x, 0) / d.length;
    const sd = Math.sqrt(d.reduce((t, x) => t + (x - mean) ** 2, 0) / d.length);
    const noise = () => 0.5 * sd * z();
    const a = points(d.slice(lead).map((x) => x + noise()));
    const b = points(d.slice(0, n).map((x) => x + noise()));
    const c = points(FAMILIES[driver](n, z, u));
    const w = wordOf(method, a, b, c);
    if (w === "strong" || w === "moderate") found++;
  }
  return found / pairs;
}
