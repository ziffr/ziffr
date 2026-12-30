// What may become of a made deck's description (GLOSSARY: Deck Description, Slide Type; spec 0069): the changes a
// person's form makes, clearing the answers, and the slides made from a list of Metrics. Pure: deck-write.ts decides who
// may do it and stores the result. A form sends changes, never a whole document, so a browser can name no Metric.
import { checkDeckDescription, isTypedLine, SLIDE_TYPE_RULES, DECK_DESCRIPTION_FORMAT, DECK_DESCRIPTION_LIMITS as LIMITS, type DeckDescription, type DeckDesign, type DeckEmphasis, type SlideChartForm, type SlideDescription, type SlideType } from "@ziffr/pack/deck-description";
import { Forbidden, Refused } from "./actor";
import { AS_LINE, AS_TABLE, assertDeckFits, SECTION_SUMMARY_SLIDE, sectionSlide, sectionsForDeck, slideCount } from "./deck-sections";
import { canBeChart, canBeTable } from "./deck-drawing/chart-form";

/** What a form changes of a made deck. A field left out stays; an empty headline means Ziffr's own. */
export type DeckChange = {
  design?: DeckDesign;
  emphasis?: DeckEmphasis;
  slides?: ({ id: string; hidden?: boolean; headline?: string | null; answers?: { question: string; text: string }[]; notes?: boolean } & SlideChartChange)[];
};

/** What a form changes of the chart on a chart or summary slide, or of a plain table. The form "table" makes a chart
 * slide a table of the same Metrics, and any other form makes that table charts again. A null form or periods means Ziffr picks. */
export type SlideChartChange = { form?: SlideChartForm | "table" | null; target?: boolean; periods?: number | null };

/** Who changes it: the slides they are sent, how their words are taken, and the day written. */
export type DeckWriter = { sees: (slide: SlideDescription) => boolean; words: (text: string) => string; today: string };

const UNREADABLE = "Ziffr could not read this change. Reload the deck and try again.";
const NOT_KEPT = `These slides cannot be saved. A headline holds up to ${LIMITS.headline} characters, a question up to ${LIMITS.question}, a question slide or chart up to ${LIMITS.answers} answers, a review slide up to ${LIMITS.reviewAnswers}, of ${LIMITS.answer} characters in at most ${LIMITS.answerLines} lines, all in plain text.`;

/** A value from a browser as an object with no other keys than these. */
function only(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some((k) => !keys.includes(k))) throw new Refused(UNREADABLE);
  return value as Record<string, unknown>;
}

/** Typed words as stored: trimmed, with plain line breaks. */
function typed(value: unknown, words: DeckWriter["words"]): string {
  if (typeof value !== "string") throw new Refused(UNREADABLE);
  // Far over any limit: refused before the words are looked at.
  if (value.length > 4 * LIMITS.answer) throw new Refused(NOT_KEPT);
  const text = value.replace(/\r\n?/g, "\n").trim();
  return text && words(text);
}

/** A slide's answers as stored. Ziffr dates them: words that stand as they were keep their day. */
function answersFrom(value: unknown, slide: SlideDescription, by: DeckWriter): SlideDescription["answers"] {
  const stored = slide.answers;
  if (!Array.isArray(value) || value.length > (SLIDE_TYPE_RULES[slide.type].answers ?? 0)) throw new Refused(NOT_KEPT);
  return value.map((entry) => {
    const a = only(entry, ["question", "text"]);
    const question = typed(a.question, by.words), text = typed(a.text, by.words);
    return { question, text, writtenOn: text ? (stored.find((s) => s.text === text)?.writtenOn ?? by.today) : null };
  });
}

