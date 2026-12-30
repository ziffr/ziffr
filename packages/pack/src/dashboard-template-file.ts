// The Dashboard Template file format, ziffr.dashboard-template/1 (GLOSSARY: Dashboard Template, Slot, Placeholder,
// Pack): a dashboard's widgets with their views, settings, words and places, the Metrics left open as Slots. The schema
// below is the only definition, checked wherever such a file is read; docs/reference is generated from it.
// Security: only settings a template keeps are fields here (no Free Layout documents, no periods or rows of one
// Workspace's data), every word is plain text, and a widget's View Design is checked as any other design.
import { checkFormat, parseJson, under, type FormatCheck, type Schema } from "./json-check.js";
import { itemKey, plainText, words } from "./file-text.js";
import { checkViewDesignValue, VIEW_DESIGN_SCHEMA, VIEW_LIMITS, type ViewDesign } from "./view-design.js";
import { GOAL_TEMPLATE_VIEWS, isGoalView, TEMPLATE_VIEWS, type AnchorRule, type CompareKey, type DisplayPeriod, type MeasureId, type PanelType, type TemplateView } from "./kinds.js";

/** The format this Ziffr writes; it reads every version in `DASHBOARD_TEMPLATE_FORMATS`. */
export const DASHBOARD_TEMPLATE_FORMAT = "ziffr.dashboard-template/1";
/** Every Dashboard Template file format Ziffr ever published, oldest first. */
export const DASHBOARD_TEMPLATE_FORMATS = [DASHBOARD_TEMPLATE_FORMAT] as const;
/** The exact limits a Dashboard Template file is held to. A widget's View Design is also held to its own. */
export const DASHBOARD_TEMPLATE_LIMITS = { bytes: 262_144, depth: 16, slots: 12, widgets: 40, panels: 6, notes: 12, name: 80, description: 300, label: 60, words: 200 } as const;

/** A note of a story's Panel or a callout, tied to a rule (the highest value, the latest period), never to one period. */
type RuleNote = { rule: AnchorRule; text?: string };
/** One Panel of a story, filled from a Slot. */
export type PanelFile = {
  type: PanelType; slot?: number; measure?: MeasureId; periods?: number; highlight?: "last" | "projection"; projections?: boolean; sharedScale?: boolean;
  refLine?: { kind: "target" | "constant" | "average"; value?: number; label?: string }; bridge?: { mode: "rows" | "variance" }; title?: string;
  annotations?: (RuleNote & { kind: "callout" | "ring" | "note"; arrow?: boolean })[];
};
/** What a widget of a template is set to: the settings a template keeps. */
export type WidgetSettingsFile = {
  window?: number; display?: DisplayPeriod; showTarget?: boolean; showForecast?: boolean; numberLook?: "calm"; rows?: number; fullPeriods?: boolean; compare?: CompareKey[]; compareTarget?: boolean;
  /** A Section: what the line beside its heading says, its own words for it, and whether it starts folded. The Metrics picked for the line are its Slots. */
  sectionLine?: "problems" | "metrics" | "words" | "none"; sectionWords?: string; sectionFolded?: boolean; varianceColumns?: ("target" | "variance" | "previous")[];
  kicker?: string; headline?: string; subline?: string; footnote?: string; source?: string; callouts?: RuleNote[]; panels?: PanelFile[];
  /** A Then and now: the one Scale it draws, as its key. A Goals heatmap: the cadence of its columns. */
  thenNowScale?: string; heatmapPeriod?: "day" | "week" | "month" | "quarter" | "year";
  /** A View Design, written out, or in a Pack the key of one of the Pack's View Designs. */
  design?: ViewDesign | string;
};
/** One widget: its view, the Slots that fill it, and where it sits on the 12-column grid. */
export type TemplateWidgetFile = { view: TemplateView; slots: number[]; title?: string; x: number; y: number; w: number; h: number; settings?: WidgetSettingsFile };
/** A Dashboard Template as a file (GLOSSARY: Dashboard Template), in the newest format. */
export type DashboardTemplateFile = {
  format: typeof DASHBOARD_TEMPLATE_FORMAT;
  name: string;
  description?: string;
  slots: { label: string; multiple?: boolean; suggests?: string }[];
  widgets: TemplateWidgetFile[];
};

