// The Deck Template file format ziffr.deck-template/4 (GLOSSARY: Deck Template, Slot, Slide Type, Pack; spec 0069):
// a starting point for a deck Ziffr makes. It lists Slide Types and the Slots each slide reads, and is content only:
// no number, position, shape, colour or font. Making a deck from it writes a deck description (ziffr.deck/1) in which
// the Metrics that fill the Slots stand where the Slots stood. /1, /2 and /3 (deck-template-file.ts) are drawn slides
// and are read for ever, as before. The schema below is the only definition, checked wherever such a file is read;
// docs/reference is generated from it.
// Security: a Pack is untrusted input. The check is closed: known Slide Types, fields and options, Slot numbers that
// exist, and words that are plain text of one line, without markup or web addresses, and without anything a deck
// description refuses, so a checked template can only ever make a description that passes its own check.
import { checkFormat, parseJson, type FormatCheck, type Schema } from "./json-check.js";
import { itemKey, PLAIN, plainText, textPasses } from "./file-text.js";
import { refusedOutsidePack, TEMPLATE_SLOTS, type DashboardTemplateFile } from "./dashboard-template-file.js";
import { checkDeckTemplateFileValue, DECK_TEMPLATE_LIMITS, deckTemplateReferences, type DeckTemplateFile } from "./deck-template-file.js";
import { chartMetricsProblem, DECK_DESCRIPTION_LIMITS, DECK_DESIGNS, DECK_EMPHASES, DECK_ACCENTS, DECK_COVER_ARTS, isTypedLine, saysProblem, tableCardsProblem, SLIDE_METRICS, SLIDE_TYPE_RULES, SLIDE_TYPES, type DeckAccent, type DeckCoverArt, type DeckDesign, type DeckEmphasis, type SlideOptions, type SlideType } from "./deck-description.js";

/** The format that lists Slide Types and Slots, from which Ziffr makes a deck. */
export const DECK_TEMPLATE_FORMAT_4 = "ziffr.deck-template/4";

/** The first Ziffr that reads ziffr.deck-template/4: a Pack holding one states at least this `ziffr` minimum. */
export const DESCRIBED_DECKS_SINCE = "0.23";

const D = DECK_DESCRIPTION_LIMITS;

/** The exact limits a /4 file is held to beside those of every Deck Template. Ziffr adds the last slide itself, so a
 * template holds one slide fewer than a deck. */
export const DESCRIBED_DECK_TEMPLATE_LIMITS = { slides: D.slides - 1, slidesSlots: D.metrics, headline: D.headline, questions: D.reviewAnswers, question: D.question } as const;

const L = DESCRIBED_DECK_TEMPLATE_LIMITS;

/** A Slide Type a template may list: every one but `about`, which Ziffr writes itself, `snapshot`, and the slides of a
 * Dashboard's Sections, whose cards stand on that Dashboard's grid and name its Metrics, which a template's Slots cannot say. */
export type TemplateSlideType = Exclude<SlideType, "about" | "snapshot" | "section" | "section-summary">;

/** One slide of a /4 template. `slots` are places in the file's `slots`, in the order the Slide Type reads them. */
export type DescribedTemplateSlide<T extends TemplateSlideType = TemplateSlideType> = {
  [K in T]: {
    type: K;
    slots?: number[];
    options?: SlideOptions[K];
    /** An own headline; left out, Ziffr writes it from the numbers. */
    headline?: string;
    /** The slide's own short name, for its kicker line and the agenda. */
    kicker?: string;
    /** A headline in words with `{value:N}` and `{change:N}`, N counting the slide's `slots` from 0. */
    says?: string;
    /** The questions a person answers on the slide, on a chart, a questions or a review slide. */
    questions?: string[];
  };
}[T];

/** A /4 Deck Template file. */
export type DescribedDeckTemplateFile = {
  format: typeof DECK_TEMPLATE_FORMAT_4;
  name: string;
  description?: string;
  slots: DashboardTemplateFile["slots"];
  theme?: string;
  /** The Deck Design a deck starts with; left out, `band`. */
  design?: DeckDesign;
  /** How loud the design's panel starts; left out, `strong`. */
  emphasis?: DeckEmphasis;
  accent?: DeckAccent;
  art?: DeckCoverArt;
  /** The subject, in a kicker design's line over each headline. */
  topic?: string;
  /** A kicker design's line under the cover's title. */
  subtitle?: string;
  /** False leaves out “About these slides” at the end. */
  about?: boolean;
  slides: DescribedTemplateSlide[];
};