/** A slide's type and options with the form's change to its chart. What is left at Ziffr's own choice is not stored. */
function chartOptionsFrom({ form, target, periods }: Record<string, unknown>, slide: SlideDescription): Pick<SlideDescription, "type" | "options"> {
  const table = canBeChart(slide);
  if ((slide.type !== "chart" && slide.type !== "summary" && !table) || (target !== undefined && typeof target !== "boolean")) throw new Refused(UNREADABLE);
  // To or from a table only the periods are carried over: the other Slide Type knows none of the rest.
  const toTable = form === "table" && slide.type === "chart";
  if (toTable && !canBeTable(slide)) throw new Refused(UNREADABLE);
  const toChart = table && form !== undefined && form !== "table";
  const type = toTable ? "table" : toChart ? "chart" : slide.type;
  const stored = slide.options as Record<string, unknown>;
  const options: Record<string, unknown> = type === slide.type ? { ...stored } : stored.periods === undefined ? {} : { periods: stored.periods };
  // The values themselves are held to the format's choices and limits by the check of the whole description.
  if (periods !== undefined) options.periods = periods;
  if (type !== "table") {
    if (form !== undefined) options.form = form;
    if (target !== undefined) options.target = target;
  }
  for (const key of ["form", "periods"]) if (options[key] === null) delete options[key];
  if (options.target === true) delete options.target;
  return { type, options } as Pick<SlideDescription, "type" | "options">;
}

/** A table slide's options with "What is behind it" switched on or off; off is not stored. */
function notesOption(slide: SlideDescription, notes: unknown): SlideDescription["options"] {
  if (slide.type !== "table" || typeof notes !== "boolean") throw new Refused(UNREADABLE);
  const options: Record<string, unknown> = { ...(slide.options as Record<string, unknown>), notes };
  if (!notes) delete options.notes;
  return options as SlideDescription["options"];
}

/** A description that passes its checks, or a refusal in plain words. */
function checked(description: unknown): DeckDescription {
  const result = checkDeckDescription(description);
  if (!result.ok) throw new Refused(NOT_KEPT);
  return result.value;
}

/** The stored description with a form's change. A slide the writer is not sent and a slide the deck does not have are
 * refused alike, so an id tells nothing. */
export function changedDescription(stored: DeckDescription, change: unknown, by: DeckWriter): DeckDescription {
  const { design, emphasis, slides = [] } = only(change, ["design", "emphasis", "slides"]);
  if (!Array.isArray(slides) || slides.length > LIMITS.slides) throw new Refused(UNREADABLE);
  const changed = new Map<string, unknown>();
  for (const entry of slides) {
    const { id, hidden, headline, answers, notes, ...chart } = only(entry, ["id", "hidden", "headline", "answers", "notes", "form", "target", "periods"]);
    if (typeof id !== "string" || changed.has(id)) throw new Refused(UNREADABLE);
    const slide = stored.slides.find((s) => s.id === id);
    if (!slide || !by.sees(slide)) throw new Forbidden();
    const next = { ...slide, ...(Object.keys(chart).length ? chartOptionsFrom(chart, slide) : {}) };
    changed.set(id, {
      ...next,
      ...(notes === undefined ? {} : { options: notesOption(next as SlideDescription, notes) }),
      ...(hidden === undefined ? {} : { hidden }),
      ...(headline === undefined ? {} : { headline: headline === null ? null : typed(headline, by.words) || null }),
      ...(answers === undefined ? {} : { answers: answersFrom(answers, slide, by) }),
    });
  }
  return checked({ ...stored, ...(design === undefined ? {} : { design }), ...(emphasis === undefined ? {} : { emphasis }), slides: stored.slides.map((s) => changed.get(s.id) ?? s) });
}

/** The description with the answers emptied on the slides the writer is sent; the questions stay for the next meeting. */
export function clearedDescription(stored: DeckDescription, sees: DeckWriter["sees"]): DeckDescription {
  return checked({ ...stored, slides: stored.slides.map((s) => (sees(s) ? { ...s, answers: s.answers.map((a) => ({ ...a, text: "", writtenOn: null })) } : s)) });
}

/** The description without one slide. A slide the writer is not sent and a slide the deck does not have are refused alike,
 * so an id tells nothing; the cover and the last slide stay, as every made deck has them. */
export function slideRemovedDescription(stored: DeckDescription, slideId: unknown, sees: DeckWriter["sees"]): DeckDescription {
  const slide = typeof slideId === "string" ? stored.slides.find((s) => s.id === slideId) : undefined;
  if (!slide || !sees(slide)) throw new Forbidden();
  if (slide.type === "cover" || slide.type === "about") throw new Refused("The cover and the last slide stay on every deck.");
  return checked({ ...stored, slides: stored.slides.filter((s) => s !== slide) });
}

