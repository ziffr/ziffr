// The View Design format, ziffr.view/1 (GLOSSARY: View Design): a View written as a file of Slots, marks and what each
// shows, drawn by Ziffr's own renderer. Plain data, never code: the schema below is the only definition, checked on the
// server whenever a design is saved and in the Playground as it is typed, and docs/reference is generated from it.
// Security: nothing in a design is run. It holds no web addresses, HTML, scripts or styles, unknown fields are
// refused, and every number it shows comes from the core's verified functions, never from the file.
import { checkSchema, parseJson, type Problem, type Schema } from "./json-check.js";
import { plainText, words } from "./file-text.js";
import { ANALYSIS_RECIPE_SCHEMA, ANALYSIS_RECIPE_SCHEMA_2, checkAnalysisRecipeValue, drawnOutputs, type AnyAnalysisRecipe } from "./analysis-recipe.js";

/** The format this Ziffr writes; it reads every version in `VIEW_FORMATS`. */
export const VIEW_FORMAT = "ziffr.view/1";
/** Every View Design format Ziffr ever published, oldest first. A file made in any of them still loads. */
export const VIEW_FORMATS = [VIEW_FORMAT] as const;
/** Where editors find the JSON Schema of this format (docs.ziffr.net serves `docs/reference`); written as `$schema` at the top of every file Ziffr exports. */
export const VIEW_SCHEMA_URL = "https://docs.ziffr.net/schemas/ziffr.view-1.json";

/** The exact limits a View Design is held to, so a file can never be large enough to slow down anyone who opens it. */
export const VIEW_LIMITS = { bytes: 65_536, depth: 10, slots: 4, parts: 12, marksInPlot: 12, partsInGroup: 12, pieces: 12, marks: 48, name: 80, description: 300, label: 60, text: 200 } as const;

/** What a mark may show of a Metric's values: always computed by the core (shownSeries, the forecast), never by a design. */
export type SeriesShow = "values" | "forecast" | "target.line" | RecipeShow;
/** An output of the design's Analysis Recipe, by its step: computed by the library's verified functions. */
export type RecipeShow = `recipe.${string}`;
/** The values a text may show, each written by the core (formatValue in the Number Style, pointName, compare). */
export type TextShow = (typeof TEXT_SHOWS)[number] | RecipeShow;
/** A colour, always a Theme token: so a design fits every Theme. */
export type Tone = (typeof TONES)[number];
/** When a part is drawn: an option that is on, or something the data has. All must hold. */
export type Flag = (typeof FLAGS)[number];
/** How a text looks, from the Theme's type scale. */
export type TextStyle = (typeof TEXT_STYLES)[number];

/** A piece of a text: words of the design (drawn as text, always), or a value the core writes. */
export type Piece = string | { show: TextShow; style?: "strong"; before?: string; after?: string };

/** A mark inside a plot: drawn against the plot's scales. */
export type PlotMark =
  | { mark: "line"; show: SeriesShow; tone?: Tone; detail?: "plain" | "full"; dash?: boolean; weight?: "light" | "regular" | "strong"; when?: Flag[] }
  | { mark: "area"; show: "forecast.range"; tone?: Tone; when?: Flag[] }
  | { mark: "bar"; show: "values" | RecipeShow; tone?: Tone; when?: Flag[] }
  | { mark: "point"; show: "pairs" | "drivers.pairs"; tone?: Tone; when?: Flag[] }
  | { mark: "band"; show: "target"; when?: Flag[] }
  | { mark: "rule"; show: "target.min" | "target.max" | RecipeShow; tone?: Tone; when?: Flag[] }
  | { mark: "range"; show: "forecast.range"; centre?: boolean; tone?: Tone; when?: Flag[] };

/** A part of a design's layout, drawn top to bottom (or side by side in a row group). */
export type Part =
  | { mark: "text"; content: Piece[]; style?: TextStyle; when?: Flag[] }
  | { mark: "group"; direction: "row" | "column"; align?: "start" | "center"; style?: TextStyle; parts: Part[]; when?: Flag[] }
  | { mark: "plot"; axes: "none" | "compact" | "regular"; x?: "period" | "value"; grid?: "none" | "horizontal" | "both"; scale?: "padded" | "auto" | "tight"; marks: PlotMark[]; when?: Flag[] }
  | { mark: "gauge"; show: "latest"; when?: Flag[] }
  | { mark: "rows"; show: "values" | "correlations" | "matrix" | "reasons"; limit?: "rows" | number; when?: Flag[] }
  | { mark: "range"; show: RecipeShow; tone?: Tone; when?: Flag[] }
  | { mark: "bridge"; show: RecipeShow; when?: Flag[] }
  | { mark: "polar"; show: "values" | RecipeShow; when?: Flag[] }
  | { mark: "radar"; show: "latest"; against?: "previous"; when?: Flag[] }
  | { mark: "tree"; show: "formula" | "breakdown"; when?: Flag[] }
  | { mark: "progress"; show: "latest"; when?: Flag[] }
  | { mark: "bullet"; show: "latest"; when?: Flag[] }
  | { mark: "scoreboard"; show: "latest"; when?: Flag[] }
  | { mark: "stacked"; show: "breakdown"; when?: Flag[] }
  | { mark: "pareto"; show: "latest"; when?: Flag[] }
  | { mark: "slope"; show: "latest"; when?: Flag[] }
  | { mark: "cumulative"; show: "year"; when?: Flag[] }
  | { mark: "bump"; show: "breakdown"; when?: Flag[] }
  | { mark: "heatmap"; show: "values"; when?: Flag[] }
  | { mark: "histogram"; show: "values"; when?: Flag[] }
  | { mark: "control"; show: "values"; when?: Flag[] }
  | { mark: "funnel"; show: "steps"; when?: Flag[] }
  | { mark: "cohort"; show: "breakdown"; when?: Flag[] };

