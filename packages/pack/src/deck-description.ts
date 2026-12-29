// The deck description, ziffr.deck/1 (GLOSSARY: Deck, Slide, Slide Type, Deck Design; spec 0069): what a deck Ziffr
// makes stores of itself. It is content only: no number, position, colour or font. Ziffr fills the numbers in for
// whoever looks, the Deck Design says where things stand and the Theme how they look. The schema below is the only
// definition, checked by the core on every write and again on read.
// Security: a description comes from a browser, so the check is closed. It first takes a bounded copy of plain data,
// then holds it to known slide types and fields, integer ids and capped plain strings. No field holds markup, an
// address, an image or code; the typed words are only ever drawn as text. The check says nothing about who may see a
// listed Metric: that is the core's work, slide by slide.
import { APP_REFUSED } from "./file-text.js";
import { checkFormat, type FormatCheck, type Schema } from "./json-check.js";

/** The format of a deck description. A stored deck document in it is told apart from older ones by this word. */
export const DECK_DESCRIPTION_FORMAT = "ziffr.deck/1";

/** The Deck Designs (GLOSSARY: Deck Design): `band`, a headline band; `column`, a side column at the left;
 * `column-right`, that column at the right; `takeaway-bar`, a strip naming the sections at the top and a bar at the
 * bottom for the so-what; `editorial`, a large headline over thin rules with the so-what in a narrow column; `open`,
 * no panel, with the so-what in columns under the content; `big-number`, one figure large at the left; `compact`, the
 * dense one, whose slides write out more of the same figures; `kicker`, a bar in the accent, a line naming the
 * subject over each headline and a split cover with the agenda. */
export const DECK_DESIGNS = ["band", "column", "column-right", "takeaway-bar", "editorial", "open", "big-number", "compact", "kicker"] as const;
/** One Deck Design. */
export type DeckDesign = (typeof DECK_DESIGNS)[number];

/** The accents a deck may name; Ziffr says which colour each is. */
export const DECK_ACCENTS = ["orange", "blue", "violet", "teal", "amber", "sky", "rose", "slate"] as const;
/** One accent. */
export type DeckAccent = (typeof DECK_ACCENTS)[number];

/** The cover art a deck may name: Ziffr's own line drawings, which show no data. */
export const DECK_COVER_ARTS = ["steps", "hairlines", "area", "wave", "lanes", "rings", "frames", "tracks"] as const;
/** One cover art. */
export type DeckCoverArt = (typeof DECK_COVER_ARTS)[number];

/** How loud the Deck Design's panel is drawn. */
export const DECK_EMPHASES = ["strong", "quiet"] as const;
/** One emphasis. */
export type DeckEmphasis = (typeof DECK_EMPHASES)[number];

/** How a chart on a slide draws its values. */
export const SLIDE_CHART_FORMS = ["columns", "line", "ranked", "shares"] as const;
/** One form of a chart. */
export type SlideChartForm = (typeof SLIDE_CHART_FORMS)[number];

/** The exact limits a deck description is held to. `bytes` counts its JSON, `depth` how deep that may be nested. */
export const DECK_DESCRIPTION_LIMITS = {
  bytes: 524_288, depth: 8, slides: 40, metrics: 12, headline: 140, answers: 3, question: 140, answer: 400, answerLines: 4,
  minPeriods: 2, maxPeriods: 53, minTreeLevels: 2, maxTreeLevels: 3,
  kicker: 40, topic: 24, subtitle: 80, label: 40, cards: 4, side: 2, reads: 2, reviewAnswers: 7,
  sectionMetrics: 200, sectionCards: 100, sectionName: 140, sectionWords: 200, sectionPicks: 2, gridColumns: 12, gridRows: 10_000,
} as const;

const L = DECK_DESCRIPTION_LIMITS;

