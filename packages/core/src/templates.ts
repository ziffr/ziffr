// Team Widget Templates, slide layouts, Dashboard, Deck and Workflow Templates (GLOSSARY: Widget Template, Dashboard
// Template, Deck Template, Workflow Template): everyone in the Workspace uses them, only
// their creator changes them. A template is seen by the whole team, so only someone who may change the widget and
// sees every Metric it draws publishes it. Every function takes the Actor first.
import { isGoalView } from "@ziffr/pack";
import { openWorkflowRow } from "./workflow-rows";
import { db } from "./db";
import { mayReadItem } from "./checklist-rules";
import { openRows } from "./sealed-columns";
import { assertCan, Forbidden, Refused, type Actor } from "./actor";
import { assertCanEditDashboard, editableWidget } from "./dashboards";
import { assertSeesMetricsOrOffered, notOwn } from "./offered-dashboards";
import { readOfferedMetrics } from "./offered-metrics";
import { assertOffersReachBeyond, offeredMark } from "./template-offered";
import { RATING_WIDGET_TITLES, holdsRating } from "./rating-widget-kinds";
import { NOT_IN_DASHBOARD_TEMPLATES, SLIDE_SHAPES, toDashboardTemplate, toDeckTemplate, toSlideLayout, toTemplate, toWorkflowTemplate, type Choices } from "./team-templates";
import { askedList, TEXT_METRICS_MAX, textMetricIds } from "./slide-text";
import { getCanvasData, getGroups } from "./access";
import { widgetMetricIds } from "./widget-metrics";
import { breakdownRowNames } from "./typed-words";
import { TEMPLATE_VIEWS } from "@ziffr/pack/kinds";
import { isTagWidget } from "./tag-widgets";
import { withoutKeptResult } from "./deck-content";
import { visibleTags } from "./tag-sight";
import { isView, TEMPLATES } from "./widget-templates";
import { getMetrics } from "./workspace-data";
import { ensureBaseline, recordVersion } from "./versions";
import { visitorOptionalText } from "./demo-visitor-words";
import { visitorSlideShapes } from "./demo-visitor-deck";
import { chargeVisitorBytes, visitorSize } from "./demo-visitor-limits";
import { DEMO_STORE_MAX } from "./demo-limits";
import { assertWidgetDesigns } from "./widget-designs";
import { fontSet } from "./font-sets";
import type { AnchorRule, DeckTemplateBody, Metric, SlideShape, Widget, WidgetSettings, WorkflowConfig } from "./types";
import type { DeckDescription } from "@ziffr/pack/deck-description";
import { checkDescribedDeckTemplateFileValue } from "@ziffr/pack/described-deck-template";
import { describedDeck, describedMetricIds } from "./deck-form";
import { namedTemplateFile, toDescribedTemplate } from "./deck-template-from-deck";
import { refuseInDemo } from "./demo";

const RULES: AnchorRule[] = ["max", "min", "last", "first", "largest-step"];
const cleanChoices = (c: Choices): Choices => Object.fromEntries(Object.entries(c ?? {}).filter(([, v]) => v === "drop" || RULES.includes(v as AnchorRule)));
// A visitor of the demo writes labels like any other words: checked by the demo's text rules before they are cut.
const cleanLabels = (actor: Actor, labels: unknown) => (Array.isArray(labels) ? labels.slice(0, 50).map((l) => String(visitorOptionalText(actor, String(l), "name")).slice(0, 40)) : []);
/** A template's name and description as kept: a visitor's words checked, and cut to length. */
export const names = (actor: Actor, name: string, description: string, fallback: string) => ({
  name: String(visitorOptionalText(actor, String(name ?? ""), "name")).trim().slice(0, 80) || fallback,
  description: String(visitorOptionalText(actor, String(description ?? ""), "description")).trim().slice(0, 300),
});

/** The kinds of template kept in one table: Widget Templates, slide layouts, Dashboard, Deck and Workflow Templates. */
export type TemplateKind = "widget" | "slide" | "dashboard" | "deck" | "workflow";

