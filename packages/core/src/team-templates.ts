// Team Widget Templates and Dashboard Templates (GLOSSARY: Widget Template, Dashboard Template, Slot, Placeholder):
// turning a widget, slide or dashboard into a template with its metrics left open, and filling a template's slots to
// make it again. Pure.
import { isGoalView } from "@ziffr/pack";
import { sectionLineOf, sectionPicks } from "./section-rules";
import { listOf, metricsInOrder } from "./placeholders";
import { mapElementWords, type SlideElement } from "./slide-element";
import { holdsPlaceholder, mapRichText, namedSlots, placeholder, renumberSlots, richRuns, TEXT_METRICS_MAX, textMetricIds } from "./slide-text";
import { DEFAULT_SEND_ANYWAY } from "./missing-rules";
import { outsideBraces, typedWords, wholeName, LEFT_OUT } from "./typed-words";
import { tagSourceId, takesTagSource } from "./tag-source";
import { RATING_WIDGET_TITLES, holdsRating } from "./rating-widget-kinds";
import type { AnchorRule, DashboardTemplateBody, DeckTemplateBody, WorkflowConfig, WorkflowStep, WorkflowTemplateBody, WorkflowTemplateStep, DashboardTemplateWidget, Metric, Slot, SlideBody, SlideShape, TemplateId, WidgetTemplate, Widget, WidgetSettings } from "./types";

type W = Pick<Widget, "template" | "metric_ids" | "settings" | "title">;

/** Something in the widget that points at one period or one row, which another metric will not have. */
export type Specific = { key: string; kind: "period" | "row"; text: string; at: string };

/** The rules a note tied to one period or row can follow instead, when a widget becomes a template. */
export const RULES_FOR: Record<Specific["kind"], { rule: AnchorRule; label: string }[]> = {
  period: [
    { rule: "last", label: "Latest period" },
    { rule: "max", label: "Highest value" },
    { rule: "min", label: "Lowest value" },
    { rule: "largest-step", label: "Biggest change" },
    { rule: "first", label: "First period shown" },
  ],
  row: [
    { rule: "max", label: "Largest row" },
    { rule: "min", label: "Smallest row" },
  ],
};

