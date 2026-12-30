// What changed for Metrics, the ranking (GLOSSARY: What changed (Metrics), Polarity, Heads-up; spec 0126). Pure, no database and no Actor, so the server (what-changed.ts, which
// decides which Metrics a person may see and which Heads-ups were already told) and a View Link, Snapshot or deck work it out the same way.
//
// A move is ranked against the Metric's OWN history, never by its raw size: how far the final value in the window lies outside the usual range of the values before the
// window (the 10th to the 90th percentile, as the Heads-up "unusual value" reads it), in widths of that range. A Metric that moved within its usual range is "steady" and only
// counted. The widget says WHAT moved and never why. A Metric with too little history is not ranked and not called steady: it is counted apart.
import { periodsBetween, type Span } from "./periods";
import { OVERDUE_BOARD_KIND } from "./overdue-board-rules";
import type { Metric, Point, Polarity, WidgetSettings } from "./types";

/** The windows a widget may read. */
export const CHANGE_WINDOWS = ["week", "month", "since"] as const;
/** The least earlier values a Metric needs to be judged against its own history. */
export const LEAST_HISTORY = 6;
/** Most Metrics one widget draws; the rest are told as a number. */
export const WHAT_CHANGED_MAX = 12;
/** Most Metrics a person may pick for the widget by id. */
export const WHAT_CHANGED_PICK_MAX = 60;
/** The template id of the widget. */
export const WHAT_CHANGED_KIND = "what-changed";

/** Whether this widget reads "all the Metrics I may see" (each viewer's own set, read when it is drawn): such a widget is never copied into a Snapshot or a View Link, which would carry a partial list. */
export const readsAllSeen = (template: string | null | undefined, settings: unknown): boolean =>
  (template === WHAT_CHANGED_KIND || template === OVERDUE_BOARD_KIND) && !!settings && typeof settings === "object" && (settings as { metricSource?: unknown }).metricSource === "all";

/** Whether `s` is a real calendar day from 2000 on (and, when `today` is given, not after it): the only dates a "since" window may start at. */
export function isSinceDay(s: unknown, today?: string): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s) || s < "2000-01-01" || (today !== undefined && s > today)) return false;
  // toJSON, not toISOString: a month 13 is an invalid date and must be refused, not throw.
  return new Date(`${s}T00:00:00Z`).toJSON()?.startsWith(s) === true;
}

/** Cleans, in place, the settings a browser sent for this widget: only a What changed keeps a source, a window and a date. Returns whether "all" is set (its stored Metric list must then be empty). */
export function cleanWhatChanged(template: string, settings: WidgetSettings): boolean {
  if (template === OVERDUE_BOARD_KIND) {
    // The Overdue board keeps only the source; it has no window.
    delete settings.changeWindow;
    delete settings.changeSince;
    if (settings.metricSource === "all") return true;
    delete settings.metricSource;
    return false;
  }
  if (template !== WHAT_CHANGED_KIND) {
    delete settings.metricSource;
    delete settings.changeWindow;
    delete settings.changeSince;
    return false;
  }
  if (!(CHANGE_WINDOWS as readonly unknown[]).includes(settings.changeWindow)) delete settings.changeWindow;
  if (settings.changeWindow !== "since" || !isSinceDay(settings.changeSince)) delete settings.changeSince;
  if (settings.metricSource === "all") return true;
  delete settings.metricSource;
  return false;
}

/** The first day of the window, from the widget's settings and today (a "YYYY-MM-DD"): this week is the last 7 days, this month the last 30, since a date from that date. */
export function windowStart(settings: Pick<WidgetSettings, "changeWindow" | "changeSince">, today: string): string {
  if (settings.changeWindow === "since" && isSinceDay(settings.changeSince, today)) return settings.changeSince;
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - (settings.changeWindow === "month" ? 30 : 7));
  return d.toISOString().slice(0, 10);
}

/** How a move reads on the Polarity: good, bad or neutral (a target Polarity is neutral: it has no side). The one tone rule of this widget; the word and arrow always go with it. */
export function moveTone(polarity: Polarity | string, direction: "up" | "down"): "good" | "bad" | "neutral" {
  if (polarity === "higher") return direction === "up" ? "good" : "bad";
  if (polarity === "lower") return direction === "up" ? "bad" : "good";
  return "neutral";
}