const L = DASHBOARD_TEMPLATE_LIMITS;
const RULES: AnchorRule[] = ["max", "min", "last", "first", "largest-step"];
const obj = (properties: Record<string, Schema>, required: string[] = [], description?: string): Schema => ({ type: "object", ...(description ? { description } : {}), properties, required, additionalProperties: false });
const list = (items: Schema, maxItems: number, description?: string): Schema => ({ type: "array", maxItems, items, ...(description ? { description } : {}) });
const slotNumber: Schema = { type: "integer", minimum: 0, maximum: L.slots - 1, description: "A Slot of the template, counted from 0." };
const count = (description: string): Schema => ({ type: "integer", minimum: 1, maximum: 120, description });
const note = (extra: Record<string, Schema>): Schema => obj({ ...extra, rule: { enum: RULES, description: "Where it sits: the highest or lowest value, the latest or first period shown, or the biggest change." }, text: words(L.words) }, ["rule", ...Object.keys(extra).filter((k) => k === "kind")]);

/** The Slots of a template file: the Metrics it takes, in order. Shared by Dashboard and Deck Templates. */
export const TEMPLATE_SLOTS: Schema = {
  type: "array", minItems: 1, maxItems: L.slots, description: "The Metrics it takes, in order; one Slot can fill several widgets.",
  items: obj({
    label: { ...plainText(L.label), minLength: 1 },
    multiple: { type: "boolean", description: "Takes one or more Metrics (small multiples) instead of exactly one." },
    suggests: itemKey("in a Pack: the key of one of its Metric Catalog entries, offered to fill the Slot"),
  }, ["label"]),
};

/** What a widget of a template file is: its view, its Slots, its title and its settings ($ref to WIDGET_DEFS). */
export const WIDGET_FIELDS: Record<string, Schema> = {
  view: { enum: [...TEMPLATE_VIEWS], description: "The View it is drawn with; “design” for a View Design. Free Layouts stay out of templates." },
  slots: { ...list(slotNumber, 4), description: "The Slots that fill it, in order." },
  title: words(L.words),
  settings: { $ref: "#/$defs/settings" },
};

/** The settings of a template's widget and of a story's Panel, as `$defs` a template file's schema includes. */
export const WIDGET_DEFS: Record<string, Schema> = {
    settings: obj({
      window: count("How many periods it shows."),
      display: { enum: ["week", "month", "quarter", "half", "year"], description: "Show by: a period longer than the Metric's own." },
      showTarget: { type: "boolean" },
      showForecast: { type: "boolean" },
      numberLook: { enum: ["calm"], description: "A Number + sparkline as the value and one line, without its trend; left out, with its trend." },
      rows: count("How many rows a table shows."),
      fullPeriods: { type: "boolean", description: "Leave out a period that is not over yet." },
      compare: list({ enum: ["prev", "dod", "wow", "mom", "qoq", "hoh", "yoy"] }, 7, "The Comparisons it shows."),
      compareTarget: { type: "boolean", description: "Whether its Comparisons start with the Attainment of the target; left out, they do." },
      sectionLine: { enum: ["problems", "metrics", "words", "none"], description: "A Section only: what the line beside its heading says; left out, how its cards stand (“2 of 4 below target”)." },
      sectionWords: { ...words(L.words), description: "A Section only: its own words, for the line “words”." },
      sectionFolded: { type: "boolean", description: "A Section only: whether it starts folded." },
      varianceColumns: list({ enum: ["target", "variance", "previous"] }, 3, "A Variance table only: the columns beside the Actual."),
      kicker: words(L.words), headline: words(L.words), subline: words(L.words), footnote: words(L.words), source: words(L.words),
      callouts: list(note({}), L.notes, "A story's callouts, each at the period a rule picks."),
      panels: list({ $ref: "#/$defs/panel" }, L.panels, "A story's Panels."),
      thenNowScale: { type: "string", pattern: "^[0-9a-f]{16}$", description: "A Then and now only: the Scale it draws, as its key." },
      heatmapPeriod: { enum: ["day", "week", "month", "quarter", "year"], description: "A Goals heatmap only: the cadence of its columns." },
      design: {
        description: "For the view “design”: a View Design (ziffr.view/1) written out, or in a Pack the key of one of its View Designs.",
        oneOf: [itemKey("in a Pack: the key of one of its View Designs"), { type: "object", description: "A View Design (ziffr.view/1), checked as one." }],
      },
    }, [], "What the widget is set to; left out, the view's defaults."),
    panel: obj({
      type: { enum: ["period-bars", "line", "bridge", "ranked", "share", "pictogram"] },
      slot: slotNumber,
      measure: { enum: ["value", "pct-prev", "pct-yoy", "attainment"] },
      periods: count("How many periods it shows."),
      highlight: { enum: ["last", "projection"], description: "Which bars stand out: the latest period, or the Projections." },
      projections: { type: "boolean" },
      sharedScale: { type: "boolean" },
      refLine: obj({ kind: { enum: ["target", "constant", "average"] }, value: { type: "number", minimum: -1e15, maximum: 1e15 }, label: plainText(L.label) }, ["kind"]),
      bridge: obj({ mode: { enum: ["rows", "variance"] } }, ["mode"], "Walk the latest Breakdown's rows, or its change on the period before."),
      title: words(L.words),
      annotations: list(note({ kind: { enum: ["callout", "ring", "note"] }, arrow: { type: "boolean" } }), L.notes),
    }, ["type"]),
};