/** Notes in a widget tied to one period or row, which another metric will not have. */
export function specifics(widget: W): Specific[] {
  const out: Specific[] = [];
  (widget.settings.callouts ?? []).forEach((c, i) => {
    if (!c.rule) out.push({ key: `callout:${i}`, kind: "period", text: c.text || "(no text)", at: c.period });
  });
  (widget.settings.panels ?? []).forEach((p, pi) =>
    (p.annotations ?? []).forEach((a, ai) => {
      if (a.anchor.type === "period") out.push({ key: `ann:${pi}:${ai}`, kind: "period", text: a.text || `(${a.kind})`, at: a.anchor.period });
      if (a.anchor.type === "row") out.push({ key: `ann:${pi}:${ai}`, kind: "row", text: a.text || `(${a.kind})`, at: a.anchor.label });
    }),
  );
  return out;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Every mention of the widget's metrics in its words becomes {metric}, {metric 2}, …; a list of all of them becomes {metrics}. */
function placeholderize(text: string | undefined, ms: Metric[]) {
  if (!text) return text;
  if (ms.length > 1) {
    const names = ms.map((m) => m.name);
    for (const list of [listOf(names), names.join(", "), names.join(" and ")]) text = text.replace(new RegExp(escape(list), "gi"), "{metrics}");
  }
  const order = ms.map((m, i) => ({ m, i })).sort((a, b) => b.m.name.length - a.m.name.length);
  let t = text!;
  for (const { m, i } of order) t = t.replace(new RegExp(`\\b${escape(m.name)}\\b`, "gi"), i === 0 ? "{metric}" : `{metric ${i + 1}}`);
  return t;
}

/** A Slide Element with the names of its Metrics made Placeholders in every word, and those words. Its {metric 2} means
 * its second Slot, and a Placeholder already there is left alone (a Metric may be called "Gap" or "Change"). A result
 * longer than its field takes is cut, never left with the name in it. */
function templatizeElement(element: SlideElement, ms: Metric[]) {
  const words: string[] = [];
  const made = mapElementWords(element, (text, max) => {
    const out = text.split(/(\{[^{}]*\})/).map((part, i) => (i % 2 ? part : placeholderize(part, ms) ?? part)).join("");
    const held = out.length > max ? out.slice(0, max).replace(/\{[^}]*$/, "") : out;
    words.push(held);
    return held;
  });
  return { element: made, words };
}

/** For each such note: the rule it follows from now on, or "drop" to leave it out. */
export type Choices = Record<string, AnchorRule | "drop">;

/** Slots shared by everything in one template: the same metric (or list of metrics) is one slot. */
type SlotCtx = { slots: Slot[]; slotIds: number[][]; tagSlots: Map<string, number> };
const newCtx = (): SlotCtx => ({ slots: [], slotIds: [], tagSlots: new Map() });
/** The "one or more" Slot a Tag widget becomes, with a neutral name: a template is read by the whole Workspace and a Tag's name is shown only through Metrics a person sees, so it names no Tag (spec 0038). */
function tagSlot(ctx: SlotCtx, tagId: string, name: string) {
  let i = ctx.tagSlots.get(tagId);
  if (i === undefined) {
    ctx.slotIds.push([]);
    ctx.slots.push({ label: name, multiple: true, exampleIds: [] });
    i = ctx.slots.length - 1;
    ctx.tagSlots.set(tagId, i);
  }
  return i;
}
function slotFor(ctx: SlotCtx, ids: number[]) {
  let i = ctx.slotIds.findIndex((x) => x.length === ids.length && x.every((v, j) => v === ids[j]));
  if (i < 0) {
    ctx.slotIds.push(ids);
    ctx.slots.push({ label: "", multiple: ids.length > 1, exampleIds: ids });
    i = ctx.slots.length - 1;
  }
  return i;
}
function nameSlots(ctx: SlotCtx, labels: string[]) {
  ctx.slots.forEach((x, i) => (x.label = labels[i]?.trim() || x.label || (ctx.slots.length === 1 ? "Metric" : `Metric ${i + 1}`)));
  return ctx.slots;
}

/** A Section as a template keeps it (GLOSSARY: Section): its heading, its own words, what its line says and whether it starts folded. The Metrics picked for its line become the Slots other
 * widgets already made of them; a pick that no Slot stands for alone is left out, as a Section asks for no Metric of its own. */
function templatizeSection(widget: W, ctx: SlotCtx) {
  const s = widget.settings;
  const picks = sectionPicks(s);
  const slots = picks.map((id) => ctx.slotIds.findIndex((x) => x.length === 1 && x[0] === id)).filter((i) => i >= 0);
  const notices = slots.length < picks.length ? [`The line of the Section “${widget.title ?? ""}” leaves out a Metric that is shown only together with others.`] : [];
  if ([widget.title, s.sectionWords].some((t) => t && /\d/.test(t))) notices.push("The words of a Section still contain numbers. They will read the same for every metric.");
  const settings: WidgetSettings = { sectionLine: sectionLineOf(s), ...(s.sectionWords ? { sectionWords: s.sectionWords } : {}), ...(s.sectionFolded ? { sectionFolded: true } : {}) };
  return { metricSlots: slots, settings, title: widget.title ?? null, notices };
}

/** One widget with its metrics turned into slots of ctx. Keys of choices carry the prefix of this widget; the words
 * the template keeps are added to `kept`. */
function templatize(widget: W, metrics: Metric[], choices: Choices, ctx: SlotCtx, prefix = "", kept: string[] = []) {
  const s = widget.settings;
  const ms = metricsInOrder(widget, metrics);
  const notices: string[] = [];
  const p = (t: string | undefined) => placeholderize(t, ms);

  // A composed story's own metric only names it; its panels carry the metrics, so they make the slots.
  const panelIds = new Set((s.panels ?? []).flatMap((x) => x.metricIds));
  const fromPanels = widget.template === "story" && panelIds.size > 0 && widget.metric_ids.every((id) => panelIds.has(id));
  const tagId = tagSourceId(s);
  const metricSlots = fromPanels ? [] : tagId ? [tagSlot(ctx, tagId, "Tagged Metrics")] : widget.metric_ids.map((id) => slotFor(ctx, [id]));
  const callouts = (s.callouts ?? []).flatMap((c, i) => {
    if (c.rule) return [{ ...c, text: p(c.text) ?? "" }];
    const choice = choices[`${prefix}callout:${i}`] ?? "drop";
    if (choice === "drop") return [];
    return [{ period: "", rule: choice, text: p(c.text) ?? "" }];
  });
  const panels = (s.panels ?? []).map((panel, pi) => {
    const annotations = (panel.annotations ?? []).flatMap((a, ai) => {
      const text = p(a.text);
      if (a.anchor.type === "rule") return [{ ...a, text }];
      const choice = choices[`${prefix}ann:${pi}:${ai}`] ?? "drop";
      if (choice === "drop") return [];
      return [{ ...a, text, anchor: { type: "rule" as const, rule: choice } }];
    });
    const fixedHighlight = panel.highlight && panel.highlight !== "last" && panel.highlight !== "projection";
    if (fixedHighlight) notices.push(`${panel.title || "A panel"} will highlight the latest period instead of ${panel.highlight}.`);
    if (panel.bridge?.period || panel.bridge?.from) notices.push("Bridges will use the latest breakdown.");
    return {
      ...panel,
      title: p(panel.title),
      annotations,
      highlight: fixedHighlight ? "last" : panel.highlight,
      bridge: panel.bridge ? { ...panel.bridge, period: null, from: null } : undefined,
      ...(panel.metricIds.length ? { slot: slotFor(ctx, panel.metricIds) } : {}),
      metricIds: [],
    };
  });
  if (s.highlight) notices.push(`The highlight on “${s.highlight}” becomes the largest row.`);
  if (s.period) notices.push("It will show the latest breakdown, not a fixed period.");
  // A Slide Element's Placeholders count its Slots in the order it holds its Metrics.
  const element = s.element ? templatizeElement(s.element, widget.metric_ids.map((id) => metrics.find((m) => m.id === id)).filter((m): m is Metric => !!m)) : null;
  const dropped = specifics(widget).filter((x) => (choices[prefix + x.key] ?? "drop") === "drop");
  const words = [s.kicker, s.headline, s.subline, s.footnote, s.source, widget.title, ...(s.callouts ?? []).map((c) => c.text), ...(s.panels ?? []).flatMap((x) => [x.title, ...(x.annotations ?? []).map((a) => a.text)]), ...(element?.words ?? [])];
  if (words.some((t) => t && /\d/.test(t.replace(/\{[^}]*\}/g, "")))) notices.push("Some words still contain numbers. They will read the same for every metric; use {latest} or {change yoy} to have them filled in.");
  kept.push(...words.filter((t): t is string => Boolean(t)));
  if (dropped.length) notices.push(`${dropped.length} note${dropped.length > 1 ? "s" : ""} tied to one period or row will be left out.`);

  // Only what a template means to carry: no free-layout documents, no comparison choices of the original.
  const settings: WidgetSettings = {
    // A Slide Element keeps what it draws; its words are filled live, from the Metrics picked for its Slots.
    ...(element ? { element: element.element } : {}),
    window: s.window, display: s.display, showTarget: s.showTarget, showForecast: s.showForecast, numberLook: s.numberLook, showNotes: s.showNotes, rows: s.rows, fullPeriods: s.fullPeriods,
    kicker: p(s.kicker), headline: p(s.headline), subline: p(s.subline), footnote: p(s.footnote), source: p(s.source),
    highlight: null, period: null,
    // A Variance table keeps its columns, never the period it was looking back to.
    ...(widget.template === "variance-table" && s.varianceColumns ? { varianceColumns: s.varianceColumns } : {}),
    ...(s.callouts ? { callouts } : {}),
    ...(s.panels ? { panels } : {}),
    // Which Scale and which Periods a Goals widget draws; never `ratingSource`, which follows a person.
    ...(widget.template === "goals-then-now" && s.thenNowScale ? { thenNowScale: s.thenNowScale } : {}),
    ...(widget.template === "goals-heatmap" && s.heatmapPeriod ? { heatmapPeriod: s.heatmapPeriod } : {}),
  };
  return { metricSlots, settings, title: p(widget.title ?? undefined) ?? null, notices };
}

