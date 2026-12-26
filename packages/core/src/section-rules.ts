// Section (GLOSSARY: Section): a thin full-width bar on a Dashboard with a heading, and one line that says how its cards are doing. Pure, no database and no Actor: which cards
// belong to a Section (by position only), how a Section moves and folds with them, and the line itself. The line is worked out from the CanvasData one reader was given, which the
// core has already cut to what they may see, so a Metric they may not see is in no count and leaves no gap; a page, a View Link and a Snapshot work it out the same way.
import { changesInPoints, compactValue, formatPoints, targetStatus } from "./format";
import { compare, targetFor } from "./compare";
import { latestOfEach, resolverFrom } from "./display-periods";
import { goalTileFacts } from "./goal-tile";
import { rollUpBelowTarget } from "./goals-below-target-rollup";
import type { CanvasData, Metric, Period, Point, WidgetSettings } from "./types";
import { widgetMetricIds } from "./widget-metrics";

/** The template id of a Section. */
export const SECTION_KIND = "section";
/** A Section spans every column of the grid and is one row high. */
export const SECTION_SIZE = { w: 12, h: 1 } as const;
/** Most cards whose numbers a Section's line may show. */
export const SECTION_PICK_MAX = 2;
/** What the line beside a Section's heading says. */
export const SECTION_LINES = ["problems", "metrics", "words", "none"] as const;
/** What the line beside a Section's heading says: its problems (absent means this), one or two picked Metrics, the maker's own words, or nothing. */
export type SectionLineKind = (typeof SECTION_LINES)[number];
/** From this many characters on, the line of two Metrics leaves the changes out. */
const LONG_LINE = 72;

/** Whether a widget is a Section. */
export const isSection = (w: { template: string }): boolean => w.template === SECTION_KIND;
/** The setting as a known one: anything else is the default. */
export const sectionLineOf = (s: Pick<WidgetSettings, "sectionLine"> | null | undefined): SectionLineKind => (SECTION_LINES.includes(s?.sectionLine as SectionLineKind) ? (s!.sectionLine as SectionLineKind) : "problems");

/** The Metrics picked for a Section's line: whole ids, no more than two, whatever is stored. */
export const sectionPicks = (s: Pick<WidgetSettings, "sectionMetrics"> | null | undefined): number[] => (Array.isArray(s?.sectionMetrics) ? [...new Set(s.sectionMetrics.filter((n) => Number.isSafeInteger(n) && n > 0))].slice(0, SECTION_PICK_MAX) : []);

// ---- which cards belong to a Section ----

type Placed = { id: string | number; template: string; x: number; y: number; w: number; h: number };
const byPlace = (a: Placed, b: Placed) => a.y - b.y || Number(isSection(b)) - Number(isSection(a)) || a.x - b.x;

/** One stretch of a Dashboard: a Section with its cards, or the cards above the first Section (`bar` null). */
export type SectionGroup<T extends Placed = Placed> = { bar: T | null; cards: T[] };

/** The widgets in reading order, cut at every Section: each card belongs to the nearest Section above it. */
export function sectionGroups<T extends Placed>(widgets: readonly T[]): SectionGroup<T>[] {
  const groups: SectionGroup<T>[] = [{ bar: null, cards: [] }];
  for (const w of [...widgets].sort(byPlace)) {
    if (isSection(w)) groups.push({ bar: w, cards: [] });
    else groups.at(-1)!.cards.push(w);
  }
  return groups[0].cards.length ? groups : groups.slice(1);
}

/** The cards of one Section, in reading order. */
export const cardsOfSection = <T extends Placed>(widgets: readonly T[], id: string | number): T[] => sectionGroups(widgets).find((g) => g.bar && String(g.bar.id) === String(id))?.cards ?? [];

// The top and the height of a group: from its Section (or its first card) to the lowest edge of its cards.
const membersOf = <T extends Placed>(g: SectionGroup<T>): T[] => (g.bar ? [g.bar, ...g.cards] : g.cards);
const topOf = (g: SectionGroup) => Math.min(...membersOf(g).map((w) => w.y));
const heightOf = (g: SectionGroup) => Math.max(...membersOf(g).map((w) => w.y + w.h)) - topOf(g);