/** How many Metrics a scoreboard has rows for, at least and at most: fewer than 3 read better as number Widgets, more than 12 cannot be taken in at a glance. */
export const SCOREBOARD = { min: 3, max: 12 } as const;

/** How many spokes (a radar) or periods (a polar plot) are drawn, at least and at most: fewer than 3 is a line, more than 12 cannot be read. */
export const SPOKES = { min: 3, max: 12 } as const;

/** How many Metrics a progress mark draws bars for: one bar each, so more than this would not fit where one gauge does. */
export const PROGRESS_BARS = { max: 12 } as const;
/** How many Metrics a bullet mark draws rows for: a row each, label above and bar full width, so more than this would not fit a card on a phone. */
export const BULLET_ROWS = { max: 12 } as const;
/** How many steps a funnel mark draws, at least and at most: one bar each under the other, so more than this could not be told apart on a phone. */
export const FUNNEL_STEPS = { min: 2, max: 8 } as const;
/** How many rows (or Metrics) a slope mark draws: two points and a line each, so more could not be told apart. */
export const SLOPE_ROWS = 12;

/** What a slope mark compares, as a person chooses it when placing the design: the rows of a Breakdown against the period before (previous) or a year earlier (year), several Metrics (metrics), or what was placed (auto: several Metrics, else the rows of a Breakdown). */
export const SLOPE_CHOICES = ["auto", "previous", "year", "metrics"] as const;

/** A place a design is filled with Metrics when it is used (GLOSSARY: Slot): one, or several for small multiples. */
export type DesignSlot = { label: string; metrics: "one" | "several"; min?: number };

/** What a person may change when placing a design, with its default (GLOSSARY: Widget settings). */
export type DesignOptions = {
  window?: { label?: string; default: number };
  rows?: { label?: string; default: number };
  showTarget?: { label?: string; default: boolean };
  showForecast?: { label?: string; default: boolean };
  /** What a slope mark compares (SLOPE_CHOICES). */
  slope?: { label?: string; default: (typeof SLOPE_CHOICES)[number] };
  /** It may be shown by a longer period than the Metric's own (GLOSSARY: Display Period); the Metric's own by default. */
  display?: { label?: string };
};

/** A View written as a file (GLOSSARY: View Design), in the newest format. */
export type ViewDesign = {
  format: typeof VIEW_FORMAT;
  name: string;
  description?: string;
  kind: "metric" | "analysis";
  slots: DesignSlot[];
  size: { w: number; h: number };
  options?: DesignOptions;
  /** What it says while a Slot is not filled or its Metrics have too little in common. */
  empty?: string;
  /** An Analysis Recipe the design draws: its Slots are the design's first Metrics, in order. */
  analysis?: AnyAnalysisRecipe;
  parts: Part[];
};

const TEXT_SHOWS = [
  "metric.name", "latest.value", "latest.period", "latest.status", "latest.approval", "target.note",
  "forecast.value", "forecast.period", "forecast.low", "forecast.high",
  "correlation.strength", "correlation.r", "correlation.over",
  "drivers.name", "drivers.strength", "drivers.over",
] as const;
const TONES = ["data", "muted", "ink", "good", "bad", "accent", "status"] as const;
const FLAGS = ["showTarget", "showForecast", "hasForecast", "hasNote", "manyValues"] as const;
const TEXT_STYLES = ["headline", "value", "body", "caption", "note"] as const;