/** The template a widget makes: slots, settings with slot numbers instead of metrics, and what changed on the way. */
export function toTemplate(widget: W, metrics: Metric[], choices: Choices, labels: string[] = []) {
  const ctx = newCtx();
  const { notices, ...body } = templatize(widget, metrics, choices, ctx);
  return { slots: nameSlots(ctx, labels), body, notices };
}

/** The widget a template makes once each slot has its metrics. */
export function fromTemplate(t: Pick<WidgetTemplate, "view" | "body">, fills: number[][], tagFills: (string | null)[] = []): { template: TemplateId; metric_ids: number[]; settings: WidgetSettings; title: string | null } {
  const s = t.body.settings;
  // A Section keeps the Metrics of its Slots as the picks of its line and draws none itself; a Slot filled by a Tag names no one Metric.
  if (t.view === "section") {
    const picks = sectionPicks({ sectionMetrics: t.body.metricSlots.flatMap((i) => (tagFills[i] ? [] : fills[i] ?? [])) });
    return { template: t.view, metric_ids: [], settings: { sectionLine: sectionLineOf(s), ...(s.sectionWords ? { sectionWords: s.sectionWords } : {}), ...(s.sectionFolded === true ? { sectionFolded: true } : {}), ...(picks.length ? { sectionMetrics: picks } : {}) }, title: t.body.title ?? null };
  }
  const own = t.body.metricSlots.flatMap((i) => fills[i] ?? []);
  const firstPanel = s.panels?.find((p) => p.slot !== undefined);
  // A Slot filled by a Tag (spec 0038): the widget shows all Metrics tagged so, for each viewer's own sight, and keeps no list.
  const tagged = t.body.metricSlots.length === 1 ? tagFills[t.body.metricSlots[0]] : undefined;
  if (t.body.metricSlots.some((i) => tagFills[i]) && (!tagged || !takesTagSource({ template: t.view, settings: s }))) throw new Error("A Tag can fill only a list of Metrics that nothing else uses.");
  if (tagged) return { template: t.view, metric_ids: [], settings: { ...s, tagSource: { id: tagged } }, title: t.body.title ?? null };
  // A template holds no Tag (a hand-made file might): only a person's choice of a Tag makes a Tag widget.
  const { tagSource: _t, tagView: _v, ...plain } = s; void _t; void _v;
  return {
    template: t.view,
    metric_ids: own.length || !firstPanel ? own : (fills[firstPanel.slot!] ?? []).slice(0, 1),
    settings: {
      ...plain,
      ...(s.panels ? { panels: s.panels.map(({ slot, ...panel }) => (slot === undefined ? panel : { ...panel, metricIds: fills[slot] ?? [] })) } : {}),
    },
    title: t.body.title ?? null,
  };
}