/** The groups one under the other, each keeping its own arrangement. */
function stackGroups<T extends Placed>(groups: readonly SectionGroup<T>[]): T[] {
  let y = 0;
  return groups.flatMap((g) => {
    if (!membersOf(g).length) return [];
    const by = y - topOf(g);
    y += heightOf(g);
    return membersOf(g).map((w) => ({ ...w, y: w.y + by }));
  });
}

/** Whether a Section can move one place up or down. The cards before the first Section are a place too: without that, a new Section (added at the bottom) could not be put above them on a phone,
 * where nothing is dragged. */
export function canMoveSection(widgets: readonly Placed[], id: string | number, by: -1 | 1): boolean {
  const groups = sectionGroups(widgets);
  const at = groups.findIndex((g) => g.bar && String(g.bar.id) === String(id));
  return at >= 0 && !!groups[at + by];
}

/** The widgets with one Section and its cards moved one Section up or down; unchanged where there is none to pass. */
export function moveSection<T extends Placed>(widgets: readonly T[], id: string | number, by: -1 | 1): T[] {
  if (!canMoveSection(widgets, id, by)) return [...widgets];
  const groups = sectionGroups(widgets);
  const at = groups.findIndex((g) => g.bar && String(g.bar.id) === String(id));
  [groups[at], groups[at + by]] = [groups[at + by], groups[at]];
  return stackGroups(groups);
}

/** The widgets after a Section was dragged: `before` as they stood, `dropped` where the grid left them. Its cards go along, just as they were arranged under it; what stood below the
 * place it was let go stays below them. */
export function dropSection<T extends Placed>(before: readonly T[], dropped: readonly { id: string | number; y: number }[], id: string | number): T[] {
  const group = sectionGroups(before).find((g) => g.bar && String(g.bar.id) === String(id));
  const at = new Map(dropped.map((d) => [String(d.id), d.y]));
  const y = at.get(String(id));
  if (!group || y === undefined) return [...before];
  const inGroup = new Set(membersOf(group).map((w) => String(w.id)));
  const rest = before.filter((w) => !inGroup.has(String(w.id)));
  const above = rest.filter((w) => (at.get(String(w.id)) ?? w.y) < y);
  const below = rest.filter((w) => !above.includes(w));
  return stackGroups([above, membersOf(group), below].map((cards) => ({ bar: null, cards })));
}

/** The ids of the cards hidden while these Sections are folded. */
export function foldedCards(widgets: readonly Placed[], folded: ReadonlySet<string>): Set<string> {
  return new Set(sectionGroups(widgets).flatMap((g) => (g.bar && folded.has(String(g.bar.id)) ? g.cards.map((c) => String(c.id)) : [])));
}

/** What is left to draw while these Sections are folded: their cards out, and what stands below moved up. */
export function foldLayout<T extends Placed>(widgets: readonly T[], folded: ReadonlySet<string>): T[] {
  return stackGroups(sectionGroups(widgets).map((g) => (g.bar && folded.has(String(g.bar.id)) ? { bar: g.bar, cards: [] } : g)));
}

/** The true places after a change made while Sections were folded: the hidden cards go back under their own Section. `shown` is what was drawn (without them), `full` where everything
 * stood before, so a layout is never saved folded. */
export function unfoldLayout<T extends Placed>(full: readonly T[], shown: readonly T[], folded: ReadonlySet<string>): T[] {
  const was = new Map(sectionGroups(full).flatMap((g) => (g.bar ? [[String(g.bar.id), g] as const] : [])));
  return stackGroups(sectionGroups(shown).map((g) => {
    const before = g.bar && folded.has(String(g.bar.id)) ? was.get(String(g.bar.id)) : undefined;
    if (!g.bar || !before) return g;
    const by = g.bar.y - before.bar!.y;
    const hidden = before.cards.map((c) => ({ ...c, y: c.y + by }));
    // A card dropped under a folded Section joins it after its hidden cards.
    const end = Math.max(g.bar.y + g.bar.h, ...hidden.map((c) => c.y + c.h));
    const first = Math.min(...g.cards.map((c) => c.y));
    return { bar: g.bar, cards: [...hidden, ...g.cards.map((c) => ({ ...c, y: c.y - first + end }))] };
  }));
}

// ---- the line ----