/** A Deck Template file of any format. */
export type AnyDeckTemplateFile = DeckTemplateFile | DescribedDeckTemplateFile;

/** Whether a Deck Template file lists Slide Types (/4) rather than drawn slides (/1 to /3). */
export const isDescribedDeckTemplate = (t: { format?: unknown }): t is DescribedDeckTemplateFile => t.format === DECK_TEMPLATE_FORMAT_4;

/** The most Slots a template slide of each type names. A Total, a Breakdown and a Derived Metric are one Slot: the
 * parts and inputs the slide also reads are added when the deck is made. */
const slotCount = (type: TemplateSlideType): [number, number] =>
  type === "bridge" || type === "driver-tree" ? [1, 1] : type === "gap-table" ? [1, 2] : [SLIDE_METRICS[type].min, SLIDE_METRICS[type].max];

const words = (max: number, description: string): Schema => ({ ...plainText(max, description), minLength: 1 });

function slideSchema(type: TemplateSlideType): Schema {
  const rule = SLIDE_TYPE_RULES[type];
  const [min, max] = slotCount(type);
  const asks = type === "questions";
  return {
    type: "object",
    description: rule.description,
    properties: {
      // First, so that the checks name a slide's branch by it.
      type: { const: type },
      ...(max ? { slots: { type: "array", minItems: min, maxItems: max, uniqueItems: true, items: { type: "integer", minimum: 0, maximum: TEMPLATE_SLOTS.maxItems! - 1 }, description: "The Slots the slide reads, by their place in “slots” counted from 0, in the order the type reads them." } as Schema } : {}),
      options: { type: "object", description: "What this Slide Type lets a deck set; every field may be left out.", properties: Object.fromEntries(Object.entries(rule.options ?? {}).map(([k, o]) => [k, o.type === "string" ? words(o.maxLength!, "one line of plain text, without markup or web addresses") : o])), additionalProperties: false },
      headline: words(L.headline, "one line of plain text, without markup or web addresses"),
      kicker: words(D.kicker, "one line of plain text, without markup or web addresses"),
      // Its braces are no plain text, so what it may hold is checked in `meaning`.
      says: { type: "string", minLength: 1, maxLength: L.headline, description: "One line of plain text with {value:N} and {change:N} for the figures of the slide's Slots." },
      ...(rule.answers ? { questions: { type: "array", minItems: 1, maxItems: rule.answers, items: words(L.question, "one line of plain text, without markup or web addresses"), description: "The questions a person answers on the slide." } as Schema } : {}),
    },
    required: ["type", ...(min ? ["slots"] : []), ...(asks ? ["questions"] : [])],
    additionalProperties: false,
  };
}

/** The Slide Types a template may list, as a list: `TemplateSlideType` names them. */
export const TEMPLATE_SLIDE_TYPES = SLIDE_TYPES.filter((t): t is TemplateSlideType => t !== "about" && t !== "snapshot" && t !== "section" && t !== "section-summary");

/** The JSON Schema of ziffr.deck-template/4: the one definition the checks run and docs/reference is generated from. */
export const DECK_TEMPLATE_4_SCHEMA: Schema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://ziffr.net/schemas/ziffr.deck-template-4.json",
  title: "Ziffr Deck Template (ziffr.deck-template/4)",
  description: "A starting point for a deck Ziffr makes: its slides by Slide Type, with the Metrics left open as Slots. It holds no number, position, code, image or link.",
  type: "object",
  properties: {
    format: { const: DECK_TEMPLATE_FORMAT_4, description: "The format and its version." },
    name: { ...plainText(DECK_TEMPLATE_LIMITS.name), minLength: 1 },
    description: plainText(DECK_TEMPLATE_LIMITS.description),
    slots: TEMPLATE_SLOTS,
    theme: itemKey("in a Pack: the key of one of its Themes, which a deck made from the template starts with"),
    design: { enum: [...DECK_DESIGNS], description: "The Deck Design the deck starts with; left out, “band”." },
    emphasis: { enum: [...DECK_EMPHASES], description: "How loud the design's panel starts; left out, “strong”." },
    slides: { type: "array", minItems: 1, maxItems: L.slides, items: { oneOf: TEMPLATE_SLIDE_TYPES.map(slideSchema) }, description: "The slides, in order. Ziffr adds “About these slides” as the last one, unless “about” is false." },
    accent: { enum: [...DECK_ACCENTS], description: "The accent of a deck made from the template." },
    art: { enum: [...DECK_COVER_ARTS], description: "The cover art." },
    topic: words(D.topic, "one line of plain text, without markup or web addresses"),
    subtitle: words(D.subtitle, "one line of plain text, without markup or web addresses"),
    about: { type: "boolean", description: "False leaves out “About these slides”." },
  },
  required: ["format", "name", "slots", "slides"],
  additionalProperties: false,
};

