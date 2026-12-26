// The Sections of a Dashboard as slides (GLOSSARY: Section, Slide Type): what a `section` slide holds of one, how many slides it takes, and the slide as somebody who sees fewer Metrics
// may have it. Visibility: a slide names Metrics by id only and never keeps its line, which is worded for each viewer from their own data; `sectionFor` cuts a slide down to the cards whose
// every Metric the viewer sees, before anything of it leaves the core. Pure.
import type { SectionSlideCard, SectionSlideLine, SectionSlideOptions, SlideDescription } from "@ziffr/pack";
import { DECK_DESCRIPTION_LIMITS as LIMITS, isTypedLine } from "@ziffr/pack/deck-description";
import { Refused } from "./actor";
import { sectionPages } from "./deck-drawing/section-pages";
import { SECTION_KIND, sectionGroups, sectionLineOf, sectionPicks, type SectionGroup } from "./section-rules";
import type { CanvasData, Widget, WidgetSettings } from "./types";

/** The Slide Type of one Section. */
const SECTION_SLIDE = "section";
/** The Slide Type that lists the Sections with their lines. */
export const SECTION_SUMMARY_SLIDE = "section-summary";

/** What a slide must have to be read as a Section's. */
type AnySlide = { type: string; metrics: number[]; options: unknown };

/** Whether a slide shows one Section. */
export const isSectionSlide = (s: { type: string }): boolean => s.type === SECTION_SLIDE;
/** The options of a Section slide. */
export const sectionOptions = (s: { options: unknown }): SectionSlideOptions => s.options as SectionSlideOptions;

type LineWidget = Pick<Widget, "id" | "template" | "x" | "y" | "w" | "h" | "title" | "metric_ids" | "settings">;

/** A Section slide as the bar and the cards the line's rules read, below any others (`at` counts the Sections before it). */
export function sectionWidgets(options: SectionSlideOptions, at = 0): { bar: LineWidget; widgets: LineWidget[] } {
  const { line, cards = [], name = "" } = options;
  const top = at * 100_000, first = at * 1000 + 1;
  const settings: WidgetSettings = { sectionLine: line?.show ?? "problems", ...(line?.metrics ? { sectionMetrics: line.metrics } : {}), ...(line?.words ? { sectionWords: line.words } : {}) };
  const bar = { id: first, template: SECTION_KIND, x: 0, y: top, w: 12, h: 1, title: name, metric_ids: [], settings } as LineWidget;
  return { bar, widgets: [bar, ...cards.map((c, i) => ({ id: first + 1 + i, template: "line", x: c.x, y: top + 1 + c.y, w: c.w, h: c.h, title: null, metric_ids: c.metrics, settings: {} }) as LineWidget)] };
}

/** The bars and cards of all Section slides among these, for the one read of what is late. */
export const widgetsOfSlides = (slides: readonly AnySlide[]): Widget[] => slides.filter(isSectionSlide).flatMap((s, i) => sectionWidgets(sectionOptions(s), i).widgets) as Widget[];

/** How many slides this one takes: a Section goes on over as many as its cards need. */
export const slideCount = (s: { type: string; options: unknown }): number => (isSectionSlide(s) ? sectionPages(sectionOptions(s).cards ?? []).length : 1);

/** Every Metric of some cards, once. */
export const metricsOfCards = (cards: readonly SectionSlideCard[]): number[] => [...new Set(cards.flatMap((c) => c.metrics))];

/** A Section slide for somebody who sees only some of its Metrics: its cards whose every Metric they see, and of the picked Metrics those on such a card. A headline, answers and a line worded by hand go
 * too, for they were written about the whole Section. Null where no card is left; any other slide is given back whole, or null where it lists a Metric they do not see. */
