// Built-in Widget Templates (GLOSSARY: View, Widget Template). The Views for Metrics and Analyses are View Designs
// (built-in-designs.ts): their name, Slots, size and settings come from their files. Findings and the free layout are
// drawn by code of their own. Plain data, shared by the app and the core.
import { BUILT_IN_DESIGNS, designSettings, designSlots, type DesignedView } from "./built-in-designs";
import type { Slot, TemplateId, Widget, WidgetSettings } from "./types";
import type { ViewDesign } from "./view-design";

/** A built-in Widget Template: what it draws and its default size and settings. */
export type TemplateDef = {
  id: TemplateId;
  label: string;
  blurb: string;
  kind: "metric" | "analysis" | "story" | "layout" | "note" | "section" | "slide" | "goal" | "goals" | "changes" | "streak" | "variance" | "overdue";
  /** Templates that draw a Breakdown (a Finding of one period's, or a View of every period's): offered only for a Metric that has one. */
  needsBreakdown?: boolean;
  /** The metrics it asks for when it is added (GLOSSARY: Slot); none for a free layout or a note, which start empty. */
  slots: Slot[];
  size: { w: number; h: number };
  settings: WidgetSettings;
};

const one: Slot[] = [{ label: "Metric", multiple: false }];
const withBreakdown: Slot[] = [{ label: "Metric with a breakdown", multiple: false }];

// A built-in View Design as a Widget Template.
const designed = (id: DesignedView, needsBreakdown = false): TemplateDef => {
  const d = BUILT_IN_DESIGNS[id];
  return { id, label: d.name, blurb: d.description ?? "", kind: d.kind, ...(needsBreakdown ? { needsBreakdown } : {}), slots: designSlots(d), size: d.size, settings: designSettings(d) };
};