/** One Metric that moved: what a row draws and nothing more. Untrusted words: drawn as text only. */
export type MoveRow = {
  id: number;
  slug: string;
  name: string;
  direction: "up" | "down";
  tone: "good" | "bad" | "neutral";
  /** The final value in the window that moved furthest outside the usual range. */
  value: number;
  period: string;
  unit: Pick<Metric, "decimals" | "unit" | "unit_position">;
  /** "highest in 14 months" or "above its usual range"; never a reason. */
  phrase: string;
  /** How far outside, in widths of the usual range: the rank. Not shown as a number. */
  distance: number;
  /** The last values, oldest first, for a small trend. */
  trend: number[];
};

/** What the widget draws. `steady` is the viewer's own count; `told` are moves a Heads-up already told this person; `young` have too little history to judge. */
export type WhatChangedFacts = { rows: MoveRow[]; more: number; steady: number; told: number; young: number; /** True when the reading was refused for now (too many to rank at once). */ busy?: boolean };

/** What the ranking reads of a Metric. */
export type RankMetric = Pick<Metric, "id" | "slug" | "name" | "period" | "polarity" | "decimals" | "unit" | "unit_position">;

const WORDS: Record<Span, string> = { day: "days", week: "weeks", month: "months", quarter: "quarters", half: "half-years", year: "years" };

// The p-quantile of sorted values, linear between neighbours (type 7), as the Heads-up usual range reads it.
function quantileAt(sorted: number[], p: number): number {
  const h = (sorted.length - 1) * p;
  const lo = Math.floor(h);
  return sorted[lo] + (sorted[Math.min(lo + 1, sorted.length - 1)] - sorted[lo]) * (h - lo);
}

function phraseOf(m: RankMetric, up: boolean, p: Point, history: Point[]): string {
  // The last time an earlier value was at least as high (or as low): "highest in 14 months" means nothing higher for that long.
  const last = [...history].reverse().find((h) => (up ? h.value >= p.value : h.value <= p.value));
  const span = m.period as Span;
  if (!last) return up ? "highest on record" : "lowest on record";
  const n = periodsBetween(last.period, p.period, span);
  return n >= 3 ? `${up ? "highest" : "lowest"} in ${n} ${WORDS[span]}` : `${up ? "above" : "below"} its usual range`;
}

/** Ranks the Metrics that moved in the window, biggest outside their own usual range first. `points` are each Metric's FINAL values by period (the caller leaves out what waits for
 * Approval). `told` are Metrics a Heads-up already told this person: counted, never shown again. Ties keep name then id order, so the answer is the same every time. */
export function rankMoves(metrics: readonly RankMetric[], points: ReadonlyMap<number, Point[]>, opts: { from: string; max?: number; told?: ReadonlySet<number> }): WhatChangedFacts {
  const found: MoveRow[] = [];
  let steady = 0;
  let told = 0;
  let young = 0;
  for (const m of metrics) {
    const all = (points.get(m.id) ?? []).filter((p) => Number.isFinite(p.value)).sort((a, b) => a.period.localeCompare(b.period));
    const inside = all.filter((p) => p.period >= opts.from);
    if (!inside.length) continue; // no new final value in the window: nothing to say, and not "steady" either
    const history = all.filter((p) => p.period < opts.from);
    if (history.length < LEAST_HISTORY) {
      young++;
      continue;
    }
    const sorted = history.map((p) => p.value).sort((a, b) => a - b);
    const [low, high, median] = [quantileAt(sorted, 0.1), quantileAt(sorted, 0.9), quantileAt(sorted, 0.5)];
    const width = Math.max(high - low, Math.abs(median) * 0.01, 1e-9);
    let best: { p: Point; d: number; up: boolean } | null = null;
    for (const p of inside) {
      const d = p.value > high ? (p.value - high) / width : p.value < low ? (low - p.value) / width : 0;
      if (d > 0 && (!best || d > best.d)) best = { p, d, up: p.value > high };
    }
    if (!best) {
      steady++;
      continue;
    }
    if (opts.told?.has(m.id)) {
      told++;
      continue;
    }
    const direction = best.up ? "up" : "down";
    found.push({
      id: m.id, slug: m.slug, name: m.name, direction, tone: moveTone(m.polarity, direction), value: best.p.value, period: best.p.period,
      unit: { decimals: m.decimals, unit: m.unit, unit_position: m.unit_position }, phrase: phraseOf(m, best.up, best.p, history), distance: best.d, trend: all.slice(-8).map((p) => p.value),
    });
  }
  found.sort((a, b) => b.distance - a.distance || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.id - b.id);
  const max = opts.max ?? WHAT_CHANGED_MAX;
  return { rows: found.slice(0, max), more: Math.max(0, found.length - max), steady, told, young };
}