export function sectionFor<T extends AnySlide>(slide: T, sees: (id: number) => boolean): T | null {
  if (slide.metrics.every(sees)) return slide;
  if (!isSectionSlide(slide)) return null;
  const { cards = [], line, ...rest } = sectionOptions(slide);
  const left = cards.filter((c) => c.metrics.every(sees));
  if (!left.length) return null;
  const metrics = metricsOfCards(left);
  const own = line && withoutTypedWords({ ...line, ...(line.metrics ? { metrics: line.metrics.filter((id) => metrics.includes(id)) } : {}) });
  const options: SectionSlideOptions = { ...rest, cards: left, ...(own ? { line: own } : {}) };
  const cut: T & { says?: string } = { ...slide, metrics, options };
  return cutSlide(cut as unknown as T);
}

/** A line without words somebody typed about the whole Section: it says what is left of the problems instead. */
export function withoutTypedWords(line: SectionSlideLine): SectionSlideLine {
  if (line.show === "words") return { show: "problems" };
  const rest = { ...line };
  delete rest.words;
  return rest;
}

/** A slide of a Section somebody gets only in part, without what was typed about all of it: its headline, the small line above it, what it says and its answers. */
export const cutSlide = <T extends AnySlide>(slide: T): T => {
  const cut: Record<string, unknown> = { ...(slide as object), headline: null, answers: [] };
  delete cut.kicker;
  delete cut.says;
  return cut as unknown as T;
};

/** The slides somebody may have: each one whole, a Section cut to the cards they see, or not at all. The Summary of Sections names what is left, so it goes with fewer than two
 * (`drawn` as for withoutLoneSummary). */
export function slidesFor<T extends AnySlide>(slides: readonly T[], sees: (id: number) => boolean, drawn?: (s: T) => boolean): T[] {
  return withoutLoneSummary(slides.flatMap((s) => sectionFor(s, sees) ?? []), drawn);
}

/** The slides without a Summary that would list fewer than two Sections. `drawn` counts a Section kept by a Snapshot too. */
export function withoutLoneSummary<T extends { type: string; hidden?: boolean }>(slides: T[], drawn: (s: T) => boolean = isSectionSlide): T[] {
  return slides.some((s) => s.type === SECTION_SUMMARY_SLIDE) && slides.filter((s) => !s.hidden && drawn(s)).length < 2 ? slides.filter((s) => s.type !== SECTION_SUMMARY_SLIDE) : slides;
}

/** `late` cut to these Metrics, for data that leaves the core; nothing where nothing was read. */
export const lateAmong = (data: Pick<CanvasData, "late">, has: (id: number) => boolean): Pick<CanvasData, "late"> => (data.late ? { late: data.late.filter(has) } : {});

/** A new Section slide. */
export const sectionSlide = (id: string, options: SectionSlideOptions & { cards: SectionSlideCard[] }): SlideDescription =>
  ({ id, type: SECTION_SLIDE, metrics: metricsOfCards(options.cards), options, headline: null, hidden: false, answers: [] });

/** Widgets that list values read as a table, whatever they draw; those that draw a line over time; and those of one figure. */
export const AS_TABLE: ReadonlySet<string> = new Set(["table", "scoreboard"]);
/** Widgets that draw a line over time. */
export const AS_LINE: ReadonlySet<string> = new Set(["line", "story-line", "forecast"]);
const AS_NUMBER: ReadonlySet<string> = new Set(["number", "big-number", "gauge", "progress", "bullet", "streak"]);

/** A Widget and the Metrics of it a slide may list, decided by the caller for the person who makes the deck. */
type Drawn = Pick<Widget, "id" | "template" | "title" | "settings" | "x" | "y" | "w" | "h"> & { metrics: readonly number[] };