/** The options of a slide type that takes none. */
export type NoSlideOptions = Record<string, never>;
/** `summary`: how its one chart, of the first Metric, is drawn. `periods` left out, Ziffr picks. */
export type SummarySlideOptions = { periods?: number; target?: boolean; form?: SlideChartForm };
/** `chart`: `form` left out is columns. With `part` the next Metric fills part of each column, and with `reference`
 * one more Metric draws a reference line; either makes the slide one chart. `target` draws the target.
 * With `side`, the last so many Metrics are figure cards beside one large chart, under which the slide's question
 * stands, headed by `ask`; `lead` gives the charted Metric a card too, `rest` names what a part leaves over, and
 * the last `reads` Metrics are not shown: a card's formula reads them. */
export type ChartSlideOptions = { periods?: number; target?: boolean; form?: SlideChartForm; part?: boolean; reference?: boolean; side?: number; lead?: boolean; rest?: string; ask?: string; reads?: number; leadLast?: boolean; bridge?: boolean };
/** `table`: how many periods each trend shows. With `cards`, the first so many Metrics are figure cards over it. */
export type TableSlideOptions = { notes?: boolean; periods?: number; cards?: number; repeat?: "first" | "last"; ask?: string };
/** `review`: the headings of its two columns and of the band under them. */
export type ReviewSlideOptions = { left?: string; right?: string; next?: string };
/** `gap-table`: with `total`, the first Metric is a Total and the others are its parts; else two Breakdowns. */
export type GapTableSlideOptions = { total?: boolean };
/** `driver-tree`: how many levels of the formula are drawn, the first Metric's counted as one. */
export type DriverTreeSlideOptions = { levels?: number };

/** One card of a `section` slide: how it is drawn, its Metrics and its place on the Dashboard's grid of 12 columns. */
export type SectionSlideCard = { form: "number" | "chart" | "table"; line?: boolean; metrics: number[]; x: number; y: number; w: number; h: number; title?: string };
/** What the line of a `section` slide says: it is worded for each viewer when the slide is drawn, never stored. */
export type SectionSlideLine = { show: "problems" | "metrics" | "words" | "none"; words?: string; metrics?: number[] };
/** `section`: one Section of a Dashboard. With `appendix` it started folded there and stands at the end. */
export type SectionSlideOptions = { name?: string; cards?: SectionSlideCard[]; line?: SectionSlideLine; appendix?: boolean };

/** What `options` holds for each Slide Type. */
export type SlideOptions = {
  cover: NoSlideOptions;
  summary: SummarySlideOptions;
  chart: ChartSlideOptions;
  table: TableSlideOptions;
  "gap-table": GapTableSlideOptions;
  bridge: NoSlideOptions;
  mosaic: NoSlideOptions;
  "driver-tree": DriverTreeSlideOptions;
  questions: NoSlideOptions;
  review: ReviewSlideOptions;
  "section-summary": NoSlideOptions;
  section: SectionSlideOptions;
  definitions: NoSlideOptions;
  snapshot: NoSlideOptions;
  about: NoSlideOptions;
};

/** A Slide Type (GLOSSARY: Slide Type). */
export type SlideType = keyof SlideOptions;

/** What a Slide Type lets a slide hold. */
export type SlideTypeRule = {
  description: string;
  /** How many Metrics a slide of this type lists: the fewest and the most. */
  metrics: readonly [number, number];
  /** The most typed answers that may stand on it; left out, none. */
  answers?: number;
  options?: Record<string, Schema>;
};

// A typed string holds nothing XML forbids (control characters, lone surrogates, U+FFFE and U+FFFF), so the PowerPoint
// writer and the database take every checked word, and none of the invisible or direction-reversing characters that
// are refused in anything else a person types into Ziffr.
const CHARACTER = `[^${APP_REFUSED}\\uFFFE\\uFFFF]`;
const oneLine = (max: number, description: string): Schema => ({ type: "string", minLength: 1, maxLength: max, pattern: `^${CHARACTER}*$`, description });
const headlineWords = "one line of text without control characters or characters that reverse its direction";
const TYPED_LINE = new RegExp(`^${CHARACTER}*$`, "u");
/** Whether a text is one line a deck description takes as a headline or a question. */
export const isTypedLine = (text: string): boolean => TYPED_LINE.test(text);

const object = (description: string, properties: Record<string, Schema>, optional: Record<string, Schema> = {}): Schema => ({ type: "object", description, properties: { ...properties, ...optional }, required: Object.keys(properties), additionalProperties: false });
const orNull = (s: Schema, description: string): Schema => ({ description, oneOf: [{ type: "null" }, s] });

