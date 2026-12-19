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

/** The identity of a Scale for one axis: its numbered Steps (labels and numbers) and its Polarity, as one text. Null for a Scale that cannot be drawn (fewer than two Steps). */
export function thenNowScaleKey(scale: unknown, polarity: string): string | null {
  const steps = numberedOf(scale);
  return steps.length < 2 ? null : JSON.stringify([polarity, steps.map((s) => [s.label, s.value])]);
}

/** The Steps of a key, worst first, as words (for a picker); null when the key is no key. Reads defensively: a key comes from a browser. */
export function thenNowKeySteps(key: unknown): { label: string; value: number }[] | null {
  if (typeof key !== "string" || key.length > 4000) return null;
  try {
    const [polarity, steps] = JSON.parse(key) as [unknown, unknown];
    if (typeof polarity !== "string" || !Array.isArray(steps) || steps.length < 2 || steps.length > 30) return null;
    const out = steps.map((s) => (Array.isArray(s) && typeof s[0] === "string" && typeof s[1] === "number" && Number.isFinite(s[1]) ? { label: s[0], value: s[1] } : null));
    if (out.some((s) => !s)) return null;
    const list = out as { label: string; value: number }[];
    return polarity === "lower" ? [...list].reverse() : list;
  } catch { return null; }
}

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
