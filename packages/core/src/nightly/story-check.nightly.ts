// The story check (GLOSSARY: Method, Takeaway, Demo Mode; docs/guides/how-we-know-the-numbers-are-right.md): the Methods on the demo Workspace's own
// history, which is made up but has relations planted on purpose (supabase/migrations/20270125130000_demo_history.sql, ticket #987). The values are
// in test/reference/fixtures/demo-history.json, exported once from the seeded database, not typed by hand.
// What it checks: (1) every planted relation is found, in the right direction, with a strength word of at least "moderate" (the planted ones that
// are weak by construction need the direction only); (2) pairs the seed does NOT relate must not get a strength word more often than the tolerance
// (a handful of pairs is too few for a rate: this is a sanity check, the wrong-model simulations hold the false-alarm rate); (3) forecasts respect
// their bounds; (4) every sentence matches the numbers: the r it prints is worked out again here by plain arithmetic and compared.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { basisFor, changes } from "../basis";
import { resolverFrom } from "../compare";
import { correlate } from "../correlation";
import { bestForecast, withTakeawayBand } from "../methods/forecast-choice";
import { laggedCorrelation, laggedTakeaway } from "../methods/lagged-correlation";
import { JANUARY } from "../periods";
import { seasonTakenOut } from "../season-adjust";
import type { Period } from "../types";
import { correlationTakeaway, type TakeawayContext } from "../takeaways/takeaway";
import { metric } from "../test/fixtures";
import type { Point } from "../types";
import { report } from "./sim";

const ctx: TakeawayContext = { style: "1,234.5" };
const data: { series: Record<string, [string, number][]> } = JSON.parse(readFileSync(new URL("../test/reference/fixtures/demo-history.json", import.meta.url), "utf8"));
const points = (slug: string): Point[] => data.series[slug].map(([period, value]) => ({ period, value }));
const spanOf = (slug: string): Period => (slug.endsWith("-weekly") ? "week" : "month");
const RANK = { weak: 1, moderate: 2, strong: 3 } as const;

/** Faults the check finds today, each with its issue: the check must fail if one of them stops showing (then the entry goes). */
const KNOWN: { pair: string; issue: number; why: string }[] = [
  { pair: "support-tickets and churn-rate", issue: 2493, why: "the lagged correlation picks a delay of the trend (6, negative) instead of the planted 2" },
];

type Planted = { a: string; b: string; sign: 1 | -1; lag?: number; weak?: true; evidence: string };
// Evidence: what the seed does (the migration above, unless the seed.sql of the first 18 months is named).
const PLANTED: Planted[] = [
  { a: "revenue", b: "orders", sign: 1, evidence: "orders = revenue / (64 + 0.35 i + noise): the same curve" },
  { a: "revenue", b: "cost", sign: 1, evidence: "cost = 0.62 x revenue + 38 x tickets + noise" },
  { a: "support-tickets", b: "return-rate", sign: 1, evidence: "return rate = 4.2 + (tickets - 330) / 90 + noise" },
  { a: "return-rate", b: "gross-margin", sign: -1, weak: true, evidence: "gross margin = 41.6 - 0.5 (return rate - 4.3) + noise of 0.5: planted but weak against its noise" },
  { a: "marketing-spend", b: "new-customers", sign: 1, evidence: "new customers = 0.016 x spend + 30 + noise, for the first 36 months" },
  { a: "orders", b: "support-tickets", sign: 1, weak: true, evidence: "tickets = 250 + 0.06 x orders + noise of 25: planted but weak against its noise" },
  { a: "new-leads-weekly", b: "trial-signups-weekly", sign: 1, evidence: "sign-ups = 131 + 3 (leads - 31) + 1.5 (leads a week before - 31) + noise" },
  { a: "support-tickets", b: "churn-rate", sign: 1, lag: 2, evidence: "churn = 3.0 + 0.012 (tickets two months before - 330) + noise" },
  { a: "support-tickets-weekly", b: "refunds-weekly", sign: 1, lag: 1, evidence: "refunds = 2000 + 12 (tickets a week before - 200) + noise" },
];
// Pairs the seed does not relate: independent noise, growth rates of their own, and no shared season (the weekly tickets and orders share the shop's
// yearly pattern, so they are left out).
const UNRELATED: [string, string][] = [
  ["marketing-spend", "revenue"], ["marketing-spend", "orders"], ["marketing-spend", "cost"], ["marketing-spend", "support-tickets"],
  ["new-customers", "revenue"], ["new-customers", "cost"], ["new-customers", "support-tickets"],
  ["cancellations-weekly", "new-leads-weekly"], ["cancellations-weekly", "support-tickets-weekly"], ["cancellations-weekly", "trial-signups-weekly"],
  ["new-leads-weekly", "orders-shipped-weekly"], ["cancellations-weekly", "orders-shipped-weekly"],
];
const UNRELATED_TOLERANCE = 2;