const positive: Schema = { type: "integer", minimum: 1, maximum: 2_147_483_647 };

const flag = (description: string): Schema => ({ type: "boolean", description });
const periods: Schema = { type: "integer", minimum: L.minPeriods, maximum: L.maxPeriods, description: "How many periods are shown." };
// A line of the CHARACTER rule below, for options that are words.
const label = (description: string): Schema => ({ type: "string", minLength: 1, maxLength: L.label, description });
const count = (max: number, description: string): Schema => ({ type: "integer", minimum: 1, maximum: max, description });
const chartOptions: Record<string, Schema> = { periods, target: flag("Draws the target."), form: { enum: [...SLIDE_CHART_FORMS], description: "Columns or a line over the periods, or the newest Breakdown as ranked bars or as the part of the whole each row is." } };

const metricId: Schema = { type: "integer", minimum: 1, maximum: 2_147_483_647 };
const cell = (minimum: number, maximum: number, description: string): Schema => ({ type: "integer", minimum, maximum, description });
const sectionOptions: Record<string, Schema> = {
  name: oneLine(L.sectionName, "the Section's heading, one line of text"),
  cards: {
    type: "array", minItems: 1, maxItems: L.sectionCards, description: "The Section's cards, placed as on the Dashboard.",
    items: object("A card.", {
      form: { enum: ["number", "chart", "table"], description: "One figure, a chart of 1 or 2 Metrics, or a row per Metric." },
      metrics: { type: "array", minItems: 1, maxItems: L.metrics, uniqueItems: true, items: metricId, description: "The card's Metrics, each listed by the slide too." },
      x: cell(0, L.gridColumns - 1, "Its first column."), y: cell(0, L.gridRows, "Its first row."), w: cell(1, L.gridColumns, "How many columns wide."), h: cell(1, 100, "How many rows tall."),
    }, { line: flag("The chart is a line; left out, columns."), title: oneLine(L.sectionName, "the card's own title, one line of text") }),
  },
  line: object("What the summary line says.", {
    show: { enum: ["problems", "metrics", "words", "none"], description: "What needs attention, one or two figures, own words, or nothing." },
  }, {
    words: oneLine(L.sectionWords, "own words, one line of text"),
    metrics: { type: "array", maxItems: L.sectionPicks, uniqueItems: true, items: metricId, description: "The Metrics whose figures the line says." },
  }),
  appendix: flag("Started folded on the Dashboard: it stands in the appendix."),
};