/** Fills are valid when every slot has one metric, or at least one for a "one or more" slot. */
export const fillsComplete = (slots: Slot[], fills: number[][], tagFills: (string | null)[] = []) => slots.every((s, i) => (s.multiple && Boolean(tagFills[i])) || ((fills[i]?.length ?? 0) >= 1 && (s.multiple || fills[i].length === 1)));

/** Which Slots of a Dashboard Template a Tag may fill ("All Metrics tagged…"): a "one or more" Slot that only widgets taking a
 * Tag use, each as its one and only list, so the Slot becomes a Tag widget and nothing else changes. */
export function tagFillable(slots: Slot[], body: DashboardTemplateBody): boolean[] {
  return slots.map((s, i) => {
    const users = body.widgets.filter((w) => w.view !== "section" && (w.metricSlots.includes(i) || (w.settings.panels ?? []).some((p) => p.slot === i)));
    return s.multiple && users.length > 0 && users.every((w) => w.metricSlots.length === 1 && w.metricSlots[0] === i && !(w.settings.panels ?? []).some((p) => p.slot !== undefined) && takesTagSource({ template: w.view, settings: w.settings }));
  });
}

// Slide layouts: a whole slide saved as a template. Widgets on it share one set of slots; the Metrics its text boxes
// name become Slots too, and their words are filled each time a slide is shown (slide-text.ts).


/** Shapes a layout may hold: text, drawing and widgets. Images point at files the deck owns, so they stay behind. */
export const SLIDE_SHAPES = ["ziffr-widget", "text", "geo", "arrow", "line", "note", "draw", "highlight"];

/** Whether a slide's shape is a Note Widget or a Goal tile, which no template keeps (a Slot takes no Rating; a Goal tile is not a template kind). */
const isNoteShape = (sh: SlideShape) => sh.type === "ziffr-widget" && (sh.props.template === "note" || sh.props.template === "section" || holdsRating(String(sh.props.template)));

const widgetOf = (sh: SlideShape): W => ({
  template: sh.props.template as TemplateId,
  metric_ids: (sh.props.metricIds as number[]) ?? [],
  settings: typeof sh.props.settings === "string" ? (JSON.parse(sh.props.settings || "{}") as WidgetSettings) : {},
  title: (sh.props.title as string) || null,
});

/** What saving a template does with numbers and Breakdown rows typed into text boxes: `rows` are the row names to
 * look for, and they are left out with the numbers unless `keep`. */
export type Typed = { rows?: readonly string[]; keep?: boolean };

/** The Placeholders a Deck Template file in format /1 may hold, which are filled from the slide's own Metrics. */
const BASIC = /^\{(?:metrics|metric|period|latest|change yoy|change prev|top row|target)(?: [1-9])?\}$/i;

/** A text box as a template keeps it. The Metrics its words name, by Placeholder or by typed name, become Slot numbers:
 * the template holds no Metric id and no Metric name. A box that names only what a slide fills by itself (the first of
 * its Metrics, or all of them) keeps no Slots of its own. `slide` are the slide's Metrics in the order a template
 * fills them, `deck` the others the deck names. What was typed and found goes to `found`. */