const text = (max: number, description: string): Schema => plainText(max, description);
const flags: Schema = { type: "array", maxItems: FLAGS.length, items: { enum: [...FLAGS] }, description: "Drawn only when all of these hold: showTarget and showForecast are the options; hasForecast, hasNote and manyValues (two or more values) are about the data." };
const esc = (x: string) => x.replace(/\./g, "\\.");
// What a mark shows: one of the core's results, or "recipe." and a step of the design's Analysis Recipe.
const shows = (names: readonly string[], recipe: boolean, what: string): Schema => ({
  type: "string",
  pattern: `^(?:${names.map(esc).join("|")}${recipe ? "|recipe\\.[a-z][a-zA-Z0-9]{0,23}" : ""})$`,
  description: `one of ${names.map((n) => `“${n}”`).join(", ")}${recipe ? `, or “recipe.” and a step of the design's analysis` : ""} (${what})`,
});
// A table of the design's analysis, which only a range or a bridge mark draws.
const recipeTable = (what: string): Schema => ({ type: "string", pattern: "^recipe\\.[a-z][a-zA-Z0-9]{0,23}$", description: `“recipe.” and a step of the design's analysis (${what})` });
const tone: Schema = { enum: [...TONES], description: "A Theme colour: data, muted, ink, good, bad, accent, or status (by the target: bad when off target)." };
const mark = (name: string, description: string, props: Record<string, Schema>, required: string[] = []): Schema => ({
  type: "object",
  description,
  properties: { mark: { const: name }, ...props, when: { $ref: "#/$defs/when" } },
  required: ["mark", ...required],
  additionalProperties: false,
});