/** A template of the actor's workspace that the actor created, or Forbidden. */
async function ownTemplate(actor: Actor, id: number, kind?: TemplateKind) {
  const { data } = await db().from("team_templates").select("owner_id, kind").eq("id", id).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (!data || data.owner_id !== actor.personId || (kind && data.kind !== kind)) throw new Forbidden();
}

/** Writes a template, new or replacing one of the actor's own of the same kind, and records the version. */
export async function store(actor: Actor, kind: TemplateKind, replaceId: number | null | undefined, row: Record<string, unknown>): Promise<number> {
  // A visitor's template is small, and counted against what the visit may write (spec 0051), before anything is stored.
  const bytes = visitorSize(actor, { body: row.body, slots: row.slots }, DEMO_STORE_MAX.templateBodyBytes, "That is too large to save as a template in the demo.");
  if (bytes) await chargeVisitorBytes(actor, bytes);
  if (replaceId) {
    await ownTemplate(actor, replaceId, kind);
    await ensureBaseline("template", replaceId, actor.personId);
    await db().from("team_templates").update(row).eq("id", replaceId).eq("workspace_id", actor.workspaceId);
    await recordVersion("template", replaceId, actor.personId, { message: "Replaced" });
    return replaceId;
  }
  assertCan(actor, "create");
  const { data, error } = await db().from("team_templates").insert({ ...row, kind, owner_id: actor.personId, workspace_id: actor.workspaceId }).select("id").single();
  if (error || !data) throw new Error("The template could not be saved.");
  await recordVersion("template", data.id, actor.personId, { message: "Created" });
  return data.id;
}

/** A shape's props without a web address: no `url`, and no link in its words. A template is seen by the whole team,
 * so it carries no link of whoever made it. */
function withoutLinks(props: Record<string, unknown>): Record<string, unknown> {
  const strip = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(strip);
    if (!node || typeof node !== "object") return node;
    const n = node as Record<string, unknown>;
    return Object.fromEntries(Object.entries(n).flatMap(([k, v]) => (k === "marks" && Array.isArray(v) ? [[k, v.filter((m) => (m as { type?: unknown })?.type !== "link")]] : [[k, strip(v)]])));
  };
  const { url: _u, ...rest } = props; // eslint-disable-line @typescript-eslint/no-unused-vars
  return rest.richText ? { ...rest, richText: strip(rest.richText) } : rest;
}

/** The list a text box counts its Slots in, as kept: at most so many ids, and an empty place (0) for an entry that
 * is none or that its words do not ask for. */
function textMeta(sh: SlideShape): Pick<SlideShape, "meta"> {
  const list: unknown = sh.meta?.metrics;
  if (!Array.isArray(list)) return {};
  return { meta: { metrics: askedList(sh, list.slice(0, TEXT_METRICS_MAX)).map((id) => (Number.isSafeInteger(id) && (id as number) > 0 ? (id as number) : 0)) } };
}

/** A slide's shapes as the editor sends them, each checked: known kinds only, numbers that are numbers, widgets of
 * views that exist with their View Designs checked. Answers the shapes and every Metric their widgets draw and their
 * words name. */
export function cleanSlideShapes(shapes: unknown): { shapes: SlideShape[]; metricIds: number[] } {
  const list = Array.isArray(shapes) ? (shapes as SlideShape[]) : [];
  if (list.length > 80 || JSON.stringify(list).length > 400_000) throw new Error("This slide is too large to save as a layout.");
  assertWidgetDesigns(list);
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  const clean: SlideShape[] = list
    .filter((sh) => sh && SLIDE_SHAPES.includes(String(sh.type)) && sh.props && typeof sh.props === "object")
    .map((sh) => ({ type: String(sh.type), x: num(sh.x), y: num(sh.y), rotation: num(sh.rotation), opacity: Math.min(1, Math.max(0, num(sh.opacity) || 1)), props: withoutLinks(sh.props), ...textMeta(sh) }));
  const metricIds: number[] = clean.flatMap(textMetricIds);
  for (const sh of clean.filter((x) => x.type === "ziffr-widget")) {
    const template = String(sh.props.template);
    if (!isView(template) || TEMPLATES[template].kind === "layout") throw new Forbidden();
    let settings: WidgetSettings = {};
    try { settings = JSON.parse(String(sh.props.settings ?? "{}")); } catch { throw new Forbidden(); }
    const ids = Array.isArray(sh.props.metricIds) ? (sh.props.metricIds as unknown[]).map(Number) : [];
    metricIds.push(...widgetMetricIds(ids, settings));
  }
  return { shapes: clean, metricIds };
}