function templatizeText(sh: SlideShape, slide: Metric[], deck: Metric[], ctx: SlotCtx, typed: Typed, found: string[]): SlideShape {
  const { meta, textSlots: _t, ...rest } = sh; // eslint-disable-line @typescript-eslint/no-unused-vars
  const runs = richRuns(sh.props.richText);
  const own = Array.isArray(meta?.metrics) ? meta.metrics : null;
  const all = [...slide, ...deck];
  const list: Metric[] = [];
  const placeOf = (m: Metric) => {
    let at = list.findIndex((x) => x.id === m.id);
    if (at < 0 && list.length < TEXT_METRICS_MAX) at = list.push(m) - 1;
    return at < 0 ? null : at;
  };
  // The list the words count in: the Metrics the box names itself, else the slide's, as a template fills them.
  const before = own ? own.map((id) => all.find((m) => m.id === id)) : slide.slice(0, TEXT_METRICS_MAX);
  const asked = own ? namedSlots(runs, before.length) : new Set(before.keys());
  for (const i of [...asked].sort((a, b) => a - b)) if (before[i]) placeOf(before[i]);
  const named = [...new Set(all)].sort((a, b) => b.name.length - a.name.length);
  const lists = own || slide.length < 2 ? [] : [listOf(slide.map((m) => m.name)), slide.map((m) => m.name).join(", "), slide.map((m) => m.name).join(" and ")];
  const rich = mapRichText(sh.props.richText, (run) => {
    const moved = own ? renumberSlots(run, before.length, (i) => (before[i] ? placeOf(before[i]) : null)) : run;
    const listed = outsideBraces(moved, (part) => lists.reduce((t, l) => t.replace(new RegExp(escape(l), "gi"), "{metrics}"), part));
    const slotted = outsideBraces(listed, (part) =>
      named.reduce((t, m) => outsideBraces(t, (plain) => plain.replace(wholeName(m.name), () => { const at = placeOf(m); return at === null ? LEFT_OUT : placeholder("metric", at); })), part));
    const words = typedWords(slotted, typed.rows ?? []);
    found.push(...words.found);
    return typed.keep ? slotted : words.text;
  });
  const after = richRuns(rich);
  const body = { ...rest, props: { ...sh.props, richText: rich } };
  if (!holdsPlaceholder(after)) return body;
  const used = [...namedSlots(after, list.length)].sort((a, b) => a - b);
  const basic = after.every((t) => (t.match(/\{[^{}]*\}/g) ?? []).every((x) => BASIC.test(x)));
  // A box needs no Slots of its own (and the file stays in format /1) when the slide fills it right by itself: it counts
  // the slide's Metrics as they are and, naming its own, asks only for the first of them or for all of them.
  const first = (i: number) => i === 0 && list[0].id === slide[0]?.id;
  const every = after.some((t) => /\{metrics\}/i.test(t)) && list.length === slide.length && list.every((m, i) => m.id === slide[i].id);
  const asSlide = own ? every || used.every(first) : list.length <= slide.length;
  if (basic && asSlide) return body;
  const richSlotted = mapRichText(rich, (run) => renumberSlots(run, list.length, (i) => used.indexOf(i)));
  return { ...rest, props: { ...sh.props, richText: richSlotted }, textSlots: used.map((i) => slotFor(ctx, [list[i].id])) };
}

/** Whether words name one of these Breakdown rows outside their Placeholders. */
const namesRow = (words: string, rows: readonly string[]) => words.split(/\{[^{}]*\}/).some((part) => rows.some((row) => part.search(wholeName(row)) >= 0));

/** The Metrics of a slide's widgets, in the order a template fills them: {metric} in a text box is the first. */
const widgetMetricsOf = (shapes: SlideShape[], metrics: Metric[]) =>
  [...new Set(shapes.flatMap((sh) => (sh.type === "ziffr-widget" ? metricsInOrder(widgetOf(sh), metrics).map((m) => m.id) : [])))].flatMap((id) => metrics.find((m) => m.id === id) ?? []);

/** One slide's shapes with its widgets' and text boxes' Metrics turned into Slots of `ctx`; keys of `choices` carry
 * `prefix`. `deck` are the Metrics the whole deck names. */
