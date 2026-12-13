// The made-up numbers of a Showcase (GLOSSARY: Showcase File): a seeded generator, so the same file with the same seed
// gives the same numbers every time, on any machine. Pure: no clock, no random, no database. The Runner decides which
// periods the numbers are for (the newest being today's); this only decides how they move.
import type { ShowcaseMetric, ShowcaseWorkspace } from "./format.js";
import type { Shape, SOURCES } from "./vocabulary.js";

type Source = (typeof SOURCES)[number];
type ShowcasePerson = NonNullable<ShowcaseWorkspace["people"]>[number];

/** What decides the numbers of one Metric: how they move, where they sit, how many, and what makes them differ. */
export type SeriesSpec = { shape: Shape; level?: number; from?: number; to?: number; periods: number; seed: string; min?: number; max?: number };

/** A 32-bit hash of the text (FNV-1a), the start of the generator's state. */
export function hashSeed(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** A small, fast generator (mulberry32): numbers in [0, 1) from a 32-bit state, the same on every machine. */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How far along the trend the shape is at position t (0 oldest, 1 newest), as a share of the way from start to end. */
function curve(shape: Shape, t: number): number {
  switch (shape) {
    case "fast-growth": return t ** 2.2;
    // Dips below the start for two thirds of the run, then climbs to the end.
    case "recovering": return t < 2 / 3 ? -0.35 * Math.sin((t / (2 / 3)) * Math.PI) : (t - 2 / 3) * 3;
    default: return t;
  }
}

/** The range made-up numbers stay in: the file's allowed range; a percent Metric that states none keeps to 0 and to 100 while its
 * own inputs (level, from, to, targets) do, so a share never reads 107% and a rate that does pass 100 (net revenue retention)
 * is left as written. */
export function seriesLimits(m: { allowedMin?: number | undefined; allowedMax?: number | undefined; level?: number | undefined; from?: number | undefined; to?: number | undefined; targets?: readonly { value: number }[] | undefined }, percent: boolean): { min?: number; max?: number } {
  const inputs = [m.level, m.from, m.to, ...(m.targets ?? []).map((t) => t.value)].filter((v): v is number => v !== undefined);
  const min = m.allowedMin ?? (percent && inputs.every((v) => v >= 0) ? 0 : undefined);
  const max = m.allowedMax ?? (percent && inputs.every((v) => v <= 100) ? 100 : undefined);
  return { ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}) };
}

/** The numbers of one Metric, oldest first, rounded to two decimals. A Metric with `from` and `to` runs between them; with a
 * `level` it moves around it; with neither it sits around 100. A literal list of values is never generated. */
export function generate(spec: SeriesSpec): number[] {
  const n = Math.max(1, Math.floor(spec.periods));
  const rnd = random(hashSeed(spec.seed));
  const hasRun = spec.from !== undefined && spec.to !== undefined;
  const mid = spec.level ?? (hasRun ? (spec.from! + spec.to!) / 2 : 100);
  const lo = spec.min ?? -Infinity, hi = spec.max ?? Infinity;
  const within = (v: number) => Math.min(hi, Math.max(lo, v));
  // Ends the file did not state stop short of the range's edge, so a series near it does not lie flat against it.
  const end = (v: number) => (v > mid && Number.isFinite(hi) ? Math.min(v, mid + Math.max(0, hi - mid) * 0.8) : v < mid && Number.isFinite(lo) ? Math.max(v, mid - Math.max(0, mid - lo) * 0.8) : v);
  const from = hasRun ? spec.from! : end(mid * (spec.shape === "declining" ? 1.25 : spec.shape === "flat" ? 1 : 0.85));
  const to = hasRun ? spec.to! : end(mid * (spec.shape === "declining" ? 0.75 : spec.shape === "flat" ? 1 : 1.15));
  const span = to - from;
  // The wobble shrinks near an edge of the range (a 99.5% rate moves by hundredths, not by two points).
  const room = Math.max(0, Math.min(hi - mid, mid - lo));
  const scale = Math.min(Math.max(Math.abs(mid), Math.abs(span), 1), Math.max(room * 10, Math.abs(span), 1));
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 1 : i / (n - 1);
    let v = from + span * curve(spec.shape, t);
    if (spec.shape === "seasonal") v += Math.sin((i / 12) * 2 * Math.PI) * 0.06 * scale;
    // A little noise on every shape; a lot on the volatile one. It always draws, so a longer series starts the same way.
    const noise = (rnd() - 0.5) * (spec.shape === "volatile" ? 0.3 : spec.shape === "flat" ? 0.04 : 0.02) * scale;
    v += noise;
    out.push(within(Math.round(v * 100) / 100));
  }
  return out;
}

/** What a value carries besides its number: the channel, who submitted and entered it, the day it was recorded and a note. */
export type ValueFacts = { value?: number; source?: Source; submittedBy?: string; enteredBy?: string; recordedAt: string; note?: string };

const dayMs = 86_400_000;
const addDays = (iso: string, n: number): string => new Date(Date.parse(`${iso}T00:00:00Z`) + n * dayMs).toISOString().slice(0, 10);

/**
 * The facts of every value of one Metric, from the file and the seed alone (spec 0098, widening A). The channel is the
 * point's own, else a draw from the submitter's mix, else the submitter's `source`, else the Metric's. The recording day
 * is a few days after the period's end, a week or two after for the `late` percent of values. `ends` are the periods' last
 * days (YYYY-MM-DD), oldest first. Pure: the same file and seed give the same facts.
 */
export function valueFacts(spec: {
  seed: string;
  ends: string[];
  metric: Pick<ShowcaseMetric, "source" | "submittedBy" | "enteredBy" | "late" | "points">;
  people: Pick<ShowcasePerson, "id" | "source" | "mix">[];
}): ValueFacts[] {
  const rnd = random(hashSeed(`${spec.seed}|facts`));
  const m = spec.metric;
  return spec.ends.map((end, i) => {
    // Three draws for every value, used or not, so changing one value's point never moves another's.
    const mixDraw = rnd() * 100;
    const lateDraw = rnd() * 100;
    const daysDraw = rnd();
    const point = (m.points ?? []).find((p) => p.at === i);
    const submittedBy = point?.submittedBy ?? m.submittedBy;
    const person = spec.people.find((p) => p.id === submittedBy);
    let mixed: Source | undefined;
    if (person?.mix?.length) {
      let edge = 0;
      for (const x of person.mix) {
        edge += x.percent;
        if (mixDraw < edge) { mixed = x.source; break; }
      }
      mixed ??= person.mix[person.mix.length - 1].source;
    }
    const late = lateDraw < (m.late ?? 0);
    const after = late ? 8 + Math.floor(daysDraw * 14) : 1 + Math.floor(daysDraw * 4);
    const source = point?.source ?? mixed ?? person?.source ?? m.source;
    const enteredBy = point?.enteredBy ?? m.enteredBy;
    return {
      ...(point?.value !== undefined ? { value: point.value } : {}),
      ...(source ? { source } : {}),
      ...(submittedBy ? { submittedBy } : {}),
      ...(enteredBy ? { enteredBy } : {}),
      recordedAt: point?.recordedAt ?? addDays(end, after),
      ...(point?.note ? { note: point.note } : {}),
    };
  });
}