/** The row names of these Metrics' Breakdowns as the actor sees them: what a template looks for typed into words. */
async function breakdownRows(actor: Actor, metricIds: number[]): Promise<string[]> {
  if (!metricIds.length) return [];
  const data = await getCanvasData(actor.workspaceId, actor.personId, { seriesOf: metricIds });
  return breakdownRowNames(data.breakdowns, metricIds);
}

/** A template, Pack included, may hold an Offered Metric (spec 0100) as exports and View Links do: the person reads it as a member of this Workspace, and
 * every Offer it comes from must have Beyond members on, else Refused (one answer, naming nothing). Checked again when a Pack takes the template. */
async function mayHoldOffered(actor: Actor, ids: number[]) {
  await assertSeesMetricsOrOffered(actor, ids);
  await assertOffersReachBeyond(actor, await notOwn(actor.workspaceId, ids));
}
/** The Metrics a template is made from: the Workspace's own, plus each live Offered Metric among `ids` as a bare id and name, so its name becomes a
 * Placeholder in the template's words exactly as an own Metric's does (no word of another Workspace stays). `foreign` are the ids to cut from the
 * Slots; `mark` goes into the stored body so the template can never reach a Pack. Read as a member, as the check above did. */
async function offeredPrep(actor: Actor, ids: number[]) {
  const own = await getMetrics(actor.workspaceId);
  const foreign = await notOwn(actor.workspaceId, ids);
  if (!foreign.length) return { metrics: own, foreign: new Set<number>(), mark: offeredMark([]) };
  const read = await readOfferedMetrics(actor, foreign, "member");
  const named = foreign.flatMap((id) => (read[id] ? [{ id, name: read[id].name } as unknown as Metric] : []));
  return { metrics: [...own, ...named], foreign: new Set(foreign), mark: offeredMark([...foreign]) };
}
/** Slots without an id of another Workspace's Metric, so an id can never read as a different Metric here. */
const ownExamples = <S extends { exampleIds?: number[] }>(slots: S[], foreign: ReadonlySet<number>): S[] =>
  foreign.size ? slots.map((x) => ({ ...x, exampleIds: (x.exampleIds ?? []).filter((id) => !foreign.has(id)) })) : slots;

/** Saves a slide of the actor's own deck as a team slide layout. The shapes come from the editor, so each is checked. */
export async function saveSlideLayout(actor: Actor, input: { deckId: number; shapes: SlideShape[]; name: string; description: string; labels: string[]; choices: Choices; keepTyped?: boolean; replaceId?: number | null }): Promise<number> {
  const { data: deck } = await db().from("decks").select("owner_id").eq("id", input.deckId).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (!deck || deck.owner_id !== actor.personId) throw new Forbidden();
  // The shapes come from the editor and carry words: in a demo visit they are rebuilt as a deck's are (no picture, words through the text rules).
  const { shapes, metricIds } = cleanSlideShapes(await visitorSlideShapes(actor, input.shapes));
  await mayHoldOffered(actor, metricIds);
  const typed = { rows: await breakdownRows(actor, metricIds), keep: input.keepTyped === true };
  const prep = await offeredPrep(actor, metricIds);
  const t = toSlideLayout(shapes, prep.metrics, cleanChoices(input.choices), cleanLabels(actor, input.labels), typed);
  return store(actor, "slide", input.replaceId, { ...names(actor, input.name, input.description, "Untitled layout"), view: "slide", slots: ownExamples(t.slots, prep.foreign), body: { ...t.body, ...prep.mark }, w: 0, h: 0, updated_at: new Date().toISOString() });
}