function templatizeSlide(all: SlideShape[], metrics: Metric[], choices: Choices, ctx: SlotCtx, deck: Metric[], typed: Typed, found: string[], prefix = "") {
  const shapes = all.filter((sh) => !isNoteShape(sh));
  const notices: string[] = shapes.length < all.length ? ["Note widgets are left out: a template keeps no notes."] : [];
  const slideMetrics = widgetMetricsOf(shapes, metrics);
  // Widgets first: their Slots come first, as the slide fills its text boxes from them.
  const widgets = shapes.map((sh, i): SlideShape | null => {
    if (sh.type !== "ziffr-widget") return null;
    const words: string[] = [];
    const { notices: n, ...widget } = templatize(widgetOf(sh), metrics, choices, ctx, `${prefix}s${i}:`, words);
    notices.push(...n);
    if (words.some((w) => namesRow(w, typed.rows ?? []))) notices.push("Some words of widgets or Slide Elements name a Breakdown row. Everyone on the team reads them as typed.");
    const { metricIds: _m, settings: _s, title: _t, ...props } = sh.props; // eslint-disable-line @typescript-eslint/no-unused-vars
    const { meta: _meta, ...shape } = sh; // eslint-disable-line @typescript-eslint/no-unused-vars
    return { ...shape, props, widget };
  });
  const out = shapes.map((sh, i): SlideShape => {
    const widget = widgets[i];
    if (widget) return widget;
    if (sh.props.richText) return templatizeText(sh, slideMetrics, deck, ctx, typed, found);
    const { meta: _meta, ...shape } = sh; // eslint-disable-line @typescript-eslint/no-unused-vars
    return shape;
  });
  return { body: { shapes: out } as SlideBody, notices };
}

/** What a template says about the numbers and rows found typed into its text boxes. */
function typedNotice(found: string[], keep: boolean | undefined): string[] {
  if (!found.length) return [];
  const some = found.slice(0, 8).map((f) => `“${f}”`).join(", ") + (found.length > 8 ? ` and ${found.length - 8} more` : "");
  return [keep
    ? `Typed into text boxes and kept, for everyone on the team to read: ${some}.`
    : `Left out of the text boxes: ${some}. A template is read by the whole team. Use Insert value for numbers that fill themselves in.`];
}

/** The slide layout a slide makes: shared slots for its widgets and text boxes, placeholders in its words, and what
 * changed on the way. `typed` are the numbers and rows found typed into text boxes. */
export function toSlideLayout(shapes: SlideShape[], metrics: Metric[], choices: Choices, labels: string[] = [], typed: Typed = {}) {
  const ctx = newCtx();
  const found: string[] = [];
  const { body, notices } = templatizeSlide(shapes, metrics, choices, ctx, deckMetricsOf([shapes], metrics), typed, found);
  return { slots: nameSlots(ctx, labels), body, notices: [...new Set([...notices, ...typedNotice(found, typed.keep)])], typed: found };
}

/** Every Metric some slides name, in a widget or in a text box's words. Only these are matched against typed names:
 * the person saving was checked to see them, and an id a box lists without asking for it was not (rule 3). */
const deckMetricsOf = (slides: SlideShape[][], metrics: Metric[]) => {
  const ids = new Set(slides.flatMap((shapes) => [...widgetMetricsOf(shapes, metrics).map((m) => m.id), ...shapes.flatMap(textMetricIds)]));
  return metrics.filter((m) => ids.has(m.id));
};

// Deck Templates (GLOSSARY: Deck Template): every slide of a deck, sharing one set of Slots, so a Metric shown on
// three slides is picked once. Each slide keeps its own words, with its own {metric}.

/** The Deck Template a deck's slides make: shared Slots, each slide's shapes with Slot numbers instead of Metrics.
 * `covers` says which slides are covers. */
export function toDeckTemplate(slides: SlideShape[][], metrics: Metric[], choices: Choices, labels: string[] = [], covers: boolean[] = [], typed: Typed = {}) {
  const ctx = newCtx();
  const found: string[] = [];
  const deck = deckMetricsOf(slides, metrics);
  const made = slides.map((shapes, j) => {
    const slide = templatizeSlide(shapes, metrics, choices, ctx, deck, typed, found, `d${j}:`);
    return covers[j] ? { ...slide, body: { ...slide.body, cover: true } } : slide;
  });
  return { slots: nameSlots(ctx, labels), body: { slides: made.map((m) => m.body) } as DeckTemplateBody, notices: [...new Set([...made.flatMap((m) => m.notices), ...typedNotice(found, typed.keep)])], typed: found };
}

/** The slides of a new deck from a Deck Template, once each Slot has its Metrics. */
export function fromDeckTemplate(body: DeckTemplateBody, fills: number[][]): SlideShape[][] {
  return body.slides.map((slide) => fromSlideLayout(slide, fills));
}