const SUMMARY_METRICS = 4;
/** Slides a deck has whatever it shows: cover, summary and about. */
const FRAME_SLIDES = 3;
/** The most Metrics a made deck takes: all of them are in the table and the definitions, with room for one chart. */
export const MAX_DECK_METRICS = Math.floor((LIMITS.slides - FRAME_SLIDES - 1) / 2) * LIMITS.metrics;

/** The slides of a new deck about these Metrics, in their order: cover, summary, one chart each while there is room,
 * a table and the definitions of all of them, and about. No Metric is left out of the table or the definitions. */
export function describedFrom(metricIds: readonly number[], offered: ReadonlySet<number> = new Set()): DeckDescription {
  const ids = [...new Set(metricIds)];
  if (!ids.length) throw new Refused("This dashboard shows no Metric, so there are no slides to make.");
  if (ids.length > MAX_DECK_METRICS) throw new Refused(`A deck takes ${MAX_DECK_METRICS} Metrics at most, and this dashboard shows ${ids.length}.`);
  const groups = Array.from({ length: Math.ceil(ids.length / LIMITS.metrics) }, (_, i) => ids.slice(i * LIMITS.metrics, (i + 1) * LIMITS.metrics));
  const own = ids.filter((id) => !offered.has(id));
  const ownGroups = Array.from({ length: Math.ceil(own.length / LIMITS.metrics) }, (_, i) => own.slice(i * LIMITS.metrics, (i + 1) * LIMITS.metrics));
  const charts = ids.slice(0, LIMITS.slides - FRAME_SLIDES - groups.length - ownGroups.length);
  const slides: [SlideType, number[]][] = [
    ["cover", []],
    ["summary", ids.slice(0, SUMMARY_METRICS)],
    ...charts.map((id): [SlideType, number[]] => ["chart", [id]]),
    ...groups.map((g): [SlideType, number[]] => ["table", g]),
    // A definitions slide shows a description and a Calculation Note, which an Offer does not carry: no offered Metric is on it (spec 0100 decision 4).
    ...ownGroups.map((g): [SlideType, number[]] => ["definitions", g]),
    ["about", []],
  ];
  return describedAs(slides);
}

/** The slides of a new deck about a Dashboard: as `describedFrom` where it has no Section; else a cover, a Summary of two or more Sections, the slides of the cards above the first Section, one
 * slide per Section, the definitions, the Sections that start folded as an appendix, and about. Each Widget lists only Metrics its maker sees. Throws DeckTooLong, and cuts nothing, where a
 * deck cannot hold them all. */
export function describedFromDashboard(widgets: Parameters<typeof sectionsForDeck>[0], offered: ReadonlySet<number> = new Set(), leaveOut: readonly number[] = []): DeckDescription {
  const { above, sections } = sectionsForDeck(widgets, leaveOut);
  const lead = [...new Set(above.flatMap((w) => w.metrics))];
  if (!sections.length) return describedFrom(lead, offered);
  const slide = (type: SlideType, metrics: number[]) => ({ type, metrics, options: {}, headline: null, hidden: false, answers: [] });
  const parts = sections.map((s) => sectionSlide("", s.options));
  const own = [...new Set([...lead, ...parts.flatMap((s) => s.metrics)])].filter((id) => !offered.has(id));
  const definitions = Array.from({ length: Math.ceil(own.length / LIMITS.metrics) }, (_, i) => slide("definitions", own.slice(i * LIMITS.metrics, (i + 1) * LIMITS.metrics)));
  const tables = Array.from({ length: Math.ceil(lead.length / LIMITS.metrics) }, (_, i) => slide("table", lead.slice(i * LIMITS.metrics, (i + 1) * LIMITS.metrics)));
  const summary = lead.length ? [slide("summary", lead.slice(0, SUMMARY_METRICS))] : [];
  const contents = sections.length > 1 ? [slide(SECTION_SUMMARY_SLIDE, [])] : [];
  const rest = 2 + contents.length + summary.length + tables.length + definitions.length + parts.reduce((n, s) => n + slideCount(s), 0);
  assertDeckFits(rest, sections);
  // As without Sections: a chart each while there is room, and the table has them all.
  const charts = lead.slice(0, LIMITS.slides - rest).map((id) => slide("chart", [id]));
  const folded = (s: (typeof parts)[number]) => (s.options as { appendix?: boolean }).appendix === true;
  const slides = [slide("cover", []), ...contents, ...summary, ...charts, ...tables, ...parts.filter((s) => !folded(s)), ...definitions, ...parts.filter(folded), slide("about", [])];
  return checked({ format: DECK_DESCRIPTION_FORMAT, design: "band", emphasis: "strong", slides: slides.map((s, i) => ({ ...s, id: `sl_${i + 1}` })) as SlideDescription[] });
}