/** Most slides and bytes a Deck Template keeps, so one cannot fill the database. */
const MAX_DECK_TEMPLATE = { slides: 40, bytes: 2_000_000 };

type Rec = { id?: unknown; typeName?: unknown; type?: unknown; parentId?: unknown; index?: unknown; x?: unknown; y?: unknown; rotation?: unknown; opacity?: unknown; props?: unknown; meta?: unknown };

/** The shapes of a stored deck document and its frames in slide order. */
function storedFrames(document: unknown) {
  const records = Object.values(((document as { store?: Record<string, Rec> } | null)?.store ?? {})).filter((r) => r && r.typeName === "shape");
  const at = (r: Rec) => [Number(r.y) || 0, Number(r.x) || 0];
  return { records, frames: records.filter((r) => r.type === "frame").sort((a, b) => at(a)[0] - at(b)[0] || at(a)[1] - at(b)[1]) };
}

/** Which slides of a stored deck document are covers, in the order of `storedSlides`. */
export const storedCovers = (document: unknown): boolean[] => storedFrames(document).frames.map((f) => (f.meta as { cover?: unknown } | undefined)?.cover === true);

/** The slides of a stored deck document, in the order the editor shows them (top to bottom, then left to right), each
 * with its own shapes in their order, in slide coordinates. */
export function storedSlides(document: unknown): SlideShape[][] {
  const { records, frames } = storedFrames(document);
  return frames.map((f) => records
    .filter((r) => r.parentId === f.id)
    .sort((a, b) => String(a.index ?? "").localeCompare(String(b.index ?? "")))
    .map((r) => ({ type: String(r.type), x: Number(r.x) || 0, y: Number(r.y) || 0, rotation: Number(r.rotation) || 0, opacity: Number(r.opacity ?? 1), props: (r.props ?? {}) as Record<string, unknown>, ...(r.meta ? { meta: r.meta as SlideShape["meta"] } : {}) })));
}

/** Saves the actor's own deck as a team Deck Template, new or replacing one of the actor's own, as slide layouts are
 * saved by the deck's owner only: the template shows the deck's words to the whole team. Built from the deck as
 * stored, never from what the browser sends; each slide is checked as a slide layout is, and the actor must see every
 * Metric on it. */
export async function saveDeckTemplate(actor: Actor, input: { deckId: number; name: string; description: string; labels: string[]; choices: Choices; keepTyped?: boolean; replaceId?: number | null }): Promise<number> {
  const t = await deckAsTemplate(actor, input);
  const named = names(actor, input.name, input.description, "Untitled deck template");
  // A made deck's template is a file of its own, which carries the name and description too.
  const body = "made" in t.body && t.body.made ? { ...t.body, made: namedTemplateFile(t.body.made, named.name, named.description) } : t.body;
  return store(actor, "deck", input.replaceId, { ...named, view: "deck", slots: t.slots, body, w: 0, h: 0, updated_at: new Date().toISOString() });
}

/** Why a Pack Draft leaves out a deck that shows no Metric. */
export const PACK_DECK_NEEDS_METRIC = "A Pack takes a deck only when a slide shows a Metric, so a title slide alone stays out. Add a widget to one of its slides, then add the deck again.";

/** The actor's own deck as a Deck Template keeps it, made in memory: nothing is stored. Only the deck's owner who sees
 * every Metric on it gets it; anyone else is Forbidden. For saving a template, and for a Pack Draft (spec 0073), which
 * sets `forPack`: a Deck Template in a Pack needs a Metric, so a deck that shows none is refused with what to do. */