/** Whether a part of the line is good or bad news: only where a Target or the Polarity says so. */
export type SectionTone = "good" | "bad" | "neutral";
/** One part of the line; the parts are joined with " · ". */
export type SectionPart = { text: string; tone: SectionTone };
type SectionWidget = Placed & { title?: string | null; metric_ids: number[] | null; settings: WidgetSettings | null };
type Data = Pick<CanvasData, "metrics" | "series" | "targets" | "yearStart" | "numberStyle" | "late" | "soFar" | "offered" | "condensed">;

/** The parts as one text, for a screen reader, a title and the API. */
export const sectionText = (parts: readonly SectionPart[]): string => parts.map((p) => p.text).join(" · ");

const LAST: Record<Period, string> = { day: "the day before", week: "last week", month: "last month", quarter: "last quarter", year: "last year" };

// What this reader sees of a Metric drawn here: an own one, or one another Workspace offers. Undefined for any other id.
function factsOf(id: number, data: Data): { metric: Metric; points: Point[]; targets?: Point[] } | undefined {
  const own = data.metrics.find((m) => m.id === id);
  if (own) {
    // A running total that is not final yet is judged by nobody: half a month is always below a month's Target.
    const open = new Set(data.soFar?.[id] ?? []);
    return { metric: own, points: latestOfEach(data.series[own.slug] ?? []).filter((p) => !open.has(p.period)), targets: data.targets[id] };
  }
  const tile = data.offered?.[id];
  if (tile?.state !== "available") return undefined;
  // Only the fields a Metric is judged and written by; its slug is its own, so it never reads another Metric's values.
  return { metric: { ...tile.metric, slug: `offered-${id}`, formula: null } as unknown as Metric, points: latestOfEach(tile.metric.series), targets: tile.metric.target_series };
}
type Facts = NonNullable<ReturnType<typeof factsOf>>;

/** The status the chip on a Metric's card says, for a Section's line and a slide to say the same; null where there is nothing to judge. */
export function cardStatus(id: number, data: Data): "below" | "on" | "above" | null {
  const facts = factsOf(id, data);
  return facts ? standing(facts, data) : null;
}

/** Where a Metric's latest value sits against its Target; null where there is nothing to judge. As the chip on its card (target-chip): the Metric's own Target Range decides, and only a Metric without one is judged by its Target Series. */
function standing({ metric, points, targets }: Facts, data: Data): "below" | "on" | "above" | null {
  if (metric.kind === "rating") {
    const r = rollUpBelowTarget([metric], data.series);
    return r.below ? "below" : r.met ? "on" : null;
  }
  const last = points.at(-1);
  if (!last) return null;
  const own = targetStatus(metric, last.value);
  if (own) return own;
  const t = targetFor(metric, last.period, targets);
  return targetStatus({ target_min: t.min, target_max: t.max }, last.value);
}

function problems(facts: Facts[], data: Data): SectionPart[] {
  const parts: SectionPart[] = [];
  const judged = facts.map((f) => standing(f, data)).filter((s) => s !== null);
  const off = judged.filter((s) => s !== "on");
  if (off.length) {
    const side = off.every((s) => s === "below") ? "below" : off.every((s) => s === "above") ? "above" : "off";
    parts.push({ text: `${off.length} of ${judged.length} ${side} target`, tone: "bad" });
  } else if (judged.length) parts.push({ text: judged.length === 1 ? "On target" : "All on target", tone: "good" });
  const late = facts.filter((f) => data.late?.includes(f.metric.id)).length;
  // Late is said in words only: no Target or Polarity calls it good or bad.
  if (late) parts.push({ text: `${late} ${late === 1 ? "value" : "values"} late`, tone: "neutral" });
  return parts;
}

