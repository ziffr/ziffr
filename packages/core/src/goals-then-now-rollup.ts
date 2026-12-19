// Then and now, the pure part (GLOSSARY: Then and now, Rating, Scale, Step; spec 0124 section 7). Pure, no database and no Actor, so the browser, a View Link and a
// Snapshot read the same way as the server. A Goal is drawn only when it has an answer at the start of the quarter and a different one now, both a Step; Goals on
// another Scale are never in the facts (one axis means one Scale: Steps identical in words and numbers, and the same Polarity so "better" points one way).
// Tones come from `stepTone` and nothing else. Who may see which Rating is decided in goals-then-now.ts.
import { numberedOf, stepTone, type GoalTone } from "./goal-tile";
import { isNotApplicable } from "./rating-reader";
import { scaleView, stepWords } from "./scale-view";
import type { Metric } from "./types";

/** What the widget needs of a Rating. */
export type ThenNowRating = Pick<Metric, "id" | "slug" | "name" | "polarity"> & { scale?: unknown };
/** One answer of a Rating, Not applicable (-1) included: it is an answer, though no Step. */
export type ThenNowAnswer = { period: string; value: number };

/** SHA-256 of a text as 64 hex characters, in plain JS so the browser picker and the server compute the same key (no Web Crypto, which the server and the browser reach differently). */
function sha256Hex(text: string): string {
  const primes: number[] = [];
  for (let n = 2; primes.length < 64; n++) if (primes.every((p) => n % p)) primes.push(n);
  const frac = (x: number) => Math.floor((x - Math.floor(x)) * 4294967296) >>> 0;
  const k = primes.map((p) => frac(Math.cbrt(p)));
  const h = primes.slice(0, 8).map((p) => frac(Math.sqrt(p)));
  const bytes = Array.from(new TextEncoder().encode(text));
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 7; i >= 0; i--) bytes.push(i >= 4 ? 0 : (bitLen >>> (i * 8)) & 0xff);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < bytes.length; o += 64) {
    const w = new Array<number>(64);
    for (let i = 0; i < 16; i++) w[i] = ((bytes[o + i * 4]! << 24) | (bytes[o + i * 4 + 1]! << 16) | (bytes[o + i * 4 + 2]! << 8) | bytes[o + i * 4 + 3]!) >>> 0;
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15]!, 7) ^ rotr(w[i - 15]!, 18) ^ (w[i - 15]! >>> 3);
      const s1 = rotr(w[i - 2]!, 17) ^ rotr(w[i - 2]!, 19) ^ (w[i - 2]! >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h as [number, number, number, number, number, number, number, number];
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + k[i]! + w[i]!) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    [a, b, c, d, e, f, g, hh].forEach((v, i) => { h[i] = (h[i]! + v) >>> 0; });
  }
  return h.map((v) => v.toString(16).padStart(8, "0")).join("");
}

/** The identity of a Scale for one axis: 16 hex characters of a SHA-256 over its numbered Steps (labels and numbers) and its Polarity. Opaque on purpose: the key is
 * stored in the widget's settings, which everyone who sees the Dashboard can read, and the Step words of a custom Scale must not travel with it. Nothing reads a key
 * back into Steps; the Ratings a person sees are hashed and compared. Null for a Scale that cannot be drawn (fewer than two Steps). */
export function thenNowScaleKey(scale: unknown, polarity: string): string | null {
  const steps = numberedOf(scale);
  return steps.length < 2 ? null : sha256Hex(JSON.stringify([polarity, steps.map((s) => [s.label, s.value])])).slice(0, 16);
}

/** Whether this is the shape of a key (16 lower-case hex characters). A key from a browser is checked by this before anything else is done with it. */
export const isThenNowKey = (key: unknown): key is string => typeof key === "string" && /^[0-9a-f]{16}$/.test(key);

/** One Goal drawn as a line: its Step at the start of the quarter and now, in words and as Step numbers, and the tone of where it ended. */
export type ThenNowRow = {
  id: number; slug: string; name: string; tone: GoalTone;
  from: { value: number; words: string }; to: { value: number; words: string };
  /** The start is the first answer after the quarter began (there was none before it): said in words. */
  startedLater: boolean;
};
/** One Goal that is not drawn, and the words that say why. */
export type ThenNowLeftOut = { id: number; slug: string; name: string; words: string };

/** What the widget draws. */
export type ThenNowFacts = {
  /** The Scale's Steps worst first with their words, or null when no Rating on it is seen. */
  steps: { value: number; words: string }[] | null;
  /** The first day of the quarter the left column stands for. */
  quarterStart: string;
  drawn: ThenNowRow[];
  leftOut: ThenNowLeftOut[];
  /** Goals on this Scale the viewer sees beyond the cap, not listed. Counts only what this viewer sees. */
  more: number;
};

/** The facts of these Ratings (only those on the Scale `scaleKey`; the rest are ignored, never drawn) from their answers (any order, Not applicable included),
 * for the quarter starting `quarterStart`. At most `cap` Goals, by name; the rest add to `more`. */
export function rollUpThenNow(ratings: readonly ThenNowRating[], answers: Readonly<Record<string, readonly ThenNowAnswer[]>>, scaleKey: string | null, quarterStart: string, cap = Number.POSITIVE_INFINITY): ThenNowFacts {
  const same = scaleKey ? ratings.filter((m) => thenNowScaleKey(m.scale, m.polarity) === scaleKey) : [];
  const sorted = [...same].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.id - b.id);
  const listed = sorted.slice(0, cap);
  const first = listed[0];
  const view = first ? scaleView(first.scale, first.polarity) : null;
  const drawn: ThenNowRow[] = [];
  const leftOut: ThenNowLeftOut[] = [];
  for (const m of listed) {
    const base = { id: m.id, slug: m.slug, name: m.name };
    const own = [...(answers[m.slug] ?? [])].sort((a, b) => (a.period < b.period ? -1 : a.period > b.period ? 1 : 0));
    const now = own.at(-1);
    if (!now) { leftOut.push({ ...base, words: "No check-in yet." }); continue; }
    const before = own.filter((a) => a.period <= quarterStart).at(-1);
    const start = before ?? own.find((a) => a.period > quarterStart)!;
    if (start.period === now.period) { leftOut.push({ ...base, words: before ? "No new answer since the quarter began." : "Only one answer so far." }); continue; }
    if (isNotApplicable(start.value) || isNotApplicable(now.value)) { leftOut.push({ ...base, words: isNotApplicable(now.value) ? "Not applicable now." : "Not applicable at the start of the quarter." }); continue; }
    const a = view!.steps.find((s) => s.value === start.value);
    const b = view!.steps.find((s) => s.value === now.value);
    if (!a || !b) { leftOut.push({ ...base, words: "An answer that is not a Step of this Scale." }); continue; }
    drawn.push({ ...base, tone: stepTone(m.scale, now.value, m.polarity), from: { value: a.value, words: stepWords(view!, a) }, to: { value: b.value, words: stepWords(view!, b) }, startedLater: !before });
  }
  return { steps: view ? view.steps.map((s) => ({ value: s.value, words: stepWords(view, s) })) : null, quarterStart, drawn, leftOut, more: sorted.length - listed.length };
}