export async function deckAsTemplate(actor: Actor, input: { deckId: number; labels?: string[]; choices?: Choices; keepTyped?: boolean; forPack?: boolean }) {
  const { data: deck } = await db().from("decks").select("name, owner_id, theme_id, font_set, document, made").eq("id", Number(input.deckId)).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (!deck || deck.owner_id !== actor.personId) throw new Forbidden();
  const described = describedDeck(deck.document, deck.made);
  if (described) return madeDeckAsTemplate(actor, deck, described, input);
  const slides = storedSlides(deck.document);
  if (!slides.length) throw new Refused(input.forPack ? PACK_DECK_NEEDS_METRIC : "This deck has no slides to keep.");
  if (slides.length > MAX_DECK_TEMPLATE.slides || JSON.stringify(slides).length > MAX_DECK_TEMPLATE.bytes) throw new Refused("This deck is too large to save as a template.");
  const cleaned = slides.map(cleanSlideShapes);
  const metricIds = [...new Set(cleaned.flatMap((c) => c.metricIds))];
  await mayHoldOffered(actor, metricIds);
  const typed = { rows: await breakdownRows(actor, metricIds), keep: input.keepTyped === true };
  const prep = await offeredPrep(actor, metricIds);
  const t = toDeckTemplate(cleaned.map((c) => c.shapes), prep.metrics, cleanChoices(input.choices ?? {}), cleanLabels(actor, input.labels), storedCovers(deck.document), typed);
  if (input.forPack && !t.slots.length) throw new Refused(PACK_DECK_NEEDS_METRIC);
  /** How many shapes the stored slides have, so a caller can say that some were not kept. */
  const shapes = slides.reduce((n, s) => n + s.length, 0);
  const fonts = fontSet(deck.font_set)?.key;
  return { name: String(deck.name), slots: ownExamples(t.slots, prep.foreign), body: { ...t.body, ...(input.forPack ? {} : prep.mark), themeId: deck.theme_id ?? null, ...(fonts ? { fontSet: fonts } : {}) }, notices: t.notices, shapes, offered: [...prep.foreign] };
}

/** The made deck's side of `deckAsTemplate`: a Deck Template that lists Slide Types, built from the stored slides.
 * A deck with a Metric the owner does not see, on any slide, hidden ones included, is refused whole, as for a drawn
 * deck: leaving that slide out would give the team a template that is silently not the owner's deck. Refused in the
 * demo, where a made deck's words are not saved for the next visitor as a template. */
async function madeDeckAsTemplate(actor: Actor, deck: { name: unknown; theme_id: number | null; font_set: unknown }, description: DeckDescription, input: { labels?: string[]; keepTyped?: boolean; forPack?: boolean }) {
  refuseInDemo(actor);
  const metricIds = describedMetricIds(description);
  await mayHoldOffered(actor, metricIds).catch((e) => {
    throw e instanceof Forbidden ? new Refused("A slide shows a Metric you do not see, so this deck cannot be saved as a Deck Template.") : e;
  });
  const prep = await offeredPrep(actor, metricIds);
  const metrics = prep.metrics.filter((m) => metricIds.includes(m.id));
  const names = [...metrics.map((m) => m.name), ...(await breakdownRows(actor, metricIds))];
  const t = toDescribedTemplate(description, { names, labels: cleanLabels(actor, input.labels), keep: input.keepTyped === true });
  if (!t.slots.length) throw new Refused("No slide of this deck that shows has a Metric, so there is nothing a Deck Template can keep.");
  if (!checkDescribedDeckTemplateFileValue(t.made).ok) throw new Refused("This deck holds more than a Deck Template can keep.");
  const fonts = fontSet(deck.font_set)?.key;
  const body: DeckTemplateBody = { slides: [], made: t.made, themeId: deck.theme_id ?? null, ...(fonts ? { fontSet: fonts } : {}), ...(input.forPack ? {} : prep.mark) };
  return { name: String(deck.name), slots: ownExamples(t.slots, prep.foreign), body, notices: t.notices, shapes: 0, offered: [...prep.foreign] };
}

/** Saves a Workflow of the actor's Workspace as a team Workflow Template, new or replacing one of the actor's own. Its
 * Approvers are left out, only how many there are kept: a template names no person (GLOSSARY: Workflow Template). */