// Dashboard Templates (spec 0014): a whole dashboard saved as a template. Its widgets share one set of slots, so a
// Metric drawn by three widgets is picked once; each widget keeps its own words, with its own {metric}.

/** Views a Dashboard Template cannot hold: a Free Layout keeps a drawing whose Metrics cannot be left open yet, a
 * Note Widget's words are about the numbers of one dashboard and may name them, a Slide Element is for slides only, and a pinned analysis names its Metrics in a recipe that cannot be left open. */
export const NOT_IN_DASHBOARD_TEMPLATES: TemplateId[] = ["canvas", "note", "slide", "analysis", "goal", "goals-overview", "goals-below-target", "goals-changes", "goals-check-ins", "goals-then-now", "goals-heatmap", "what-changed", "overdue-board"];

/** The Dashboard Template a dashboard makes: shared slots, each widget with slot numbers instead of Metrics, where
 * it sits, the widgets left out (by title or view) and what changed on the way. Every note tied to one period or row
 * is dropped, as a widget template does by default. */
export function toDashboardTemplate(widgets: (W & Pick<Widget, "x" | "y" | "w" | "h">)[], metrics: Metric[], labels: string[] = [], tagNames: ReadonlyMap<string, string> = new Map(), opts: { goals?: boolean } = {}) {
  const ctx = newCtx();
  const notices: string[] = [];
  const leftOut: string[] = [];
  const out: DashboardTemplateWidget[] = [];
  const ordered = [...widgets].sort((a, b) => a.y - b.y || a.x - b.x);
  const sections: { at: number; w: (typeof ordered)[number] }[] = [];
  ordered.forEach((w, i) => {
    // A Section comes after the others, whose Slots it names; it keeps its place in the list.
    if (w.template === "section") { sections.push({ at: out.length, w }); out.push({ view: w.template, metricSlots: [], settings: {}, title: null, x: 0, y: w.y, w: w.w, h: w.h }); return; }
    // A Starter Kit keeps Goal widgets bound to its own Goals; one that follows every Goal has none to name.
    const goal = opts.goals && isGoalView(w.template);
    if (goal && !w.metric_ids?.length) { leftOut.push(w.title || `${RATING_WIDGET_TITLES[w.template] ?? "A Goal tile"} (it follows every Goal: pick the Goals on it to take it along)`); return; }
    if (!goal && NOT_IN_DASHBOARD_TEMPLATES.includes(w.template)) { leftOut.push(w.title || (w.template === "note" ? "A note widget" : w.template === "analysis" ? "A pinned analysis" : RATING_WIDGET_TITLES[w.template] ?? "A free layout")); return; }
    // A Tag widget needs its Tag's name for its Slot; one the person cannot see is left out, as nothing of it may be read.
    const tag = tagSourceId(w.settings);
    if (tag && !tagNames.has(tag)) { leftOut.push(w.title || "A widget of a Tag"); return; }
    const { notices: n, ...body } = templatize(w, metrics, {}, ctx, `w${i}:`);
    notices.push(...n);
    out.push({ view: w.template, ...body, x: w.x, y: w.y, w: w.w, h: w.h });
  });
  for (const { at, w } of sections) {
    const { notices: n, ...body } = templatizeSection(w, ctx);
    notices.push(...n);
    out[at] = { ...out[at], ...body };
  }
  return { slots: nameSlots(ctx, labels), body: { widgets: out } as DashboardTemplateBody, leftOut, notices: [...new Set(notices)] };
}

/** The widgets of a new dashboard from a Dashboard Template, once each slot has its Metrics. */
export function fromDashboardTemplate(body: DashboardTemplateBody, fills: number[][], tagFills: (string | null)[] = []) {
  // A Section may pick only what another widget of the template draws, also in a hand-made file.
  const drawn = new Set(body.widgets.flatMap((w) => (w.view === "section" ? [] : [...w.metricSlots, ...(w.settings.panels ?? []).flatMap((p) => p.slot ?? [])])));
  return body.widgets.map((w) => (w.view === "section" ? { ...w, metricSlots: w.metricSlots.filter((i) => drawn.has(i)) } : w)).map((tw) => ({ ...fromTemplate({ view: tw.view, body: tw }, fills, tagFills), x: tw.x, y: tw.y, w: tw.w, h: tw.h }));
}

/** The shapes of a new slide from a layout, with slots filled. A text box keeps its Placeholders and gets the Metrics
 * they count: those of its own Slots, else the slide's widgets' in order. Nothing is written into its words. */
