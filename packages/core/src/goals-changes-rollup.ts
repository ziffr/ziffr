// What changed, the roll-up (GLOSSARY: What changed, Rating, Step, Scale; spec 0124 section 4). Pure, no database and no Actor, so a browser, a View Link and a
// Snapshot work it out the same way. A Goal "moved" when its latest Step differs from the previous check-in's Step on the same Scale: down means a worse Step
// (the Scale's Steps are ordered worst first with the Polarity turned round, as everywhere), up a better one. A change from or to Not applicable, or from no
// check-in, is told in words and is neither down nor up. Who may see which Rating is decided in goals-changes.ts, which calls this with those it may.
import { stepTone, type GoalTone } from "./goal-tile";
import { isNotApplicable } from "./rating-reader";
import { scaleView, stepWords } from "./scale-view";
import type { Metric, Point } from "./types";

/** How a Goal moved: `down` and `up` on the same Scale; `new` a Step with no Step before it; `na` now Not applicable. */
export type ChangeKind = "down" | "up" | "new" | "na";

/** One Goal that moved: what the row draws and nothing more (the Metric's slug opens its page). Untrusted words: drawn as text only. */
export type ChangeRow = {
  id: number;
  slug: string;
  name: string;
  kind: ChangeKind;
  /** The previous Step in words; null for `new`. */
  from: string | null;
  /** The latest Step in words, or "Not applicable". */
  to: string;
  /** The tone of the latest Step; "neutral" for Not applicable. */
  tone: GoalTone;
  /** The first sentence of the latest Value Note, as the person may see it; null for none. */
  note: string | null;
};

/** What the widget draws. */
export type GoalsChangesFacts = {
  /** The Goals that moved: down first, then up, then new, then now Not applicable; each group by name. At most the cap. */
  rows: ChangeRow[];
  /** Goals with a latest and a previous Step that are the same. A count only. */
  unchanged: number;
  /** Goals that moved beyond the cap, not drawn. */
  more: number;
};

/** What the roll-up needs of a Rating. */
export type ChangeRating = Pick<Metric, "id" | "slug" | "name" | "polarity"> & { scale?: unknown };
/** The answers of a Rating, any order, Not applicable (-1) included. */
export type Answers = Readonly<Record<string, readonly Pick<Point, "period" | "value">[]>>;

const ORDER: Record<ChangeKind, number> = { down: 0, up: 1, new: 2, na: 3 };

/** The latest and the previous answer of a Rating, by period. */
function lastTwo(points: readonly Pick<Point, "period" | "value">[] | undefined): { latest?: Pick<Point, "period" | "value">; previous?: Pick<Point, "period" | "value"> } {
  const sorted = [...(points ?? [])].sort((a, b) => (a.period < b.period ? -1 : a.period > b.period ? 1 : 0));
  return { latest: sorted.at(-1), previous: sorted.at(-2) };
}

/** The period of each Rating's latest answer: where its note is read. */
export function latestPeriods(ratings: readonly ChangeRating[], answers: Answers): Map<number, string> {
  return new Map(ratings.flatMap((m) => { const p = lastTwo(answers[m.slug]).latest?.period; return p ? [[m.id, p] as const] : []; }));
}

/** The Goals that moved among these Ratings, with `notes` (by Metric id) as the note extract of each. `cap` rows are listed, the rest add to `more`. */
export function rollUpChanges(ratings: readonly ChangeRating[], answers: Answers, notes: Readonly<Record<number, string | null | undefined>> = {}, cap = Number.POSITIVE_INFINITY): GoalsChangesFacts {
  let unchanged = 0;
  const moved: ChangeRow[] = [];
  for (const m of ratings) {
    const { latest, previous } = lastTwo(answers[m.slug]);
    if (!latest) continue;
    const view = scaleView(m.scale, m.polarity);
    const at = (v: number | undefined) => (v === undefined || isNotApplicable(v) ? -1 : view.steps.findIndex((s) => s.value === v));
    const base = { id: m.id, slug: m.slug, name: m.name, note: notes[m.id] ?? null };
    const prevAt = previous ? at(previous.value) : -1;
    const prevWords = prevAt >= 0 ? stepWords(view, view.steps[prevAt]) : null;
    if (isNotApplicable(latest.value)) {
      // Now Not applicable after a Step is a change; after Not applicable or nothing it is no news.
      if (prevWords) moved.push({ ...base, kind: "na", from: prevWords, to: "Not applicable", tone: "neutral" });
      continue;
    }
    const nowAt = at(latest.value);
    if (nowAt < 0) continue; // a number the Scale does not have is no Step
    const step = view.steps[nowAt];
    const to = stepWords(view, step);
    const tone = stepTone(m.scale, step.value, m.polarity);
    if (prevAt < 0) { moved.push({ ...base, kind: "new", from: null, to, tone }); continue; }
    if (prevAt === nowAt) { unchanged++; continue; }
    moved.push({ ...base, kind: nowAt < prevAt ? "down" : "up", from: prevWords, to, tone });
  }
  moved.sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.id - b.id);
  return { rows: moved.slice(0, cap), unchanged, more: Math.max(0, moved.length - cap) };
}