/** The JSON Schema of ziffr.view/1: the one definition the checks run and docs/reference is generated from. */
export const VIEW_DESIGN_SCHEMA: Schema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://ziffr.net/schemas/ziffr.view-1.json",
  title: "Ziffr View Design (ziffr.view/1)",
  description: "A View written as a file: its Slots, its marks and what each shows, and its Theme colours. It holds no code.",
  type: "object",
  properties: {
    // Only for editors: it is never fetched or followed, and the checks drop it, so a saved design never holds it.
    $schema: { type: "string", maxLength: 200, description: "The address of this schema, so an editor offers completion and help. Ignored by Ziffr and not kept." },
    format: { const: VIEW_FORMAT, description: "The format and its version." },
    name: { ...text(VIEW_LIMITS.name, "plain text, without markup or web addresses"), minLength: 1 },
    description: text(VIEW_LIMITS.description, "plain text, without markup or web addresses"),
    kind: { enum: ["metric", "analysis"], description: "Draws one Metric, or analyses several." },
    slots: { type: "array", minItems: 1, maxItems: VIEW_LIMITS.slots, items: { $ref: "#/$defs/slot" }, description: "The Metrics it takes, in order." },
    size: {
      type: "object",
      description: "Its size when placed on a dashboard, in grid columns and rows.",
      properties: { w: { type: "integer", minimum: 1, maximum: 12 }, h: { type: "integer", minimum: 2, maximum: 24 } },
      required: ["w", "h"],
      additionalProperties: false,
    },
    options: {
      type: "object",
      description: "What a person may change when placing it, with the defaults.",
      properties: {
        window: { $ref: "#/$defs/countOption" },
        rows: { $ref: "#/$defs/countOption" },
        showTarget: { $ref: "#/$defs/switchOption" },
        showForecast: { $ref: "#/$defs/switchOption" },
        slope: { $ref: "#/$defs/slopeOption" },
        display: {
          type: "object",
          description: "It may be shown by a longer period than the Metric's own, its values combined by the Metric's Aggregation (Show by).",
          properties: { label: text(VIEW_LIMITS.label, "plain text, without markup or web addresses") },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    empty: text(VIEW_LIMITS.text, "plain text, without markup or web addresses"),
    analysis: {
      oneOf: [ANALYSIS_RECIPE_SCHEMA, ANALYSIS_RECIPE_SCHEMA_2].map((r) => ({ ...r, $schema: undefined, $id: undefined, title: undefined, description: undefined })),
      description: "An Analysis Recipe (ziffr.analysis/1 or ziffr.analysis/2) the design draws; its Slots are the design's first Metrics, in order.",
    },
    parts: { type: "array", minItems: 1, maxItems: VIEW_LIMITS.parts, items: { $ref: "#/$defs/part" }, description: "What it draws, top to bottom." },
  },
  required: ["format", "name", "kind", "slots", "size", "parts"],
  additionalProperties: false,
  $defs: {
    when: flags,
    slot: {
      type: "object",
      properties: {
        label: { ...text(VIEW_LIMITS.label, "plain text, without markup or web addresses"), minLength: 1 },
        metrics: { enum: ["one", "several"], description: "One Metric, or several (small multiples, a matrix)." },
        min: { type: "integer", minimum: 1, maximum: 12, description: "For several: how many it needs at least." },
      },
      required: ["label", "metrics"],
      additionalProperties: false,
    },
    countOption: {
      type: "object",
      properties: { label: text(VIEW_LIMITS.label, "plain text, without markup or web addresses"), default: { type: "integer", minimum: 1, maximum: 120 } },
      required: ["default"],
      additionalProperties: false,
    },
    switchOption: {
      type: "object",
      properties: { label: text(VIEW_LIMITS.label, "plain text, without markup or web addresses"), default: { type: "boolean" } },
      required: ["default"],
      additionalProperties: false,
    },
    slopeOption: {
      type: "object",
      description: "What a slope mark compares: the rows of a Breakdown against the period before (previous) or a year earlier (year), several Metrics (metrics), or what was placed (auto).",
      properties: { label: text(VIEW_LIMITS.label, "plain text, without markup or web addresses"), default: { enum: [...SLOPE_CHOICES] } },
      required: ["default"],
      additionalProperties: false,
    },
    piece: {
      oneOf: [
        words(VIEW_LIMITS.text),
        {
          type: "object",
          description: "A value the core writes, in the Workspace's Number Style.",
          properties: {
            show: shows(TEXT_SHOWS, true, "a value the core writes"),
            style: { enum: ["strong"] },
            before: words(VIEW_LIMITS.label),
            after: words(VIEW_LIMITS.label),
          },
          required: ["show"],
          additionalProperties: false,
        },
      ],
    },
    part: {
      oneOf: [
        mark("text", "Words and values, drawn as text.", { content: { type: "array", minItems: 1, maxItems: VIEW_LIMITS.pieces, items: { $ref: "#/$defs/piece" } }, style: { enum: [...TEXT_STYLES] } }, ["content"]),
        mark("group", "Parts side by side (a row) or stacked (a column).", {
          direction: { enum: ["row", "column"] },
          align: { enum: ["start", "center"] },
          style: { enum: [...TEXT_STYLES] },
          parts: { type: "array", minItems: 1, maxItems: VIEW_LIMITS.partsInGroup, items: { $ref: "#/$defs/part" } },
        }, ["direction", "parts"]),
        mark("plot", "A chart: marks against a period or value axis and a value axis.", {
          axes: { enum: ["none", "compact", "regular"] },
          x: { enum: ["period", "value"] },
          grid: { enum: ["none", "horizontal", "both"] },
          scale: { enum: ["padded", "auto", "tight"] },
          marks: { type: "array", minItems: 1, maxItems: VIEW_LIMITS.marksInPlot, items: { $ref: "#/$defs/plotMark" } },
        }, ["axes", "marks"]),
        mark("gauge", "Where the latest value sits against the target.", { show: { const: "latest" } }, ["show"]),
        mark("rows", "Table rows: the latest values; the Metrics ranked by how much they move with the first (correlations), or every pair (matrix); or why Metrics were left out of a comparison (reasons).", { show: { enum: ["values", "correlations", "matrix", "reasons"] }, limit: { oneOf: [{ type: "string", enum: ["rows"] }, { type: "integer", minimum: 1, maximum: 120 }] } }, ["show"]),
        mark("polar", `Values around a circle: the periods of a series as angles in the order given, the values as the distance from the centre, which is 0; ${SPOKES.min} to ${SPOKES.max} periods, none below 0.`, { show: shows(["values"], true, "a series") }, ["show"]),
        mark("radar", `Several Metrics as spokes on one shape, in the order of the Slots, ${SPOKES.min} to ${SPOKES.max} of them: each spoke has its own scale, from the Metric's lowest value of the periods shown at the centre to its highest at the rim. With against, the period before is drawn as a second, dashed shape.`, { show: { const: "latest" }, against: { const: "previous" } }, ["show"]),
        mark("progress", `One compact bar per Metric of the Slots, in order, ${PROGRESS_BARS.max} at most: the latest value against the Metric's Target Range, with its name, its value and, in words, how far along it is. The bar is filled to the latest value on a scale that includes the target (a lighter band for a range, a tick for one bound); its colour says only whether the value is on target.`, { show: { const: "latest" } }, ["show"]),
        mark("bullet", `One row per Metric of the Slots, in order, ${BULLET_ROWS.max} at most, with the name above and the bar the full width: the latest value as a bar from 0, the Metric's Target Range as a lighter band behind it (a short line for a one-sided target), and the end of the Metric's forecast, when it has one, as a diamond with its period and value written. Colour says only whether the value is on target; the words say it too. A Metric without a Target Range is drawn as the bar alone and says "No Target Range".`, { show: { const: "latest" } }, ["show"]),
        mark("scoreboard", `One row for each of ${SCOREBOARD.min} to ${SCOREBOARD.max} Metrics, in the order of the Slots: its name, latest value, change against the previous period, whether it is on target, and a small trend.`, { show: { const: "latest" } }, ["show"]),
        mark("range", "One bar per row, from its low to its high end, with its middle value: a driver's effect with its range (the table of the `effects` step of the design's analysis).", { show: recipeTable("a table with a low and a high end for each row, from the `effects` step"), tone }, ["show"]),
        mark("bridge", "Steps from a start, each part going up or down, and an end (the table of the `bridge` step of the design's analysis).", { show: recipeTable("the table of the `bridge` step") }, ["show"]),
        mark("stacked", "One bar per period, stacked from that period's Breakdown: the largest rows of the newest period (at most 5) as their own segments in a stable order and colour, every other row as one muted Other; a period without a Breakdown is left out and counted, and a negative row is refused in words.", { show: { const: "breakdown" } }, ["show"]),
        mark("pareto", "The rows of the Metric's latest Breakdown as bars from largest to smallest, ten at most and the rest in one muted \"Other\" bar, with a line of the running share of the total (0 to 100 %) and a reference at 80 %. Only positive rows count.", { show: { const: "latest" } }, ["show"]),
        mark("slope", `Two points per row joined by a line, on two vertical axes (before on the left, now on the right): the rows of a Breakdown in two periods, or ${SLOPE_ROWS} Metrics at most of one unit, each against its period before. Both sides share one scale; labels name each end and the change in words, and only the largest rise and the largest fall are highlighted. The option “slope” chooses what is compared.`, { show: { const: "latest" } }, ["show"]),
        mark("cumulative", "The running total of the Metric since the start of its year, restarting each year, with a line for the plan (the running total of its Target Series, or of its target when that has one bound; drawn when the option showTarget is on) and a lighter one for last year. The Metric's Aggregation must be sum; any other is refused in words.", { show: { const: "year" } }, ["show"]),
        mark("bump", "A bump chart: one line per row of the Metric's Breakdown across its periods, the vertical axis the rank (1 at the top) and not the value; at most 8 rows (the best average rank), a row a period lacks is a gap and never last, ties share the better rank, and the row that gained the most places says so in words; a period without a Breakdown is left out and counted.", { show: { const: "breakdown" } }, ["show"]),
        mark("heatmap", "The periods of one Metric as a grid of squares shaded by value: a daily Metric as weeks in columns and weekdays in rows, a weekly one as ISO years by week 1 to 53, a monthly one as years by the months of the Workspace's year. Five steps of the data tone by each value's rank among the squares drawn; darker is a higher value, never a better one. A period without a value is an empty outline, never a 0. A Metric by quarter or year is refused in words. The option “window” counts weeks (daily) or years (weekly, monthly).", { show: { const: "values" } }, ["show"]),
        mark("histogram", "How the values of one Metric spread: its periods sorted into equal bins from the lowest to the highest value, one bar per bin with its count written above it (an empty bin is an empty slot, bars start at 0). The bin of the latest value has a marker and the words \"latest: 412\"; a bracket under the bars shows the usual range (10th to 90th percentile). Needs at least 8 periods of values and says so in words otherwise; a value that is not a number is refused, never counted as 0. At most 12 bins, 8 on a narrow phone.", { show: { const: "values" } }, ["show"]),
        mark("control", "A control chart: one Metric's values as a line, its usual range (the Method \"usual range\": the 10th to the 90th percentile of its own history, from the values since a level shift where there is one) as a band, each value outside the band as a larger ring with a triangle (up above, down below) and its period and value written, and the stretch since the change the Method \"change point\" finds shaded, where it finds one. Nothing else is marked: no run rules. A Metric with fewer than 8 periods of values, with all values the same or with many gaps is not drawn: the chart says why and lists what it needs. The latest period is left out while it is still running; at most the latest 24 values are drawn.", { show: { const: "values" } }, ["show"]),
        mark("funnel", "A funnel: the Metrics of the Slots, in the order the person picked them, as one bar under the other, each from 0 on a scale that ends at the largest step, with its value written, its share of the first step and the drop from the step before (\"-35 %, 120 lost\"). Every step is read for the latest period all steps have. The Metrics must share one unit and one period, each be used once, and be 2 to 8 in all; otherwise the chart says why and draws nothing. A step larger than the one before is not a funnel: the chart says so and draws no drop. A step the viewer may not see is left out and said to be not available, without its name or value.", { show: { const: "steps" } }, ["show"]),
        mark("cohort", "A Cohort Grid: the Metric's Breakdown whose rows are START PERIODS (labels like 2026-01, 2026-Q1 or a first day, in the Metric's own period), as a grid of start period (rows) by periods since start (columns, 0 is the start period itself). A cell is the value of that row in that period as it was given and, after the first, its share of the row's first value (not for a unit in %); lighter and darker mean only lower and higher, every value is written. A start with no row in a period stays blank, never 0; a period still running is marked. It draws the latest 12 starts and 12 columns and says how many were not drawn, and needs at least 2 starts and 2 periods. Where a row's label is not a period of the Metric's kind, the chart names it and draws nothing. It scrolls sideways inside its own card.", { show: { const: "breakdown" } }, ["show"]),
        mark("tree", "Boxes inside boxes, every box an exact number. `show` is `formula`: the parts of a Derived Metric's formula, from the Metric's own value in its latest period down through each part; the parts of a sum share the width of the box above them by their size, the factors of a product or a ratio are laid side by side equally and are not to scale; the first Slot must be a Derived Metric whose inputs are all shared with the viewer; at most 4 levels and 24 boxes. `show` is `breakdown`: the rows of the Metric's newest Breakdown, a row under the row it is a part of (a Breakdown row may name a parent row, at most 4 levels down and 200 rows), under the Metric's own value for that period; a row's number is its own as it was given and where its parts add up to another number both are said, a negative row is hatched, at most 24 boxes with the smallest rows grouped as Other rows.", { show: { enum: ["formula", "breakdown"] } }, ["show"]),
      ],
    },
    plotMark: {
      oneOf: [
        mark("line", "A line through the values.", { show: shows(["values", "forecast", "target.line"], true, "a series"), tone, detail: { enum: ["plain", "full"] }, dash: { type: "boolean" }, weight: { enum: ["light", "regular", "strong"], description: "light: a fine line, slightly faded; strong: the line of a Metric's own values." } }, ["show"]),
        mark("area", "A filled range.", { show: { const: "forecast.range" }, tone }, ["show"]),
        mark("bar", "One bar per period.", { show: shows(["values"], true, "a series"), tone }, ["show"]),
        mark("point", "One point per period two Metrics share: the first against the second (pairs), or against the one that moves most with it (drivers.pairs).", { show: { enum: ["pairs", "drivers.pairs"] }, tone }, ["show"]),
        mark("band", "The target range.", { show: { const: "target" } }, ["show"]),
        mark("rule", "A straight line across the plot.", { show: shows(["target.min", "target.max"], true, "one value"), tone }, ["show"]),
        mark("range", "The forecast's likely range at each period, drawn as a bar from low to high, with the forecast as its middle value when `centre` is true.", { show: { const: "forecast.range" }, centre: { type: "boolean" }, tone }, ["show"]),
      ],
    },
  },
};

/** The result of checking a View Design: the design, or every problem found with its line. */
export type DesignCheck = { ok: true; design: ViewDesign } | { ok: false; problems: Problem[] };

/** Checks a View Design's text: size and depth, the schema, then what the schema cannot say. Runs on every save. */
export function checkViewDesign(textIn: string): DesignCheck {
  const parsed = parseJson(textIn, { maxBytes: VIEW_LIMITS.bytes, maxDepth: VIEW_LIMITS.depth });
  if (!parsed.ok) return parsed;
  return checkViewDesignValue(parsed.value, parsed.lines);
}

/** Checks a View Design already read from JSON (`lines` names where each path starts, when known). */
export function checkViewDesignValue(value: unknown, lines: Map<string, number> = new Map(), schema: Schema = VIEW_DESIGN_SCHEMA): DesignCheck {
  const fmt = value && typeof value === "object" && !Array.isArray(value) ? (value as { format?: unknown }).format : undefined;
  // An unknown version is named as one, not as a list of fields that do not fit.
  if (typeof fmt === "string" && fmt.startsWith("ziffr.view/") && !(VIEW_FORMATS as readonly string[]).includes(fmt))
    return { ok: false, problems: [{ path: "format", line: lines.get("format") ?? null, message: `This file is in format ${fmt}; this Ziffr reads ${VIEW_FORMATS.join(", ")}. Update Ziffr, or save the design again in ${VIEW_FORMAT}.` }] };
  const problems = checkSchema(schema, value, lines);
  if (problems.length) return { ok: false, problems };
  // `$schema` is for editors alone: dropped from the checked design; a design stored raw elsewhere (a Free layout's seed) may still carry it, which is harmless as it is never read and never written back out.
  const rest = { ...(value as Record<string, unknown>) };
  delete rest.$schema;
  const design = rest as unknown as ViewDesign;
  const more = meaning(design, lines);
  return more.length ? { ok: false, problems: more } : { ok: true, design };
}

/** What the schema cannot say: limits across the whole file, and parts that need what the design does not declare. */
function meaning(d: ViewDesign, lines: Map<string, number>): Problem[] {
  const out: Problem[] = [];
  const at = (path: string, message: string) => out.push({ path, line: lines.get(path) ?? null, message });
  const metrics = d.slots.reduce((n, s) => n + (s.metrics === "several" ? 2 : 1), 0);
  // The fewest Metrics the design always has: a Slot of several holds at least its "min".
  const fewest = d.slots.reduce((n, s) => n + (s.metrics === "several" ? (s.min ?? 1) : 1), 0);
  let count = 0;
  const flagsOk = (when: Flag[] | undefined, path: string) => {
    for (const [n, f] of (when ?? []).entries()) if ((f === "showTarget" || f === "showForecast") && !d.options?.[f]) at(`${path}.when[${n}]`, `uses the option “${f}”, which the design does not declare under options.`);
  };
  const needsTwo = (path: string, what: string) => {
    if (metrics < 2) at(path, `${what} needs two Metrics: give the design a second Slot, or a Slot of several.`);
  };
  const walk = (parts: Part[], path: string) =>
    parts.forEach((p, n) => {
      const here = `${path}[${n}]`;
      count++;
      flagsOk(p.when, here);
      if (p.mark === "group") walk(p.parts, `${here}.parts`);
      if (p.mark === "plot") {
        p.marks.forEach((m, k) => {
          count++;
          flagsOk(m.when, `${here}.marks[${k}]`);
          if (m.mark === "point") needsTwo(`${here}.marks[${k}]`, "A point mark of pairs");
        });
        const pairs = p.marks.some((m) => m.mark === "point");
        if (pairs !== (p.x === "value")) at(here, pairs ? "A plot of pairs needs “x”: “value”." : "A plot with “x”: “value” draws pairs: give it a point mark.");
      }
      if (p.mark === "text")
        p.content.forEach((c, k) => {
          if (typeof c !== "string" && (c.show.startsWith("correlation.") || c.show.startsWith("drivers."))) needsTwo(`${here}.content[${k}]`, `“${c.show}”`);
        });
      if (p.mark === "rows" && p.limit === "rows" && !d.options?.rows) at(`${here}.limit`, "uses the option “rows”, which the design does not declare under options.");
      if (p.mark === "rows" && p.show !== "values") needsTwo(here, `Rows of ${p.show}`);
      if (p.mark === "radar" && (fewest < SPOKES.min || fewest > SPOKES.max)) at(here, `A radar needs ${SPOKES.min} to ${SPOKES.max} spokes: give the design ${SPOKES.min} Slots, or a Slot of several with “min”: ${SPOKES.min}, and no more than ${SPOKES.max} in all.`);
      if (p.mark === "progress" && fewest > PROGRESS_BARS.max) at(here, `A progress mark draws ${PROGRESS_BARS.max} bars at most: give the design no more than ${PROGRESS_BARS.max} Metrics.`);
      if (p.mark === "bullet" && fewest > BULLET_ROWS.max) at(here, `A bullet mark draws ${BULLET_ROWS.max} rows at most: give the design no more than ${BULLET_ROWS.max} Metrics.`);
      if (p.mark === "scoreboard" && (fewest < SCOREBOARD.min || fewest > SCOREBOARD.max)) at(here, `A scoreboard needs ${SCOREBOARD.min} to ${SCOREBOARD.max} Metrics: give the design a Slot of several with “min”: ${SCOREBOARD.min}, and no more than ${SCOREBOARD.max} in all.`);
      if (p.mark === "funnel" && (fewest < FUNNEL_STEPS.min || fewest > FUNNEL_STEPS.max)) at(here, `A funnel has ${FUNNEL_STEPS.min} to ${FUNNEL_STEPS.max} steps: give the design a Slot of several with “min”: ${FUNNEL_STEPS.min}, and no more than ${FUNNEL_STEPS.max} in all.`);
      if (p.mark === "slope" && fewest > SLOPE_ROWS) at(here, `A slope mark draws ${SLOPE_ROWS} rows at most: give the design no more than ${SLOPE_ROWS} Metrics.`);
    });
  walk(d.parts, "parts");
  recipeUse(d, lines, at);
  if (count > VIEW_LIMITS.marks) at("parts", `has ${count} parts and marks in all; at most ${VIEW_LIMITS.marks} are allowed.`);
  return out;
}

/** The design's analysis and what its marks show of it: each "recipe." names an output step of the right kind. */
function recipeUse(d: ViewDesign, lines: Map<string, number>, at: (path: string, message: string) => void) {
  if (d.analysis) {
    const sub = new Map([...lines].filter(([k]) => k.startsWith("analysis")).map(([k, v]) => [k.replace(/^analysis\.?/, ""), v]));
    const res = checkAnalysisRecipeValue(d.analysis, sub);
    if (!res.ok) for (const p of res.problems) at(p.path ? `analysis.${p.path}` : "analysis", p.message);
    const metrics = d.slots.reduce((n, s) => n + (s.metrics === "several" ? 2 : 1), 0);
    if (d.analysis.slots.length > metrics) at("analysis.slots", `The analysis has ${d.analysis.slots.length} Slots; the design fills at most ${metrics}.`);
  }
  // What a mark may draw of a step: a series or one value that an output shows with a unit; any other output (a table, a
  // Takeaway) is not drawn by a mark yet, and is said so.
  const kind = (step: string): "series" | "value" | "other" | null => {
    if (!d.analysis?.outputs.some((o) => o.step === step)) return null;
    return drawnOutputs(d.analysis).find((o) => o.step === step)?.gives ?? "other";
  };
  const use = (show: string, path: string, wants: "series" | "value" | "any") => {
    if (!show.startsWith("recipe.")) return;
    const step = show.slice("recipe.".length);
    if (!d.analysis) return at(path, `shows “${show}”, but the design has no analysis.`);
    const k = kind(step);
    if (!k) return at(path, `“${step}” is not an output of the design's analysis.`);
    if (k === "other") return at(path, `“${show}” is a table, a fit or a Takeaway, or has no unit; marks draw a series or one value.`);
    if (wants !== "any" && k !== wants) at(path, `“${show}” gives ${k === "series" ? "a series" : "one value"}; this mark needs ${wants === "series" ? "a series" : "one value"}.`);
  };
  // A table is drawn only by the mark made for it: the effects of a fit with their ranges by a range, a bridge's rows by a bridge.
  const MADE_FOR = { range: "effects", bridge: "bridge" } as const;
  const useTable = (mark: "range" | "bridge", show: string, path: string) => {
    const step = show.slice("recipe.".length);
    if (!d.analysis) return at(path, `shows “${show}”, but the design has no analysis.`);
    const out = d.analysis.outputs.find((o) => o.step === step);
    if (!out) return at(path, `“${step}” is not an output of the design's analysis.`);
    const fn = d.analysis.steps.find((x) => x.id === step)?.fn;
    if (!("shows" in out) || out.shows !== "table") return at(path, `“${show}” is not a table; a ${mark} mark draws the table of ${MADE_FOR[mark]}.`);
    if (fn !== MADE_FOR[mark]) at(path, `“${show}” is the table of ${fn}; a ${mark} mark draws the table of ${MADE_FOR[mark]}.`);
  };
  const walk = (parts: Part[], path: string) =>
    parts.forEach((p, n) => {
      const here = `${path}[${n}]`;
      if (p.mark === "group") walk(p.parts, `${here}.parts`);
      if (p.mark === "range" || p.mark === "bridge") useTable(p.mark, p.show, `${here}.show`);
      if (p.mark === "plot") p.marks.forEach((m, k) => use(m.show, `${here}.marks[${k}].show`, m.mark === "rule" ? "value" : "series"));
      if (p.mark === "polar") use(p.show, `${here}.show`, "series");
      if (p.mark === "text") p.content.forEach((c, k) => typeof c !== "string" && use(c.show, `${here}.content[${k}].show`, "any"));
    });
  walk(d.parts, "parts");
}

/** A design as the text Ziffr writes it: two-space JSON, fields in the order the format lists them, so a design
 * exported, brought back and exported again is the same file. */
export function writeViewDesign(d: ViewDesign): string {
  // Always Ziffr's own address: a `$schema` that came in with the design (a Pack's, say) is never written back out.
  const { $schema: _foreign, ...own } = ordered(d, VIEW_DESIGN_SCHEMA) as Record<string, unknown>;
  void _foreign;
  return `${JSON.stringify({ $schema: VIEW_SCHEMA_URL, ...own }, null, 2)}\n`;
}

function ordered(v: unknown, raw: Schema | undefined): unknown {
  const s = raw?.$ref ? VIEW_DESIGN_SCHEMA.$defs?.[raw.$ref.replace("#/$defs/", "")] : raw;
  if (Array.isArray(v)) return v.map((x) => ordered(x, s?.items));
  if (!v || typeof v !== "object") return v;
  const o = v as Record<string, unknown>;
  const branch = s?.oneOf?.map((b) => (b.$ref ? VIEW_DESIGN_SCHEMA.$defs?.[b.$ref.replace("#/$defs/", "")] : b)).find((b) => b?.type === "object" && (!b.properties?.mark || b.properties.mark.const === o.mark) && (!b.properties?.format || b.properties.format.const === o.format));
  const props = (branch ?? s)?.properties ?? {};
  const keys = [...Object.keys(props).filter((k) => k in o), ...Object.keys(o).filter((k) => !(k in props)).sort()];
  return Object.fromEntries(keys.map((k) => [k, ordered(o[k], props[k])]));
}

/** The tables of the design's analysis that its marks draw, each with the mark that draws it (a range or a bridge), in the order they appear. */
export function drawnTables(d: ViewDesign): { step: string; mark: "range" | "bridge" }[] {
  const out: { step: string; mark: "range" | "bridge" }[] = [];
  const walk = (parts: Part[]) =>
    parts.forEach((p) => {
      if (p.mark === "group") walk(p.parts);
      else if ((p.mark === "range" || p.mark === "bridge") && p.show.startsWith("recipe.")) out.push({ step: p.show.slice("recipe.".length), mark: p.mark });
    });
  walk(d.parts);
  return out;
}