/** Every built-in Widget Template by id. */
export const TEMPLATES: Record<TemplateId, TemplateDef> = {
  number: designed("number"),
  "big-number": designed("big-number"),
  line: designed("line"),
  bars: designed("bars"),
  gauge: designed("gauge"),
  table: designed("table"),
  forecast: designed("forecast"),
  correlation: designed("correlation"),
  matrix: designed("matrix"),
  drivers: designed("drivers"),
  scoreboard: designed("scoreboard"),
  progress: designed("progress"),
  bullet: designed("bullet"),
  stacked: designed("stacked", true),
  pareto: { ...designed("pareto"), needsBreakdown: true },
  slope: designed("slope"),
  "running-total": designed("running-total"),
  bump: designed("bump", true),
  heatmap: designed("heatmap"),
  histogram: designed("histogram"),
  control: designed("control"),
  funnel: designed("funnel"),
  cohort: designed("cohort", true),
  ranked: { id: "ranked", label: "Finding: ranked bars", blurb: "A breakdown, largest first, one row highlighted.", kind: "story", needsBreakdown: true, slots: withBreakdown, size: { w: 6, h: 9 }, settings: {} },
  share: { id: "share", label: "Finding: part of the whole", blurb: "How a breakdown divides the total.", kind: "story", needsBreakdown: true, slots: withBreakdown, size: { w: 6, h: 7 }, settings: {} },
  pictogram: { id: "pictogram", label: "Finding: 7 in 10", blurb: "The largest share as ten figures.", kind: "story", needsBreakdown: true, slots: withBreakdown, size: { w: 4, h: 8 }, settings: {} },
  story: { id: "story", label: "Finding: composed", blurb: "A frame around one or more panels: period bars, bridges, small multiples.", kind: "story", slots: one, size: { w: 8, h: 10 }, settings: { panels: [] } },
  // A View Design of the Workspace: its name, Slots and settings come from the design the widget carries (designTemplate).
  design: { id: "design", label: "View Design", blurb: "A View your Workspace added as a View Design.", kind: "metric", slots: one, size: { w: 6, h: 6 }, settings: {} },
  // A pinned analysis (spec 0100 ticket 7b): made only by "Save as widget" on a result, which fills its recipe; it has no Slot to fill by hand.
  analysis: { id: "analysis", label: "Pinned analysis", blurb: "The result of an analysis, worked out again each time it is opened.", kind: "analysis", slots: [], size: { w: 6, h: 9 }, settings: {} },
  canvas: { id: "canvas", label: "Free layout", blurb: "Place widgets, text, arrows and shapes freely, like on a slide.", kind: "layout", slots: [], size: { w: 8, h: 10 }, settings: {} },
  // A Note Widget: the person's own words (note-widget.ts). It reads no Metric, so it has no Slot.
  note: { id: "note", label: "Note widget", blurb: "Your own words, to explain your numbers.", kind: "note", slots: [], size: { w: 4, h: 5 }, settings: {} },
  // A Section (section-rules.ts): a bar with a heading that groups the cards below it. Its line may name up to two of their Metrics, but it draws none itself, so it has no Slot.
  section: { id: "section", label: "Section", blurb: "A heading across the page that groups the cards below it.", kind: "section", slots: [], size: { w: 12, h: 1 }, settings: {} },
  // The Goal tile (spec 0122): the one View of a Rating Metric. Offered by its own group in the picker, only for a Rating and only on a paid plan.
  goal: { id: "goal", label: "Goal tile", blurb: "A Rating with its latest Step, the latest note and a small trend.", kind: "goal", slots: [{ label: "Rating", multiple: false }], size: { w: 4, h: 5 }, settings: {} },
  // The Goals overview (spec 0124): many Ratings, or all the viewer may see (settings.ratingSource). Offered by the Goals group of the picker, never in the Metric styles.
  "goals-overview": { id: "goals-overview", label: "Goals overview", blurb: "How all your Goals are doing: a count by colour, then every Goal with its Step, worst first.", kind: "goals", slots: [{ label: "Ratings", multiple: true }], size: { w: 6, h: 11 }, settings: {} },
  // Then and now (spec 0124): Ratings that share one Scale, from the start of the quarter to now (settings.thenNowScale picks the Scale). Offered by the Goals group of the picker.
  "goals-then-now": { id: "goals-then-now", label: "Then and now", blurb: "Goals on one shared Scale, from the start of the quarter to now: one line each, in the colour of where it ended.", kind: "goals", slots: [{ label: "Ratings", multiple: true }], size: { w: 6, h: 11 }, settings: {} },
  // What changed (spec 0124): the Goals whose latest Step moved since the previous check-in, down first, with the note. Many Ratings, or all the viewer may see.
  "goals-changes": { id: "goals-changes", label: "Goals: what changed", blurb: "The Goals that moved since the last check-in: down first, then up, with the reason in the owner's words.", kind: "goals", slots: [{ label: "Ratings", multiple: true }], size: { w: 6, h: 11 }, settings: {} },
  // The Check-in status (spec 0124 section 6): who is expected to check in and who has. Names people, so it is left out of a View Link and shows only counts in a Snapshot.
  "goals-check-ins": { id: "goals-check-ins", label: "Check-in status", blurb: "Who has checked in this period, who is due and who is late, for each Goal.", kind: "goals", slots: [{ label: "Ratings", multiple: true }], size: { w: 6, h: 11 }, settings: {} },
  // Below target (spec 0124): only the Goals with a Target that the latest Step does not meet, worst first. Many Ratings like the overview.
  "goals-below-target": { id: "goals-below-target", label: "Below target", blurb: "The Goals that have not reached their Target, worst first, with how many Steps short each is.", kind: "goals", slots: [{ label: "Ratings", multiple: true }], size: { w: 6, h: 11 }, settings: {} },
  // The Goals heatmap (spec 0124): Goals by periods of ONE cadence (settings.heatmapPeriod), a tone with the Step written in each cell.
  "goals-heatmap": { id: "goals-heatmap", label: "Goals heatmap", blurb: "Every Goal by period, each cell in the colour of its Step: for a quarterly review.", kind: "goals", slots: [{ label: "Ratings", multiple: true }], size: { w: 8, h: 11 }, settings: {} },
  // What changed for Metrics (spec 0126): the Metrics that moved furthest outside their own usual range in a window the viewer chooses. Many Metrics, or all the viewer may see (settings.metricSource). Offered by its own group of the picker, never in the Metric styles.
  // Overdue board (spec 0126): values late or due soon on Metrics with a Workflow, by the Workspace's day. Names people, so never in a View Link. Offered by its own card, never in the Metric styles.
  "overdue-board": { id: "overdue-board", label: "Overdue board", blurb: "Which values are late, due today or due soon, with who is asked and how many days late. Only Metrics with a Workflow.", kind: "overdue", slots: [{ label: "Metrics", multiple: true }], size: { w: 6, h: 11 }, settings: {} },
  "what-changed": { id: "what-changed", label: "What changed", blurb: "The Metrics that moved most against their own history this week or this month, with how unusual each move is. Never why.", kind: "changes", slots: [{ label: "Metrics", multiple: true }], size: { w: 6, h: 11 }, settings: { changeWindow: "week" } },
  // Streak (spec 0126): per Metric with a Target the last 12 finished periods as marks and the run of periods on target. Chosen Metrics only (never "all I may see"). Offered by its own card in the Metrics group of the picker, never in the Metric styles.
  streak: { id: "streak", label: "Streak", blurb: "How many periods in a row a Metric has been on target: the last 12 as marks, with the longest run.", kind: "streak", slots: [{ label: "Metrics with a Target", multiple: true }], size: { w: 6, h: 9 }, settings: {} },
  // Variance table (spec 0126): rows of chosen Metrics with Actual, Target, variance and the period before, for one finished period. Chosen Metrics only (never "all I may see"). Offered by its own card in the Metrics group of the picker, never in the Metric styles.
  "variance-table": { id: "variance-table", label: "Variance table", blurb: "Actual against Target for one finished period, with how far apart they are and the period before. Metrics without a Target say so.", kind: "variance", slots: [{ label: "Metrics", multiple: true }], size: { w: 8, h: 9 }, settings: { varianceBack: 0, varianceColumns: ["target", "variance", "previous"] } },
  // A Slide Element (spec 0057): what it draws is in its settings. For slides only, and never offered as a Widget.
  slide: { id: "slide", label: "Slide Element", blurb: "A part of a slide drawn in the deck's Theme.", kind: "slide", slots: [], size: { w: 6, h: 6 }, settings: {} },
  "story-line": { id: "story-line", label: "Finding: annotated line", blurb: "The trend with callouts at moments that matter.", kind: "story", slots: one, size: { w: 8, h: 9 }, settings: { window: 12, callouts: [] } },
};