export async function saveWorkflowTemplate(actor: Actor, input: { workflowId: number; name: string; description: string; replaceId?: number | null }): Promise<number> {
  const t = await workflowAsTemplate(actor, input.workflowId);
  return store(actor, "workflow", input.replaceId, { ...names(actor, input.name, input.description, `${t.name} template`), view: "workflow", slots: [], body: t.body, w: 0, h: 0, updated_at: new Date().toISOString() });
}

/** A Workflow of the actor's Workspace as a Workflow Template for the team keeps it, made in memory: nothing is stored.
 * For people who may create; for saving a template, and for a Pack Draft (spec 0073). Answers the stored settings too,
 * so a caller can say what stayed behind; they hold names of people and are not to be sent on. */
export async function workflowAsTemplate(actor: Actor, workflowId: number) {
  assertCan(actor, "create");
  // Its id comes along: the config's sealed numbers are bound to it. A template holds them plain (it names no person and no row).
  const data = await openWorkflowRow(actor.workspaceId, (await db().from("workflows").select("id, name, owner_id, config").eq("id", Number(workflowId)).eq("workspace_id", actor.workspaceId).maybeSingle()).data);
  if (!data) throw new Forbidden();
  // A template is the whole team's: an item whose words the actor may not read stays behind (rule 3); an item kept to a Group stays out of a team template whoever saves it (toWorkflowTemplate).
  const groupIds = (await getGroups(actor.workspaceId)).filter((g) => g.members.includes(actor.personId)).map((g) => g.id);
  const config = data.config as WorkflowConfig;
  const readable = { ...config, steps: config.steps.filter((s) => s.type !== "checklist" || mayReadItem(s, { id: actor.personId, role: actor.role, groupIds }, String(data.owner_id))) };
  return { name: String(data.name), ownerId: String(data.owner_id), config, body: toWorkflowTemplate(readable, { forTeam: true }) };
}

/** The Tags the actor sees by id, for naming the Slots of Tag widgets: a Tag the actor does not see is not named. */
async function tagNamesFor(actor: Actor): Promise<Map<string, string>> {
  return new Map((await visibleTags(actor)).map((t) => [t.id, t.name]));
}

/** Saves a widget as a team template, new or replacing one of the actor's own. Built from the stored widget, never
 * from what the browser sends. */
export async function saveTemplate(actor: Actor, input: { widgetId: number; name: string; description: string; labels: string[]; choices: Choices; replaceId?: number | null }): Promise<number> {
  const w = await editableWidget(actor, Number(input.widgetId));
  await mayHoldOffered(actor, widgetMetricIds(w.metric_ids, w.settings));
  if (TEMPLATES[w.template].kind === "layout") throw new Error("Free layouts cannot be saved as templates yet.");
  if (w.template === "note") throw new Refused("A note widget cannot be saved as a template: templates keep no notes.");
  if (w.template === "section") throw new Refused("A Section is saved as part of its dashboard: save the dashboard as a template.");
  if (holdsRating(w.template)) throw new Refused(`${RATING_WIDGET_TITLES[w.template] ?? "A widget of Ratings"} cannot be saved as a template: a template's Slots take no Rating.`);
  // A widget of "all Metrics tagged X" becomes a Slot only as part of a dashboard (spec 0038).
  if (isTagWidget(w)) throw new Refused("A widget that shows all Metrics with a Tag is saved as part of its dashboard: save the dashboard as a template.");
  const prep = await offeredPrep(actor, widgetMetricIds(w.metric_ids, w.settings));
  const t = toTemplate(w, prep.metrics, cleanChoices(input.choices), cleanLabels(actor, input.labels));
  return store(actor, "widget", input.replaceId, { ...names(actor, input.name, input.description, "Untitled template"), view: w.template, slots: ownExamples(t.slots, prep.foreign), body: { ...t.body, ...prep.mark }, w: w.w, h: w.h, updated_at: new Date().toISOString() });
}