/** What the schema cannot say: Slots that exist, what some options need, and words a deck description takes. */
function meaning(t: DescribedDeckTemplateFile, at: (path: string, message: string) => void) {
  const typed = (path: string, text: string) => {
    if (!isTypedLine(text)) at(path, "must be one line of text without control characters or characters that reverse its direction.");
  };
  if (t.topic !== undefined) typed("topic", t.topic);
  if (t.subtitle !== undefined) typed("subtitle", t.subtitle);
  t.slides.forEach((s, i) => {
    const here = `slides[${i}]`;
    const slots = s.slots ?? [];
    slots.forEach((n, k) => {
      if (n >= t.slots.length) at(`${here}.slots[${k}]`, `names Slot ${n}, and the Slots of this file are 0 to ${t.slots.length - 1}.`);
    });
    if (s.headline !== undefined) typed(`${here}.headline`, s.headline);
    s.questions?.forEach((q, k) => typed(`${here}.questions[${k}]`, q));
    if (s.kicker !== undefined) typed(`${here}.kicker`, s.kicker);
    for (const [name, option] of Object.entries(s.options ?? {})) if (typeof option === "string" && name !== "form") typed(`${here}.options.${name}`, option);
    if (s.says !== undefined) {
      typed(`${here}.says`, s.says);
      const said = saysProblem(s.says, slots.length) ?? (textPasses(PLAIN, s.says.replace(/[{}]/g, "")) ? null : "must be plain text, without markup or web addresses.");
      if (said) at(`${here}.says`, said);
    }
    const rows = s.type === "table" ? tableCardsProblem(s.options ?? {}, slots.length) : null;
    if (rows) at(`${here}.options.cards`, rows);
    if (s.type === "chart") {
      const wrong = chartMetricsProblem(s.options ?? {}, slots.length);
      if (wrong) at(`${here}.${wrong.field === "metrics" ? "slots" : wrong.field}`, wrong.message.replace("Metrics", "Slots"));
    }
    if (s.type === "gap-table" && slots.length !== (s.options?.total ? 1 : 2))
      at(`${here}.slots`, s.options?.total ? "must name 1 Slot, the Total's: its parts are added when the deck is made." : "must name 2 Slots, unless the option “total” is on.");
  });
}

/** Checks a /4 file already read from JSON; which Pack items it names is checked by its Pack. */
export function checkDescribedDeckTemplateFileValue(value: unknown, lines: Map<string, number> = new Map()): FormatCheck<DescribedDeckTemplateFile> {
  return checkFormat({ family: "ziffr.deck-template", reads: [DECK_TEMPLATE_FORMAT_4], schema: DECK_TEMPLATE_4_SCHEMA, meaning }, value, lines);
}

/** Checks a Deck Template of any format already read from JSON, by the checks of the format it says it is in. */
export function checkAnyDeckTemplateFileValue(value: unknown, lines: Map<string, number> = new Map()): FormatCheck<AnyDeckTemplateFile> {
  return (value as { format?: unknown } | null)?.format === DECK_TEMPLATE_FORMAT_4 ? checkDescribedDeckTemplateFileValue(value, lines) : checkDeckTemplateFileValue(value, lines);
}

/** Checks a /4 file's text on its own, outside a Pack, where it can name no other item. */
export function checkDescribedDeckTemplateFile(textIn: string): FormatCheck<DescribedDeckTemplateFile> {
  const parsed = parseJson(textIn, { maxBytes: DECK_TEMPLATE_LIMITS.bytes, maxDepth: DECK_TEMPLATE_LIMITS.depth });
  if (!parsed.ok) return parsed;
  const res = checkDescribedDeckTemplateFileValue(parsed.value, parsed.lines);
  if (!res.ok) return res;
  return refusedOutsidePack(res, Object.values(deckTemplateReferences(res.value)).flat(), parsed.lines);
}