/** The template a Metric dropped on a dashboard gets. */
export const DEFAULT_TEMPLATE: TemplateId = "number";
/** Templates that show one Metric. */
export const METRIC_TEMPLATES = Object.values(TEMPLATES).filter((t) => t.kind === "metric" && t.id !== "design");
/** Story templates. */
export const STORY_TEMPLATES = Object.values(TEMPLATES).filter((t) => t.kind === "story");
/** Templates one metric can be shown in: templates that need a breakdown (Stacked bars, Pareto, some Findings) only when it has one. */
/** Templates one metric can be shown in: story templates that need a breakdown only when it has one. */
export const templatesFor = (hasBreakdown: boolean) => [...METRIC_TEMPLATES, ...STORY_TEMPLATES].filter((t) => !t.needsBreakdown || hasBreakdown);

/** The built-in templates offered to choose from to draw Metrics: every one but the stand-in for a Workspace's View
 * Design, which is offered by its own name (GLOSSARY: View Design), and the Note Widget, which draws none and is
 * offered by itself. */
// A pinned analysis is not offered here either: it is made from a result ("Save as widget" on the Analysis Canvas), with its recipe filled.
export const OFFERED_TEMPLATES = Object.values(TEMPLATES).filter((t) => t.id !== "design" && t.id !== "analysis" && t.kind !== "slide" && t.kind !== "note" && t.kind !== "section" && t.kind !== "layout" && t.kind !== "goal" && t.kind !== "goals" && t.kind !== "changes" && t.kind !== "streak" && t.kind !== "variance" && t.kind !== "overdue");

/** Whether a view of this name exists. Only the list's own entries count: the name may come from a browser, and
 * "constructor" is `in` every object. */
export const isView = (template: string): template is TemplateId => Object.hasOwn(TEMPLATES, template);

/** Whether a view can stand on a dashboard: one that exists and is not a slide's own (a Slide Element). */
export const isDashboardView = (template: string): template is TemplateId => isView(template) && TEMPLATES[template].kind !== "slide";

/** A Workspace's View Design as a template to offer and fill: by its own name, Slots, size and settings. */
export function designTemplate(design: ViewDesign): TemplateDef {
  return { id: "design", label: design.name, blurb: design.description ?? "", kind: design.kind, slots: designSlots(design), size: design.size, settings: designSettings(design) };
}

/** A widget's template as it is drawn and filled: for a Workspace's View Design, that design's. */
export function templateOf(widget: { template: TemplateId; settings: WidgetSettings }): TemplateDef {
  return widget.template === "design" && widget.settings.design ? designTemplate(widget.settings.design.body) : TEMPLATES[widget.template];
}

/** Whether a view can take a Tag instead of a list: only one whose Metrics are a single "one or more" Slot (a matrix of
 * Metrics, or a View Design asking for exactly that), since a Tag fills the whole list and nothing else. */
export function takesTagSource(widget: Pick<Widget, "template" | "settings">): boolean {
  if (!isView(widget.template)) return false;
  const slots = templateOf(widget).slots;
  return slots.length === 1 && slots[0].multiple;
}

/** A widget's settings without a Tag source and without what drawing added to it: for a copy that records the Metrics of the moment. */
export function withoutTagSource(settings: WidgetSettings): WidgetSettings {
  const { tagSource: _s, tagView: _v, ...rest } = settings;
  void _s; void _v;
  return rest;
}