const rows: string[] = [];
const failures: { pair: string; what: string }[] = [];
const seen = new Set<string>();
const flag = (pair: string, what: string) => { failures.push({ pair, what }); };

let nextId = 1;
const metricOf = (slug: string) => metric({ id: nextId++, slug, name: slug, period: spanOf(slug), decimals: 2 });
/** The correlation of two series as the app words it, and the r worked out again here on the basis it names. */
function ask(a: string, b: string) {
  const [ma, mb] = [metricOf(a), metricOf(b)];
  const c = correlate(ma, mb, resolverFrom([ma, mb], { [a]: points(a), [b]: points(b) }), { yearStart: JANUARY });
  const t = correlationTakeaway(ma, mb, c, ctx);
  const claimed = t.kind === "answer" && t.strength !== null && t.strength !== "cant-tell";
  return { c, t, claimed };
}
/** Pearson's r by plain arithmetic on the periods two series share, on the basis the app chooses (changes of each, or the values). */
function plainR(a: string, b: string, adjusted = false): { r: number; n: number } {
  const [pa, pb, span] = [points(a), points(b), spanOf(a)];
  const basis = basisFor(pa, pb, span);
  const [xa, xb] = basis === "changes" ? [changes(pa, span), changes(pb, span)] : [pa, pb];
  // Where both have a yearly pattern the sentence prints the r of what is left once it and the trend are taken out (season-adjust.ts, #2496):
  // the series are cut by the app's own routine, the r is still plain arithmetic.
  const gone = adjusted ? seasonTakenOut([xa, xb], span) : null;
  const [ya, yb] = gone && !gone.problem ? gone.series : [xa, xb];
  const lookup = new Map(yb.map((p) => [p.period, p.value]));
  const pairs = ya.filter((p) => lookup.has(p.period)).map((p) => [p.value, lookup.get(p.period)!] as const);
  const n = pairs.length;
  const [mx, my] = [pairs.reduce((s, p) => s + p[0], 0) / n, pairs.reduce((s, p) => s + p[1], 0) / n];
  let [sxy, sxx, syy] = [0, 0, 0];
  for (const [x, y] of pairs) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; }
  return { r: sxy / Math.sqrt(sxx * syy), n };
}
const printed = (t: ReturnType<typeof ask>["t"]) => `${t.sentence ?? ""} ${JSON.stringify(t.numbers)} ${JSON.stringify(t.figures)}`.replaceAll("−", "-");