// The order is the one the Slide Types are listed in. A slide reads only the Metrics it lists, so a type whose Metric
// is built from others (a Total, a Derived Metric) lists those too.
const TYPES: Record<SlideType, SlideTypeRule> = {
  cover: { description: "The deck's name, the period and an agenda made from the headlines.", metrics: [0, 0] },
  summary: { description: "Up to 4 figures and a chart of the first.", metrics: [1, 4], options: chartOptions },
  chart: {
    description: "1 or 2 charts; or one with a filled part, a reference line or both; or one large one beside figure cards.", metrics: [1, 5],
    // The spec's own example puts a question beside a chart.
    answers: L.answers,
    options: {
      ...chartOptions, part: flag("The next Metric fills part of each column."), reference: flag("One more Metric draws a reference line."),
      side: count(L.side, "The last so many Metrics are figure cards beside the chart."), lead: flag("The charted Metric has a figure card too."), leadLast: flag("With “lead”: the charted Metric's card stands after the others."),
      bridge: flag("Figure cards over the chart: the listed Metrics after the first are added to it, the last is taken from it."),
      reads: count(L.reads, "The last so many Metrics are not shown; a figure's formula reads them."), rest: label("What the part leaves over is called."), ask: label("The heading over the question beside the chart."),
    },
  },
  table: { description: "One row per Metric: latest, before, change, trend, on or off target.", metrics: [1, L.metrics], answers: 1,
    options: { notes: flag("A column “What is behind it”: the newest note of each row's period."),
      periods, cards: count(L.cards, "The first so many Metrics are figure cards over the table."),
      repeat: { enum: ["first", "last"], description: "The Metrics of the cards have a row too, before or after the others." },
      ask: label("The heading over the question under a table with cards."),
    },
  },
  "gap-table": { description: "Two Breakdowns, or a Total and its parts, with the difference.", metrics: [2, L.metrics], options: { total: flag("The first Metric is a Total and the others are its parts.") } },
  bridge: { description: "The change since the period before, a step per part. The first Metric is the one bridged.", metrics: [1, L.metrics] },
  mosaic: { description: "A Breakdown with parents as columns as wide as their share.", metrics: [1, 1] },
  "driver-tree": {
    description: "A Derived Metric, listed first, and what its formula reads.", metrics: [1, L.metrics],
    options: { levels: { type: "integer", minimum: L.minTreeLevels, maximum: L.maxTreeLevels, description: "How many levels are drawn." } },
  },
  questions: { description: "Up to 3 questions with typed answers.", metrics: [0, L.metrics], answers: L.answers },
  review: {
    description: "Typed answers in two columns, with the last one in a band under them.", metrics: [0, L.metrics], answers: L.reviewAnswers,
    options: { left: label("The left column's heading."), right: label("The right column's heading."), next: label("The band's heading."), figures: flag("One column of questions beside figure cards of up to 2 listed Metrics.") },
  },
  "section-summary": { description: "The headings of the deck's Section slides, each with its line, worded for the viewer.", metrics: [0, 0] },
  section: { description: "One Section of a Dashboard: its line as the headline and its cards, on as many slides as they need.", metrics: [1, L.sectionMetrics], options: sectionOptions },
  definitions: { description: "Each Metric and how it is calculated.", metrics: [1, L.metrics] },
  snapshot: { description: "A Snapshot Part: drawn from the numbers a Snapshot keeps, for whoever may open them. It lists no Metric.", metrics: [0, 0] },
  about: { description: "About these slides, written by Ziffr: always the last slide, never changed or hidden.", metrics: [0, 0] },
};

/** What each Slide Type lets a slide hold: the one list, which Deck Templates are checked against too. */
export const SLIDE_TYPE_RULES: Readonly<Record<SlideType, SlideTypeRule>> = TYPES;

/** Every Slide Type of this format. */
export const SLIDE_TYPES = Object.keys(TYPES) as SlideType[];

/** How many Metrics a slide of each type lists. */
export const SLIDE_METRICS: Readonly<Record<SlideType, { min: number; max: number }>> = Object.fromEntries(
  SLIDE_TYPES.map((t) => [t, { min: TYPES[t].metrics[0], max: TYPES[t].metrics[1] }]),
) as Record<SlideType, { min: number; max: number }>;

/** A question on a slide with what a person typed under it. `writtenOn` is the day, as 2026-11-27, or null. */
export type SlideAnswer = { question: string; text: string; writtenOn: string | null };

/** Which Snapshot Part a `snapshot` slide draws: the Snapshot and the Widget it kept. Ids only, so the stored deck holds
 * no name, number or Metric of the Snapshot (spec 0061). */
export type SlideSnapshot = { id: number; part: number };

/** One slide of a deck description. Naming the type, as in `SlideDescription<"chart">`, narrows its options. */
export type SlideDescription<T extends SlideType = SlideType> = {
  [K in T]: {
    id: string;
    type: K;
    /** The ids of the only Metrics the slide reads, in the order the type reads them. */
    metrics: number[];
    options: SlideOptions[K];
    /** The person's own headline; null for Ziffr's. */
    headline: string | null;
    /** The slide's own short name, for its kicker line and the agenda. */
    kicker?: string;
    /** A headline in words with `{value:N}` and `{change:N}`, N counting the slide's Metrics from 0. */
    says?: string;
    hidden: boolean;
    answers: SlideAnswer[];
  } & (K extends "snapshot" ? { snapshot: SlideSnapshot } : { snapshot?: never });
}[T];