/** The one slide a Widget becomes (spec 0069): a chart of 1 or 2 Metrics, a chart each, or else a table. Its title is
 * the slide's own headline where a headline can hold it; else Ziffr writes one. A Widget with no Metric (a note) or more
 * than one slide lists becomes none, and says why. */
export function widgetSlide(widget: { template: string; title: string | null }, metricIds: readonly number[], id: string): SlideDescription {
  const metrics = [...new Set(metricIds)];
  if (!metrics.length) throw new Refused("This widget shows no Metric, so there is no slide to make from it.");
  if (metrics.length > LIMITS.metrics) throw new Refused(`A slide takes ${LIMITS.metrics} Metrics at most, and this widget shows ${metrics.length}.`);
  const title = widget.title?.trim() ?? "";
  const rest = { id, metrics, headline: title && title.length <= LIMITS.headline && isTypedLine(title) ? title : null, hidden: false, answers: [] };
  if (metrics.length > 2 || AS_TABLE.has(widget.template)) return { ...rest, type: "table", options: {} };
  return { ...rest, type: "chart", options: AS_LINE.has(widget.template) ? { form: "line" } : {} };
}

/** The description with one more slide at the end, before the about slide, which stays last. */
export function descriptionWithSlide(stored: DeckDescription, slide: SlideDescription): DeckDescription {
  if (stored.slides.length >= LIMITS.slides || stored.slides.reduce((n, s) => n + slideCount(s), 0) + slideCount(slide) > LIMITS.slides) throw new Refused(`A deck takes ${LIMITS.slides} slides at most, and this one has ${stored.slides.reduce((n, s) => n + slideCount(s), 0)}.`);
  const end = stored.slides.at(-1)?.type === "about" ? stored.slides.length - 1 : stored.slides.length;
  return checked({ ...stored, slides: [...stored.slides.slice(0, end), slide, ...stored.slides.slice(end)] });
}

/** A new deck around one slide: a cover before it and the about slide after it. */
export function descriptionAround(slide: SlideDescription): DeckDescription {
  const frame = describedAs([["cover", []], ["about", []]]);
  return descriptionWithSlide(frame, slide);
}

/** A new description with these slides, in the first design: Ziffr's headlines, nothing hidden, no answers. */
function describedAs(slides: readonly [SlideType, number[]][]): DeckDescription {
  return checked({
    format: DECK_DESCRIPTION_FORMAT,
    design: "band",
    emphasis: "strong",
    slides: slides.map(([type, metrics], i) => ({ id: `sl_${i + 1}`, type, metrics, options: {}, headline: null, hidden: false, answers: [] })),
  });
}

/** A made deck's description once a deletion has dropped the Metrics' slides (metric-delete-rules.ts), as it may be
 * stored: checked as every other write. A Metric's deletion is never refused for what is left of a deck, and what fails
 * the checks is never stored: such a deck keeps only a new cover and the last slide, which name no Metric and hold
 * nobody's words. The Version before holds the rest. */
export function descriptionAfterDeletion(left: unknown): DeckDescription {
  try {
    return checked(left);
  } catch (err) {
    if (!(err instanceof Refused)) throw err;
    return describedAs([["cover", []], ["about", []]]);
  }
}