// One picked Metric: its latest value and how it moved, e.g. "Net result €84k, up €12k on last month".
function picked(f: Facts, data: Data, withChange: boolean): SectionPart | null {
  const { metric, points } = f;
  const at = standing(f, data);
  const byTarget: SectionTone = at === null ? "neutral" : at === "on" ? "good" : "bad";
  if (metric.kind === "rating") {
    const { label } = goalTileFacts(metric, data.series[metric.slug] ?? []);
    return label ? { text: `${metric.name}: ${label}`, tone: byTarget } : null;
  }
  const last = points.at(-1);
  if (!last) return null;
  // From its own values, as a calculated Metric has them too: its inputs may be Metrics this reader does not see.
  const own = { ...metric, formula: null };
  const c = compare(own, resolverFrom([own], { [metric.slug]: points }, { yearStart: data.yearStart }), { keys: ["prev"], yearStart: data.yearStart })[0];
  const moved = c?.available && c.abs !== undefined ? c.abs : null;
  const size = moved === null ? "" : changesInPoints(metric) ? formatPoints(Math.abs(moved), metric.decimals, data.numberStyle).replace(/^\+/, "") : compactValue(metric, Math.abs(moved), data.numberStyle);
  const change = moved === null ? "" : moved === 0 ? `, unchanged on ${LAST[metric.period]}` : `, ${moved > 0 ? "up" : "down"} ${size} on ${LAST[metric.period]}`;
  // The Target decides first; without one the Polarity says whether the change is good.
  const tone = at !== null ? byTarget : c?.good == null ? "neutral" : c.good ? "good" : "bad";
  return { text: `${metric.name} ${compactValue(metric, last.value, data.numberStyle)}${withChange ? change : ""}`, tone };
}

/** The line beside a Section's heading, for the reader `data` was made for: from Metrics in their own data only. Empty when there is nothing to say. A picked Metric counts only while a
 * card of this Section still draws it. */
export function sectionLine(section: SectionWidget, widgets: readonly SectionWidget[], data: Data): SectionPart[] {
  const kind = sectionLineOf(section.settings);
  if (kind === "none") return [];
  if (kind === "words") {
    const words = section.settings?.sectionWords?.trim();
    return words ? [{ text: words, tone: "neutral" }] : [];
  }
  const drawn = [...new Set(cardsOfSection(widgets, section.id).flatMap((w) => widgetMetricIds(w.metric_ids ?? [], w.settings ?? {})))];
  const facts = (ids: readonly number[]) => ids.flatMap((id) => factsOf(id, data) ?? []);
  if (kind === "problems") return problems(facts(drawn), data);
  const chosen = facts(sectionPicks(section.settings).filter((id) => drawn.includes(id)));
  const line = (withChange: boolean) => chosen.flatMap((f) => picked(f, data, withChange) ?? []);
  const whole = line(true);
  return whole.length > 1 && sectionText(whole).length > LONG_LINE ? line(false) : whole;
}

/** A Section as one reader may have it: without the picked Metrics they do not see, so no id of one goes out. Any other widget is returned as it is, and null when it draws a Metric
 * they do not see (it stays out whole: its title and settings may name it). */
export function widgetForReader<T extends { template: string; metric_ids: number[] | null; settings: WidgetSettings }>(w: T, sees: (id: number) => boolean): T | null {
  if (isSection(w)) return { ...w, metric_ids: [], settings: { ...w.settings, ...(w.settings?.sectionMetrics ? { sectionMetrics: sectionPicks(w.settings).filter(sees) } : {}) } };
  return widgetMetricIds(w.metric_ids ?? [], w.settings).every(sees) ? w : null;
}

/** The ids of the Sections of `all` of which `kept`, what one reader gets of it, lacks a card. */
export function cutSectionIds(all: readonly Placed[], kept: readonly { id: string | number }[]): Set<string> {
  const given = new Set(kept.map((w) => String(w.id)));
  return new Set(sectionGroups(all).flatMap((g) => (g.bar && g.cards.some((c) => !given.has(String(c.id))) ? [String(g.bar.id)] : [])));
}

/** `kept` with no typed words on a Section that lacks a card of `all`: they were written about the whole of it, so its line says the problems of what is left (as `withoutTypedWords` does for a slide). */
export function withoutCutSectionWords<T extends { id: string | number; settings: WidgetSettings }>(all: readonly Placed[], kept: readonly T[]): T[] {
  const cut = cutSectionIds(all, kept);
  return kept.map((w) => {
    if (!cut.has(String(w.id))) return w;
    const settings = { ...w.settings };
    delete settings.sectionWords;
    return { ...w, settings: { ...settings, ...(settings.sectionLine === "words" ? { sectionLine: "problems" as const } : {}) } };
  });
}