/** A deck description: what is stored of a deck Ziffr makes. The slides stand in the order of the list. */
export type DeckDescription = {
  format: typeof DECK_DESCRIPTION_FORMAT;
  design: DeckDesign;
  emphasis: DeckEmphasis;
  accent?: DeckAccent;
  art?: DeckCoverArt;
  /** The subject, in a kicker design's line over each headline. */
  topic?: string;
  /** A kicker design's line under the cover's title. */
  subtitle?: string;
  slides: SlideDescription[];
};

function slideSchema(type: SlideType): Schema {
  const rule = TYPES[type];
  const [min, max] = rule.metrics;
  // The last slide is Ziffr's own: nothing on it is a person's to write or hide.
  const fixed = type === "about";
  return object(rule.description, {
    // First, so that the checks name a slide's branch by it.
    type: { const: type },
    id: { type: "string", pattern: "^sl_[a-z0-9]{1,32}$", description: "“sl_” followed by 1 to 32 small letters or digits" },
    metrics: { type: "array", minItems: min, maxItems: max, uniqueItems: true, items: { type: "integer", minimum: 1, maximum: 2_147_483_647 }, description: "The ids of the only Metrics the slide reads." },
    // Words among the options are held to the same one line as every typed word.
    options: { type: "object", description: "What this Slide Type lets a deck set; every field may be left out.", properties: Object.fromEntries(Object.entries(rule.options ?? {}).map(([k, o]) => [k, o.type === "string" ? { ...o, pattern: `^${CHARACTER}*$` } : o])), additionalProperties: false },
    headline: fixed ? { type: "null" } : orNull(oneLine(L.headline, headlineWords), "The person's own headline; null for Ziffr's."),
    hidden: fixed ? { type: "boolean", const: false } : { type: "boolean" },
    answers: { type: "array", maxItems: rule.answers ?? 0, items: { $ref: "#/$defs/answer" } },
    ...(type === "snapshot" ? { snapshot: object("The Snapshot Part drawn.", { id: positive, part: positive }) } : {}),
  }, fixed || type === "snapshot" ? {} : {
    kicker: oneLine(L.kicker, headlineWords),
    says: oneLine(L.headline, "a headline with {value:N} and {change:N} for the figures of the slide's Metrics"),
  });
}

/** The JSON Schema of ziffr.deck/1: the one definition `checkDeckDescription` runs. */
export const DECK_DESCRIPTION_SCHEMA: Schema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  title: "Ziffr deck description (ziffr.deck/1)",
  ...object("A deck Ziffr makes: its slides, with no number and no position.", {
    format: { const: DECK_DESCRIPTION_FORMAT, description: "The format and its version." },
    design: { enum: [...DECK_DESIGNS], description: "The Deck Design." },
    emphasis: { enum: [...DECK_EMPHASES], description: "How loud the design's panel is." },
    slides: { type: "array", minItems: 1, maxItems: L.slides, items: { oneOf: SLIDE_TYPES.map(slideSchema) }, description: "The slides, in order; an “about” slide, if there is one, is the last." },
  }, {
    accent: { enum: [...DECK_ACCENTS], description: "The accent." },
    art: { enum: [...DECK_COVER_ARTS], description: "The cover art." },
    topic: oneLine(L.topic, headlineWords),
    subtitle: oneLine(L.subtitle, headlineWords),
  }),
  $defs: {
    answer: object("A question and what a person typed under it.", {
      question: oneLine(L.question, headlineWords),
      text: {
        type: "string", maxLength: L.answer, pattern: `^${CHARACTER}*(?:\\n${CHARACTER}*){0,${L.answerLines - 1}}$`,
        description: `text of at most ${L.answerLines} lines without control characters or characters that reverse its direction`,
      },
      writtenOn: orNull({ type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "a day such as 2026-11-27" }, "The day the answer was written."),
    }),
  },
};

const isDay = (day: string) => {
  const t = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().startsWith(day);
};

