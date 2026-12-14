// Simulation of the correlation-type Methods on Metrics that each have a yearly season and a straight trend (GLOSSARY: Takeaway; issue 2496).
// The real code paths are run on seeded series of three kinds, and per Method: the share of INDEPENDENT pairs that get a strength word other than
// "can't tell from these numbers" (the false-claim rate, the rule allows about 5 %), the same where both Metrics share the season of one phase and
// have nothing else to do with each other (a shared season is no link, so it should be low), and where they share a real driver on top of their
// own season and trend (the power: the share found "strong" or "moderate"). Seeded and deterministic; used by takeaways/season-simulation.test.ts.
import { resolverFrom } from "../../compare";
import { correlate } from "../../correlation";
import { JANUARY } from "../../periods";
import { correlationTakeaway } from "../../takeaways/takeaway";
import { metric, months } from "../fixtures";
import { wordOf, METHODS } from "./chance-simulation";
import { normalsOf, rng } from "./strength-simulation";

/** The Methods measured: plain correlation and the four that read the same chance rule (the fit's drivers are read there too). */
export const SEASON_METHODS = ["plain", ...METHODS] as const;
export type SeasonMethod = (typeof SEASON_METHODS)[number];

const [ma, mb] = [metric({ id: 1, slug: "visits", name: "Visits", period: "month", decimals: 2 }), metric({ id: 2, slug: "revenue", name: "Revenue", period: "month", decimals: 2 })];
const cents = (v: number[]) => v.map((x) => Math.round(x * 100) / 100);

function word(method: SeasonMethod, a: number[], b: number[], c: number[]): string | null {
  if (method !== "plain") return wordOf(method, months("2020-01", a), months("2020-01", b), months("2020-01", c));
  const resolve = resolverFrom([ma, mb], { [ma.slug]: months("2020-01", a), [mb.slug]: months("2020-01", b) });
  const t = correlationTakeaway(ma, mb, correlate(ma, mb, resolve, { yearStart: JANUARY }), { style: "1,234.5" });
  return t.kind === "answer" && t.strength !== null && t.strength !== "cant-tell" ? t.strength : null;
}

/** One Metric: a straight trend (0.6 a month), a yearly sine of amplitude 8 with its phase, and noise of 3, plus `extra` per month (a shared driver). */
const own = (n: number, z: () => number, phase: number, extra: number[] = []) => cents(Array.from({ length: n }, (_, k) => 100 + 0.6 * k + 8 * Math.sin((2 * Math.PI * k) / 12 + phase) + 3 * z() + (extra[k] ?? 0)));

/** The kinds of pair: `independent` (a phase of its own for each Metric), `same season` (one phase, nothing else shared), `driver` (a phase of its own and a shared driver of
 * the same size as the noise, so the link in what is left is about 0.8; for the lagged Method B follows A by 2 months). */
export type PairKind = "independent" | "same season" | "driver";

/** Of `pairs` runs, the share that got a strength word (for `driver`: "strong" or "moderate"). */
export function seasonRate(method: SeasonMethod, kind: PairKind, n: number, pairs: number, seed = 1): number {
  let found = 0;
  for (let i = 0; i < pairs; i++) {
    const s = seed * 1_000_003 + i * 7919 + n;
    const z = normalsOf(s);
    const u = rng(s ^ 0x5bd1e995);
    const [pa, pb, pc] = [2 * Math.PI * u(), 2 * Math.PI * u(), 2 * Math.PI * u()];
    const lead = method === "lagged" && kind === "driver" ? 2 : 0;
    const d = kind === "driver" ? Array.from({ length: n + lead }, () => 3 * z()) : [];
    const a = own(n, z, pa, d.slice(lead));
    const b = own(n, z, kind === "same season" ? pa : pb, d.slice(0, n));
    const w = word(method, a, b, own(n, z, pc));
    if (kind === "driver" ? w === "strong" || w === "moderate" : w !== null) found++;
  }
  return found / pairs;
}