/** The JSON Schema of ziffr.dashboard-template/1: the one definition the checks run and docs/reference is generated from. */
export const DASHBOARD_TEMPLATE_SCHEMA: Schema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://ziffr.net/schemas/ziffr.dashboard-template-1.json",
  title: "Ziffr Dashboard Template (ziffr.dashboard-template/1)",
  description: "A starting point for a dashboard: its widgets with their views, settings, words and places, with the Metrics left open as Slots. It holds no code.",
  type: "object",
  properties: {
    format: { const: DASHBOARD_TEMPLATE_FORMAT, description: "The format and its version." },
    name: { ...plainText(L.name), minLength: 1 },
    description: plainText(L.description),
    slots: TEMPLATE_SLOTS,
    widgets: {
      type: "array", minItems: 1, maxItems: L.widgets, description: "What it shows, each on the 12-column grid.",
      items: obj({
        ...WIDGET_FIELDS,
        view: { enum: [...TEMPLATE_VIEWS, ...GOAL_TEMPLATE_VIEWS], description: "The View it is drawn with; “design” for a View Design, “goal” and “goals-…” for Ratings. Free Layouts stay out of templates." },
        slots: { ...list(slotNumber, L.slots), description: "The Slots that fill it, in order; only a Goals widget takes more than 4." },
        x: { type: "integer", minimum: 0, maximum: 11 },
        y: { type: "integer", minimum: 0, maximum: 400 },
        w: { type: "integer", minimum: 1, maximum: 12 },
        h: { type: "integer", minimum: 1, maximum: 24, description: "Rows: at least 2, and exactly 1 for a Section." },
      }, ["view", "slots", "x", "y", "w", "h"]),
    },
  },
  required: ["format", "name", "slots", "widgets"],
  additionalProperties: false,
  $defs: WIDGET_DEFS,
};

/** What a check reports through: a path in the file and what is wrong there. */
export type At = (path: string, message: string) => void;

/** What the schema cannot say of one widget of a template: Slots that exist, at least one that fills it, and its View
 * Design, held to a design's own size and checks as if it were pasted on its own. */
export function checkTemplateWidget(w: Pick<TemplateWidgetFile, "view" | "slots" | "settings">, slots: number, here: string, at: At, designSchema: Schema = VIEW_DESIGN_SCHEMA) {
  const bad = (n: number) => n >= slots;
  w.slots.forEach((n, k) => bad(n) && at(`${here}.slots[${k}]`, `is Slot ${n}, but the template has Slots 0 to ${slots - 1}.`));
  w.settings?.panels?.forEach((p, k) => p.slot !== undefined && bad(p.slot) && at(`${here}.settings.panels[${k}].slot`, `is Slot ${p.slot}, but the template has Slots 0 to ${slots - 1}.`));
  if (w.view === "section") {
    if (w.slots.length > 2) at(`${here}.slots`, "names more than two Slots: the line of a Section shows one or two Metrics.");
    const other = Object.keys(w.settings ?? {}).find((k) => !k.startsWith("section"));
    if (other) at(`${here}.settings.${other}`, "is not a setting of a Section.");
    return;
  }
  const own = Object.keys(w.settings ?? {}).find((k) => k.startsWith("section"));
  if (own) at(`${here}.settings.${own}`, "is only for the view “section”.");
  if (!w.slots.length && !w.settings?.panels?.some((p) => p.slot !== undefined)) at(`${here}.slots`, "fills the widget with no Slot: name at least one.");
  const design = w.settings?.design;
  if ((w.view === "design") !== (design !== undefined)) at(w.view === "design" ? `${here}.settings` : `${here}.settings.design`, w.view === "design" ? "needs “design”: the View Design the widget is drawn with." : "is only for the view “design”.");
  if (design && typeof design === "object") {
    const path = `${here}.settings.design`;
    const size = new TextEncoder().encode(JSON.stringify(design)).length;
    const res = size > VIEW_LIMITS.bytes ? { ok: false as const, problems: [{ path: "", line: null, message: `is ${size.toLocaleString("en")} bytes; a View Design may have at most ${VIEW_LIMITS.bytes.toLocaleString("en")}.` }] } : checkViewDesignValue(design, new Map(), designSchema);
    if (!res.ok) for (const p of res.problems) at(under(path, p).path, p.message);
  }
}