/** One Widget as cards of its Section's slide: a figure, a chart of 1 or 2 Metrics, or a table; one of more Metrics than a card takes becomes several, below each other. */
function cardsOf(w: Drawn, top: number): SectionSlideCard[] {
  const ids = [...new Set(w.metrics)];
  if (!ids.length) return [];
  const title = String(w.title ?? "").trim();
  const x = Math.min(Math.max(0, w.x), LIMITS.gridColumns - 1);
  const place = { x, y: Math.min(Math.max(0, w.y - top), LIMITS.gridRows), w: Math.min(Math.max(1, w.w), LIMITS.gridColumns - x), h: Math.min(Math.max(1, w.h), 100) };
  const named = title && title.length <= LIMITS.sectionName && isTypedLine(title) ? { title } : {};
  if (ids.length === 1 && AS_NUMBER.has(w.template)) return [{ form: "number", metrics: ids, ...place, ...named }];
  if (ids.length <= 2 && !AS_TABLE.has(w.template)) return [{ form: "chart", metrics: ids, ...place, ...(AS_LINE.has(w.template) ? { line: true } : {}), ...named }];
  const tables = Array.from({ length: Math.ceil(ids.length / LIMITS.metrics) }, (_, i) => ids.slice(i * LIMITS.metrics, (i + 1) * LIMITS.metrics));
  const h = Math.max(1, Math.floor(place.h / tables.length));
  return tables.map((metrics, i) => ({ form: "table", metrics, ...place, y: Math.min(place.y + i * h, LIMITS.gridRows), h, ...named }));
}

/** What the slide of one Section holds, or null where none of its cards draws a Metric. The line is kept as its settings, never as words Ziffr wrote. */
export function sectionSlideOptions(group: SectionGroup<Drawn>): (SectionSlideOptions & { cards: SectionSlideCard[] }) | null {
  const { bar } = group;
  if (!bar) return null;
  const cards = group.cards.flatMap((w) => cardsOf(w, bar.y + bar.h));
  if (!cards.length) return null;
  const name = String(bar.title ?? "").replace(/\s+/g, " ").trim().slice(0, LIMITS.sectionName);
  const metrics = metricsOfCards(cards);
  if (cards.length > LIMITS.sectionCards || metrics.length > LIMITS.sectionMetrics) throw new Refused(`The Section "${name}" has too many cards for a deck. Leave it out, or make two Sections of it.`);
  const show = sectionLineOf(bar.settings);
  const picks = sectionPicks(bar.settings).filter((id) => metrics.includes(id));
  const words = bar.settings.sectionWords;
  return {
    name: name || "Section", cards,
    line: { show, ...(show === "metrics" && picks.length ? { metrics: picks } : {}), ...(show === "words" && words ? { words } : {}) },
    ...(bar.settings.sectionFolded ? { appendix: true } : {}),
  };
}

/** A Dashboard's Widgets as slides are made of them: those above the first Section, then its Sections that have something to draw, without the ones left out. */
export function sectionsForDeck(widgets: readonly Drawn[], leaveOut: readonly number[] = []): { above: Drawn[]; sections: { id: number; options: SectionSlideOptions & { cards: SectionSlideCard[] } }[] } {
  const groups = sectionGroups(widgets).filter((g) => !g.bar || !leaveOut.includes(Number(g.bar.id)));
  return {
    above: groups.flatMap((g) => (g.bar ? [] : g.cards)),
    sections: groups.flatMap((g) => {
      const options = sectionSlideOptions(g);
      return options ? [{ id: Number(g.bar!.id), options }] : [];
    }),
  };
}

/** A Section as the person chooses which to leave out of a deck: its bar, its name and how many slides it takes. */
export type SectionChoice = { id: number; name: string; slides: number };

/** A deck that would have more slides than one takes: nothing is made or cut. It names the Sections with their slides, so the person can leave some out. */
export class DeckTooLong extends Refused {
  constructor(readonly slides: number, readonly sections: SectionChoice[]) {
    super(`This deck would have ${slides} slides, and a deck takes ${LIMITS.slides} at most. Leave Sections out to make it shorter.`);
  }
}

/** Refuses slides that together are more than a deck takes, with the Sections to choose from. */
export function assertDeckFits(slides: number, sections: readonly { id: number; options: SectionSlideOptions }[]): void {
  if (slides > LIMITS.slides) throw new DeckTooLong(slides, sections.map(({ id, options }) => ({ id, name: options.name ?? "", slides: sectionPages(options.cards ?? []).length })));
}

/** The ids of Sections to leave out as they came from a browser: whole numbers only, no more than a Dashboard could have. */
export const sectionsLeftOut = (raw: unknown): number[] => (Array.isArray(raw) ? raw.slice(0, 1000).filter((id): id is number => Number.isSafeInteger(id) && id > 0) : []);