/** Whether a widget can become a Widget Template of its own: a view a template holds, with at least one Metric, and not
 * all Metrics with a Tag (that is kept only as part of a dashboard, spec 0038). */
export const fitsWidgetTemplate = (w: Pick<Widget, "template" | "metric_ids" | "settings">): boolean =>
  (TEMPLATE_VIEWS as readonly string[]).includes(w.template) && !isTagWidget(w) && widgetMetricIds(w.metric_ids ?? [], w.settings).length > 0;

/** A widget of a dashboard as a Widget Template of a Pack keeps it, made in memory: nothing is stored. Only for someone
 * who may change the dashboard, never a story, and sees every Metric the widget names; anyone else is Forbidden. Notes
 * tied to one period or row stay behind. For a Pack Draft (spec 0073); `widget` is the stored one, not to be sent on. */
export async function widgetAsTemplate(actor: Actor, widgetId: number) {
  if (!Number.isInteger(widgetId)) throw new Forbidden();
  // A template is for everyone who uses it: a pinned analysis's saved result is its saver's own and never goes into one (spec 0116).
  const widget = withoutKeptResult(await editableWidget(actor, widgetId));
  const { data: d } = widget.dashboard_id === null ? { data: null } : await db().from("dashboards").select("kind").eq("id", widget.dashboard_id).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (!d || d.kind === "story") throw new Forbidden();
  await mayHoldOffered(actor, widgetMetricIds(widget.metric_ids, widget.settings));
  if (!fitsWidgetTemplate(widget)) throw new Refused("A Widget Template cannot keep this widget.");
  const prep = await offeredPrep(actor, widgetMetricIds(widget.metric_ids, widget.settings));
  const t = toTemplate(widget, prep.metrics, {});
  // A widget drawn by a View Design is nothing without it. The design names no Metric: it draws what fills the Slots.
  const settings = widget.template === "design" && widget.settings.design ? { ...t.body.settings, design: widget.settings.design } : t.body.settings;
  return { widget, slots: ownExamples(t.slots, prep.foreign), body: { ...t.body, settings, view: widget.template, w: widget.w, h: widget.h }, notices: t.notices, offered: [...prep.foreign] };
}

/** Most widgets and bytes a Dashboard Template keeps, so one cannot fill the database. */
const MAX_DASHBOARD_TEMPLATE = { widgets: 60, bytes: 400_000 };

/** The widgets of a dashboard the actor may change and whose Metrics they all see; Forbidden for anything else, a
 * story too. Saving a template publishes the Metrics as suggestions to the whole team, hence the second check. */
async function templatableDashboard(actor: Actor, dashboardId: number) {
  if (!Number.isInteger(dashboardId)) throw new Forbidden();
  await assertCanEditDashboard(actor, dashboardId);
  const { data: d } = await db().from("dashboards").select("kind, name, font_set").eq("id", dashboardId).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (!d || d.kind === "story") throw new Forbidden();
  const { data } = await db().from("widgets").select("id, template, metric_ids, settings, title, x, y, w, h").eq("dashboard_id", dashboardId).eq("workspace_id", actor.workspaceId);
  // A template keeps the words as plain text, as before: it is read opened (they are sealed in the widgets, spec 0028). A pinned
  // analysis is left out of a dashboard template already; the saved result is cut as well, so no later change can carry it (spec 0116).
  const widgets = (await openRows("widgets", actor.workspaceId, data)).map((w) => { const kept: Record<string, unknown> = { ...withoutKeptResult(w) }; delete kept.id; return kept; }) as unknown as Pick<Widget, "template" | "metric_ids" | "settings" | "title" | "x" | "y" | "w" | "h">[];
  // A Goal tile is left out of a template, but its title and the fact it exists are told in `leftOut`: so its Rating must be one the person sees too.
  await mayHoldOffered(actor, widgets.flatMap((w) => (NOT_IN_DASHBOARD_TEMPLATES.includes(w.template) && !holdsRating(w.template) ? [] : widgetMetricIds(w.metric_ids ?? [], w.settings))));
  return { name: String(d.name), widgets, fonts: fontSet(d.font_set)?.key };
}