describe("the story check on the demo's history", () => {
  it("every planted relation is found, in the right direction, not weaker than moderate", () => {
    for (const p of PLANTED) {
      const pair = `${p.a} and ${p.b}${p.lag ? ` (${p.a} first, ${p.lag} ${spanOf(p.a)}s)` : ""}`;
      if (p.lag) {
        const [pa, pb, span] = [points(p.a), points(p.b), spanOf(p.a)];
        const basis = basisFor(pa, pb, span);
        const [xa, xb] = basis === "changes" ? [changes(pa, span), changes(pb, span)] : [pa, pb];
        const t = laggedTakeaway(p.a, p.b, xa, xb, span, basis, ctx);
        const best = laggedCorrelation(xa, xb, span).best;
        const word = t.strength ?? "none";
        rows.push(`| ${pair} | planted, lagged | best delay ${best?.lag}, r ${best?.r.toFixed(2)}, ${word} | ${p.evidence} |`);
        if (best?.lag !== p.lag) flag(pair, `found the delay ${best?.lag}, planted ${p.lag}`);
        if (best && Math.sign(best.r) !== p.sign) flag(pair, "wrong direction");
        if (!p.weak && (RANK[word as keyof typeof RANK] ?? 0) < RANK.moderate) flag(pair, `strength word "${word}", planted at least moderate`);
        seen.add(pair);
        continue;
      }
      const { c, t, claimed } = ask(p.a, p.b);
      const word = t.kind === "answer" ? t.strength : "refused";
      rows.push(`| ${pair} | planted | ${c.ok ? `r ${c.r.toFixed(2)}` : "no r"}, ${word}, ${t.basis ?? ""} | ${p.evidence} |`);
      if (!c.ok) { flag(pair, "no correlation worked out"); continue; }
      if (Math.sign(c.r) !== p.sign) flag(pair, `wrong direction (r ${c.r.toFixed(2)})`);
      if (!p.weak && (!claimed || RANK[word as keyof typeof RANK] < RANK.moderate)) flag(pair, `strength word "${word}", planted at least moderate`);
    }
  });
  it("pairs the seed does not relate rarely get a strength word", () => {
    let claims = 0;
    for (const [a, b] of UNRELATED) {
      const { c, t, claimed } = ask(a, b);
      if (claimed) claims++;
      rows.push(`| ${a} and ${b} | not planted | ${c.ok ? `r ${c.r.toFixed(2)}` : "no r"}, ${t.kind === "answer" ? t.strength : "refused"} | independent in the seed |`);
    }
    rows.push(`| ${UNRELATED.length} unrelated pairs | claims | ${claims}, tolerance ${UNRELATED_TOLERANCE} | |`);
    if (claims > UNRELATED_TOLERANCE) flag("unrelated pairs", `${claims} of ${UNRELATED.length} got a strength word, tolerance ${UNRELATED_TOLERANCE}`);
  });
  it("the r a sentence prints is the r worked out again by plain arithmetic", () => {
    for (const p of [...PLANTED.filter((q) => !q.lag), ...UNRELATED.map(([a, b]) => ({ a, b }))]) {
      const pair = `${p.a} and ${p.b}`;
      const { c, t } = ask(p.a, p.b);
      if (!c.ok || t.kind !== "answer") continue;
      const mine = plainR(p.a, p.b);
      if (Math.abs(mine.r - c.r) > 1e-9) flag(`sentence: ${pair}`, `the Method's r ${c.r}, plain arithmetic ${mine.r}`);
      const shown = plainR(p.a, p.b, true).r.toFixed(2);
      if (!printed(t).includes(shown) && !printed(t).includes(shown.replace(/^-/, ""))) flag(`sentence: ${pair}`, `the text does not print r ${shown}: ${printed(t).slice(0, 160)}`);
    }
    rows.push(`| every sentence | r printed | compared with plain arithmetic | |`);
  });
  it("forecasts respect their bounds and hold what they are held out on", () => {
    let [inside, total] = [0, 0];
    for (const slug of Object.keys(data.series)) {
      const [all, span] = [points(slug), spanOf(slug)];
      const length = span === "week" ? 52 : 12;
      const best = bestForecast(all, span, length, { horizon: 3 });
      if (!best) { flag(`forecast of ${slug}`, "no forecast on 41 or more periods"); continue; }
      const band = withTakeawayBand(best.points);
      band.forEach((p, i) => {
        if (!(p.lo <= p.value && p.value <= p.hi)) flag(`forecast of ${slug}`, `the value ${p.value} is outside its range ${p.lo} to ${p.hi}`);
        if (p.lo < 0) flag(`forecast of ${slug}`, `the range starts below zero (${p.lo}) for a series that has no value below zero`);
        if (i > 0 && p.hi - p.lo < band[i - 1].hi - band[i - 1].lo - 1e-9) flag(`forecast of ${slug}`, "the range gets narrower further ahead");
      });
      // Held out: the last 3 periods against the range made without them.
      const held = bestForecast(all.slice(0, -3), span, length, { horizon: 3 });
      if (held) withTakeawayBand(held.points).forEach((p, i) => { total++; const v = all[all.length - 3 + i].value; if (v >= p.lo && v <= p.hi) inside++; });
    }
    rows.push(`| forecasts | last 3 periods held out | ${inside} of ${total} inside the range (four in five expected) | |`);
    // 15 Metrics x 3 periods = 45 values; a rate under 55 % is far from four in five even allowing for 45 values and values that follow each other.
    if (total > 0 && inside / total < 0.55) flag("forecast ranges held out", `${inside} of ${total} inside, expected near four in five`);
  });
  it("prints the table and holds the known faults", () => {
    const covered = (f: { pair: string; what: string }) => KNOWN.some((k) => f.pair.startsWith(k.pair));
    const out = ["### The story check on the demo's history", "", "| Pair | What the seed does | Result | Evidence |", "|---|---|---|---|", ...rows, "",
      failures.length ? "Out of tolerance:" : "Nothing out of tolerance.", ...failures.map((f) => `- ${covered(f) ? `KNOWN FAULT #${KNOWN.find((k) => f.pair.startsWith(k.pair))!.issue}` : "NEW"}: ${f.pair}: ${f.what}`), ""];
    report(out.join("\n"));
    expect(failures.filter((f) => !covered(f))).toEqual([]);
    expect(KNOWN.filter((k) => !failures.some((f) => f.pair.startsWith(k.pair))).map((k) => `#${k.issue} ${k.pair}`)).toEqual([]);
  });
});