/** What the schema cannot say: each widget as above, on the grid, and no two in one place. */
function meaning(t: DashboardTemplateFile, at: At, designSchema: Schema = VIEW_DESIGN_SCHEMA) {
  t.widgets.forEach((w, i) => {
    const here = `widgets[${i}]`;
    checkTemplateWidget(w, t.slots.length, here, at, designSchema);
    if (!isGoalView(w.view) && w.slots.length > 4) at(`${here}.slots`, "names more than 4 Slots.");
    if (w.view === "goal" && w.slots.length !== 1) at(`${here}.slots`, "A Goal tile shows one Rating.");
    if (w.view === "section" ? w.h !== 1 || w.x !== 0 || w.w !== 12 : w.h < 2) at(here, w.view === "section" ? "is a Section: it starts at x 0, spans w 12 and is h 1." : "is lower than 2 rows.");
    if (w.x + w.w > 12) at(here, `reaches column ${w.x + w.w}; the grid has 12.`);
    for (let j = 0; j < i; j++) {
      const o = t.widgets[j];
      if (w.x < o.x + o.w && o.x < w.x + w.w && w.y < o.y + o.h && o.y < w.y + w.h) at(here, `overlaps widget ${j}: two widgets cannot share a place.`);
    }
  });
}

/** The keys of the Pack items a template names: the Metric Catalog entries its Slots suggest, the View Designs its
 * widgets use. A template outside a Pack may name none. */
export function dashboardTemplateReferences(t: DashboardTemplateFile): { metrics: { path: string; key: string }[]; views: { path: string; key: string }[] } {
  return {
    metrics: t.slots.flatMap((s, i) => (s.suggests ? [{ path: `slots[${i}].suggests`, key: s.suggests }] : [])),
    views: t.widgets.flatMap((w, i) => (typeof w.settings?.design === "string" ? [{ path: `widgets[${i}].settings.design`, key: w.settings.design }] : [])),
  };
}

/** Checks a Dashboard Template file's text on its own, outside a Pack, where it can name no other item. */
export function checkDashboardTemplateFile(textIn: string): FormatCheck<DashboardTemplateFile> {
  const parsed = parseJson(textIn, { maxBytes: L.bytes, maxDepth: L.depth });
  if (!parsed.ok) return parsed;
  const res = checkDashboardTemplateFileValue(parsed.value, parsed.lines);
  if (!res.ok) return res;
  return refusedOutsidePack(res, Object.values(dashboardTemplateReferences(res.value)).flat(), parsed.lines);
}

/** A template checked on its own, refused when it names Pack items: outside a Pack there is nothing to name. */
export function refusedOutsidePack<T>(res: FormatCheck<T>, refs: { path: string; key: string }[], lines: Map<string, number>): FormatCheck<T> {
  return refs.length ? { ok: false, problems: refs.map((r) => ({ path: r.path, line: lines.get(r.path) ?? null, message: `names “${r.key}”, which only a Starter Kit holding it can give.` })) } : res;
}

/** Checks a Dashboard Template file already read from JSON; which Pack items it names is checked by its Pack. */
export function checkDashboardTemplateFileValue(value: unknown, lines: Map<string, number> = new Map(), schema: Schema = DASHBOARD_TEMPLATE_SCHEMA, designSchema: Schema = VIEW_DESIGN_SCHEMA): FormatCheck<DashboardTemplateFile> {
  return checkFormat({ family: "ziffr.dashboard-template", reads: DASHBOARD_TEMPLATE_FORMATS, schema, meaning: (t: DashboardTemplateFile, at: At) => meaning(t, at, designSchema) }, value, lines);
}