/** What saving a dashboard as a template would make: its Slots (with the Metrics that fill them now), the widgets left
 * out and what changes on the way. For the save dialog; nothing is stored. */
export async function dashboardTemplateDraft(actor: Actor, dashboardId: number) {
  const { widgets } = await templatableDashboard(actor, Number(dashboardId));
  const t = toDashboardTemplate(widgets, await getMetrics(actor.workspaceId), [], await tagNamesFor(actor));
  return { slots: t.slots, leftOut: t.leftOut, notices: t.notices, widgets: t.body.widgets.length };
}

/** Saves a dashboard as a team Dashboard Template, new or replacing one of the actor's own. Built from the stored
 * widgets, never from what the browser sends; `labels` name the Slots in the order the draft lists them. */
export async function saveDashboardTemplate(actor: Actor, input: { dashboardId: number; name: string; description: string; labels: string[]; replaceId?: number | null }): Promise<number> {
  const t = await dashboardAsTemplate(actor, input.dashboardId, input.labels);
  return store(actor, "dashboard", input.replaceId, { ...names(actor, input.name, input.description, "Untitled dashboard template"), view: "dashboard", slots: t.slots, body: t.body, w: 0, h: 0, updated_at: new Date().toISOString() });
}

/** A dashboard as a Dashboard Template keeps it, made in memory: nothing is stored. Only for someone who may change the
 * dashboard and sees every Metric on it; anyone else is Forbidden. For saving a template, and for a Pack Draft. */
export async function dashboardAsTemplate(actor: Actor, dashboardId: number, labels: string[] = [], opts: { forPack?: boolean } = {}) {
  const { name, widgets, fonts } = await templatableDashboard(actor, Number(dashboardId));
  const prep = await offeredPrep(actor, widgets.flatMap((w) => (NOT_IN_DASHBOARD_TEMPLATES.includes(w.template) && !(opts.forPack && isGoalView(w.template)) ? [] : widgetMetricIds(w.metric_ids ?? [], w.settings))));
  const t = toDashboardTemplate(widgets, prep.metrics, cleanLabels(actor, labels), await tagNamesFor(actor), { goals: opts.forPack });
  if (!t.body.widgets.length) throw new Refused("This dashboard has nothing a template can keep.");
  if (t.body.widgets.length > MAX_DASHBOARD_TEMPLATE.widgets || JSON.stringify(t.body).length > MAX_DASHBOARD_TEMPLATE.bytes) throw new Refused("This dashboard is too large to save as a template.");
  return { name, slots: ownExamples(t.slots, prep.foreign), body: { ...t.body, ...(opts.forPack ? {} : prep.mark), ...(fonts ? { fontSet: fonts } : {}) }, leftOut: t.leftOut, notices: t.notices, offered: [...prep.foreign] };
}

/** Renames a template the actor created. */
export async function renameTemplate(actor: Actor, id: number, name: string, description: string) {
  await ownTemplate(actor, id);
  await ensureBaseline("template", id, actor.personId);
  await db().from("team_templates").update({ ...names(actor, name, description, "Untitled template"), updated_at: new Date().toISOString() }).eq("id", id).eq("workspace_id", actor.workspaceId);
  await recordVersion("template", id, actor.personId);
}

/** Deletes a template the actor created. `manager` is for the Content page, whose core function has already checked the Role:
 * the template must still be in this Workspace. */
export async function deleteTemplate(actor: Actor, id: number, opts: { manager?: boolean } = {}) {
  if (opts.manager) {
    // `manager` only counts for an Owner or Admin, whatever the caller passes.
    if (actor.role !== "owner" && actor.role !== "admin") throw new Forbidden();
    const { data } = await db().from("team_templates").select("id").eq("id", id).eq("workspace_id", actor.workspaceId).maybeSingle();
    if (!data) throw new Forbidden();
  } else await ownTemplate(actor, id);
  await db().from("team_templates").delete().eq("id", id).eq("workspace_id", actor.workspaceId);
}