/** What the schema cannot say: where the about slide stands, ids used once, real days and what some options need. */
function meaning(d: DeckDescription, at: (path: string, message: string) => void) {
  const ids = new Set<string>();
  const last = d.slides.length - 1;
  d.slides.forEach((s, i) => {
    const here = `slides[${i}]`;
    if (s.type === "about" && i !== last) at(here, "is an “about” slide: there is one, and it is the last slide.");
    if (ids.has(s.id)) at(`${here}.id`, `“${s.id}” is used by an earlier slide.`);
    ids.add(s.id);
    s.answers.forEach((a, k) => {
      if (a.writtenOn !== null && !isDay(a.writtenOn)) at(`${here}.answers[${k}].writtenOn`, `“${a.writtenOn}” is not a day of the calendar.`);
    });
    if (s.type === "chart") chartMeaning(s, here, at);
    if (s.type === "section") sectionMeaning(s, here, at);
    const rows = s.type === "table" ? tableCardsProblem(s.options, s.metrics.length) : null;
    if (rows) at(`${here}.options.cards`, rows);
    const said = s.says === undefined ? null : saysProblem(s.says, s.metrics.length);
    if (said) at(`${here}.says`, said);
    if (s.type === "gap-table" && !s.options.total && s.metrics.length !== 2) at(`${here}.metrics`, "must list 2 Metrics, unless the option “total” is on.");
  });
}

/** A Section slide reads the Metrics it lists and no other, so that whoever may not see one is found by the list alone. */
function sectionMeaning(s: { metrics: number[]; options: SectionSlideOptions }, here: string, at: (path: string, message: string) => void) {
  const listed = new Set(s.metrics);
  const { cards, line, name } = s.options;
  if (!name) at(`${here}.options.name`, "is missing: a Section slide has a heading.");
  if (!cards) at(`${here}.options.cards`, "is missing: a Section slide has at least one card.");
  (cards ?? []).forEach((c, i) => {
    const card = `${here}.options.cards[${i}]`;
    if (c.metrics.some((m) => !listed.has(m))) at(`${card}.metrics`, "must be listed by the slide too.");
    if (c.form === "number" && c.metrics.length !== 1) at(`${card}.metrics`, "must be one Metric, for a figure.");
    if (c.form === "chart" && c.metrics.length > 2) at(`${card}.metrics`, "must be 1 or 2 Metrics, for a chart.");
    if (c.x + c.w > L.gridColumns) at(`${card}.w`, `must end within the ${L.gridColumns} columns.`);
  });
  if ((line?.metrics ?? []).some((m) => !listed.has(m))) at(`${here}.options.line.metrics`, "must be listed by the slide too.");
}

/** What is wrong with the figure cards of a table of `count` Metrics. */
export function tableCardsProblem({ cards, repeat }: TableSlideOptions, count: number): string | null {
  if (cards === undefined || cards < count || (repeat !== undefined && cards === count)) return null;
  return "must leave at least one Metric for the table.";
}

/** What is wrong with a chart of `count` Metrics under these options: its Metrics are one each of up to 2 charts, or
 * those of one chart with a filled part or a reference line. */
export function chartMetricsProblem({ part, reference, form, side, lead, rest, ask, reads, leadLast, bridge }: ChartSlideOptions, count: number): { field: "options.part" | "options.reference" | "options.side" | "metrics"; message: string } | null {
  if (bridge) {
    if (part || reference || (form !== undefined && form !== "columns") || side !== undefined || lead || rest !== undefined) return { field: "options.side", message: "cannot be set with “bridge”, which draws columns under its own cards." };
    return count >= 3 && count <= L.cards ? null : { field: "metrics", message: `must list 3 to ${L.cards} Metrics: the one bridged, those added and the one taken away.` };
  }
  if (leadLast && !lead) return { field: "options.side", message: "needs “lead” for “leadLast” to place its card." };
  if (rest !== undefined && !part) return { field: "options.part", message: "must be on for “rest” to name what it leaves over." };
  if (side === undefined && (lead || ask !== undefined || reads !== undefined)) return { field: "options.side", message: "is needed for “lead”, “ask” and “reads”." };
  if (side !== undefined || rest !== undefined) {
    if (reference || (form !== undefined && form !== "columns")) return { field: "options.side", message: "takes columns without a reference line." };
    if ((side ?? 0) + Number(lead ?? false) > L.side) return { field: "options.side", message: `and “lead” make at most ${L.side} figure cards.` };
    const wanted = 1 + Number(part ?? false) + (side ?? 0) + (reads ?? 0);
    return count === wanted ? null : { field: "metrics", message: `must list ${wanted} Metrics: the chart's, its part if it has one, then those beside it, then those only read.` };
  }
  if (part && (form !== undefined && form !== "columns")) return { field: "options.part", message: "needs columns: a line has no part to fill." };
  if (reference && (form === "ranked" || form === "shares")) return { field: "options.reference", message: "needs columns or a line: a chart of one period has no reference line." };
  const extra = Number(part ?? false) + Number(reference ?? false);
  if (!extra && count > 2) return { field: "metrics", message: "lists at most 2 Metrics, a chart each, unless “part” or “reference” is on." };
  if (extra && count !== 1 + extra) return { field: "metrics", message: `must list ${1 + extra} Metrics: the chart's, then its part and its reference as the options say.` };
  return null;
}