export function fromSlideLayout(body: SlideBody, fills: number[][]): SlideShape[] {
  const made = body.shapes.map((sh) => (sh.widget ? { sh, w: fromTemplate({ view: sh.props.template as TemplateId, body: sh.widget }, fills) } : { sh, w: null }));
  const ids = [...new Set(made.flatMap((x) => (x.w ? [...x.w.metric_ids, ...(x.w.settings.panels ?? []).flatMap((p) => p.metricIds)] : [])))];
  return made.map(({ sh, w }) => {
    // A template holds no Metric id: whatever a shape says of its own is dropped.
    const { widget: _w, meta: _m, textSlots, ...rest } = sh; // eslint-disable-line @typescript-eslint/no-unused-vars
    if (w) return { ...rest, props: { ...sh.props, metricIds: w.metric_ids, settings: JSON.stringify(w.settings), title: w.title ?? "" } };
    if (!sh.props.richText || !(textSlots || holdsPlaceholder(richRuns(sh.props.richText)))) return rest;
    const metrics = textSlots ? textSlots.flatMap((i) => fills[i] ?? []) : ids;
    return { ...rest, meta: { metrics: metrics.slice(0, TEXT_METRICS_MAX) } };
  });
}

// Workflow Templates (GLOSSARY: Workflow Template): a Workflow's steps without its people.

/** A Workflow's Due Date and steps as a template: each Approve step keeps how many Approvers it has, never who; a
 * Checklist Item keeps its words, kind and day or Due Date (`forTeam`: but not an item kept to a Group), and Send Snapshot only that it is there, with who gets it,
 * who ticks it off, which Group may read it and which dashboard left open. A Tell step names people, so a template
 * leaves it out. */
export function toWorkflowTemplate(c: WorkflowConfig, opts: { forTeam?: boolean } = {}): WorkflowTemplateBody {
  return {
    dueWorkingDays: c.dueWorkingDays,
    steps: c.steps.flatMap((s): WorkflowTemplateStep[] => {
      switch (s.type) {
        case "tell": return [];
        case "approve": return [{ type: "approve", approvers: Math.min(3, s.approvers.length), values: s.values ?? "unusual", ...(s.nobodyElse ? { nobodyElse: s.nobodyElse } : {}) }];
        // A team template is read by every Member, so an item kept to a Group stays out of it, whoever saves it; the
        // Workspace Export (an Owner's own file) keeps the words, and the Group does not travel.
        case "checklist": if (opts.forTeam && s.readGroup !== undefined) return []; return [s.kind === "tick" ? { type: "checklist", kind: "tick", text: s.text, dueWorkingDays: s.dueWorkingDays } : { type: "checklist", kind: "info", text: s.text, day: s.day }];
        case "send_snapshot": return [{ type: "send_snapshot" }];
        // The Webhooks are the Workspace's own and never travel.
        case "call_webhook": return [{ type: "call_webhook", name: s.name, from: s.from, day: s.day }];
        default: return [s];
      }
    }),
  };
}

/** A Workflow's Due Date and steps from a template, with the Approvers picked, in order. Null when the number of
 * people picked is not the number the template asks for. Its Checklist Items come with nobody to tell or to tick them
 * off (an item for information waits, one to tick off reads "nobody yet") and no id: saving the Workflow gives each one. */
export function fromWorkflowTemplate(t: WorkflowTemplateBody, approvers: string[]): WorkflowConfig | null {
  const wanted = t.steps.reduce((n, s) => (s.type === "approve" ? n + s.approvers : n), 0);
  if (approvers.length !== wanted || new Set(approvers).size !== approvers.length) return null;
  let next = 0;
  return {
    dueWorkingDays: t.dueWorkingDays,
    steps: t.steps.map((s): WorkflowStep => {
      switch (s.type) {
        case "approve": return { type: "approve", approvers: approvers.slice(next, (next += s.approvers)), values: s.values ?? "unusual", ...(s.nobodyElse ? { nobodyElse: s.nobodyElse } : {}) };
        case "checklist": return s.kind === "tick" ? { type: "checklist", id: "", kind: "tick", text: s.text, assignee: null, dueWorkingDays: s.dueWorkingDays } : { type: "checklist", id: "", kind: "info", text: s.text, day: s.day, people: [], groups: [] };
        case "send_snapshot": return { type: "send_snapshot", id: "", dashboardId: 0, people: [], groups: [], sendAnyway: DEFAULT_SEND_ANYWAY };
        case "call_webhook": return { type: "call_webhook", id: "", name: s.name, from: s.from, day: s.day, webhooks: [] };
        default: return s;
      }
    }),
  };
}