const PLACE = /\{(?:value|change):(\d{1,2})\}/g;

/** What is wrong with a headline's words that name figures of the `count` Metrics of their slide. */
export function saysProblem(says: string, count: number): string | null {
  if (/[{}]/.test(says.replace(PLACE, ""))) return "may hold braces only as {value:N} and {change:N}.";
  const over = [...says.matchAll(PLACE)].find((m) => Number(m[1]) >= count);
  return over ? `names figure ${over[1]}, and the slide lists ${count}, counted from 0.` : null;
}

function chartMeaning(s: SlideDescription<"chart">, here: string, at: (path: string, message: string) => void) {
  const wrong = chartMetricsProblem(s.options, s.metrics.length);
  if (wrong) at(`${here}.${wrong.field}`, wrong.message);
}

const NOT_PLAIN = "holds something that is not plain data (text, numbers, true or false, null, lists and objects).";

/** A copy of `value` made of plain data only, or what is wrong with it. It stops as soon as the value is nested too
 * deeply or must be larger than allowed, so no later step walks more than that; the copy is what gets checked and
 * kept, so a value cannot say one thing to the check and another to whoever reads it next. */
function plainCopy(value: unknown): { copy: unknown } | { problem: string } {
  // Every value and every character of a text or field name takes at least one byte of JSON.
  let room: number = L.bytes;
  let problem = "";
  const refuse = (message: string) => void (problem ||= message);
  const spend = (n: number) => (room -= n) >= 0 || (refuse(`is larger than ${L.bytes / 1024} KB.`), false);
  const walk = (v: unknown, depth: number): unknown => {
    if (problem || !spend(typeof v === "string" ? v.length + 1 : 1)) return null;
    if (v === null || typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v))) return v;
    if (typeof v !== "object") return refuse(NOT_PLAIN);
    if (depth > L.depth) return refuse(`is nested more than ${L.depth} levels deep.`);
    if (Array.isArray(v)) {
      // By index: a hole in a list is not a value, and a very long empty list ends at the limit.
      const out: unknown[] = [];
      for (let i = 0; i < v.length && !problem; i++) out.push(walk(v[i], depth + 1));
      return out;
    }
    const proto: unknown = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) return refuse(NOT_PLAIN);
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v)) {
      if (problem || !spend(k.length)) break;
      // A plain record: "__proto__" and friends are data here, never the object's prototype.
      Object.defineProperty(out, k, { value: walk((v as Record<string, unknown>)[k], depth + 1), enumerable: true, writable: true, configurable: true });
    }
    return out;
  };
  const copy = walk(value, 1);
  if (!problem && new TextEncoder().encode(JSON.stringify(copy)).length > L.bytes) refuse(`is larger than ${L.bytes / 1024} KB.`);
  return problem ? { problem } : { copy };
}

/** Checks an untrusted deck description, already read from JSON. What passes is returned as a copy of its own: use
 * that, not the value given. */
export function checkDeckDescription(value: unknown): FormatCheck<DeckDescription> {
  const plain = plainCopy(value);
  if ("problem" in plain) return { ok: false, problems: [{ path: "", line: null, message: `The deck description ${plain.problem}` }] };
  return checkFormat({ family: "ziffr.deck", reads: [DECK_DESCRIPTION_FORMAT], schema: DECK_DESCRIPTION_SCHEMA, meaning }, plain.copy);
}
