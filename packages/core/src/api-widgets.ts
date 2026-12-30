// A Widget's settings for programs (spec 0142; GLOSSARY: Widget, Note Widget, Finding, Panel, Tag, View Design,
// View Link, Access Key). Reads and writes the settings, with slugs wherever a setting names Metrics (a pinned
// analysis's question, a composed Finding's Panels) and the Tag's name for "all Metrics with a Tag", so a Widget built in one Ziffr can be set up the same way in another. Every write goes through the functions the screen uses (placeWidget, updateWidget), so the
// same checks apply, and records a Version of the dashboard. An assistant does not write words onto a dashboard that
// is shown outside (assertMayWriteWords).
import { assertScope, creatorOf, type Actor, type KeyActor } from "./actor";
import { COMPARE_LABEL } from "./compare";
import { isDisplayPeriod } from "./display-periods";
import { SLOPE_CHOICES } from "./view-design";
import { asKey, assertMayWriteWords, idsFor, KEY_VIEWS, seenMetrics, Unusable, visible, widgetOn } from "./api-dashboards";
import { placeWidget, updateWidget } from "./dashboards";
import { widgetForReader } from "./section-rules";
import { recipeOf, type AnalysisQuestion } from "./api-saved-analyses";
import { readRecipe, recipeMetricIds } from "./pinned-analysis";
import { listViewDesigns } from "./view-designs";
import { widgetMetricIds } from "./widget-metrics";
import { panelsAsNamed, panelsFromSlugs, panelWords } from "./api-panels";
import { tagSight } from "./tag-sight";
import { tagSourceId } from "./tag-source";
import { TEMPLATES } from "./widget-templates";
import { GOALS_THEN_NOW_KIND, holdsManyRatings } from "./rating-widget-kinds";
import { isThenNowKey, thenNowScaleKey } from "./goals-then-now-rollup";
import { CHANGE_WINDOWS, isSinceDay, WHAT_CHANGED_KIND } from "./what-changed-rank";
import { OVERDUE_BOARD_KIND } from "./overdue-board-rules";
import { isVarianceBack, isVarianceColumns } from "./variance-table";
import { PERIODS } from "./periods";
import type { Metric, TemplateId, Widget, WidgetSettings } from "./types";

/** Views this writes: what a key may place otherwise, and Note, story, View Design and pinned analysis widgets. */
export const SETTINGS_VIEWS: TemplateId[] = [...KEY_VIEWS.filter((v) => v !== "section"), "note", "story", "design", "analysis"];

type Kind = "text" | "flag" | "count" | "choice" | "period" | "compare" | "day" | "back" | "columns";
/** The plain settings: none of them names a Metric or holds a drawing. Panels, the Tag source and a question are handled beside them. */
const KEYS: Record<string, Kind> = {
  window: "count", rows: "count", showTarget: "flag", showForecast: "flag", fullPeriods: "flag", noteHighlight: "flag", compareTarget: "flag",
  display: "choice", scaleAs: "choice", numberLook: "choice", showNotes: "choice", slope: "choice", period: "period", compare: "compare",
  highlight: "text", kicker: "text", headline: "text", subline: "text", footnote: "text", source: "text", note: "text",
  // Rating settings and Metric source settings; VIEW_ONLY says which view takes each.
  ratingSource: "choice", thenNowScale: "choice", heatmapPeriod: "choice", metricSource: "choice", changeWindow: "choice", changeSince: "day", varianceBack: "back", varianceColumns: "columns",
};

/** Settings only some views keep. Sent for another view they are refused, not dropped without a word. */
const VIEW_ONLY: Record<string, (view: string) => boolean> = {
  ratingSource: holdsManyRatings,
  thenNowScale: (v) => v === GOALS_THEN_NOW_KIND,
  heatmapPeriod: (v) => v === "goals-heatmap",
  metricSource: (v) => v === WHAT_CHANGED_KIND || v === OVERDUE_BOARD_KIND,
  changeWindow: (v) => v === WHAT_CHANGED_KIND,
  changeSince: (v) => v === WHAT_CHANGED_KIND,
  varianceBack: (v) => v === "variance-table",
  varianceColumns: (v) => v === "variance-table",
};

/** Whether these settings read all the Ratings or Metrics each viewer sees, so the widget keeps no list. */
const readsAll = (s: Record<string, unknown>) => s.ratingSource === "all" || s.metricSource === "all";

/** The words each choice takes, as the views read them. */
const CHOICES: Record<string, (v: string) => boolean> = {
  display: isDisplayPeriod,
  scaleAs: (v) => v === "bar" || v === "gauge",
  numberLook: (v) => v === "calm",
  showNotes: (v) => v === "chart" || v === "off",
  slope: (v) => (SLOPE_CHOICES as readonly string[]).includes(v),
  ratingSource: (v) => v === "all",
  metricSource: (v) => v === "all",
  thenNowScale: isThenNowKey,
  heatmapPeriod: (v) => (PERIODS as readonly string[]).includes(v),
  changeWindow: (v) => (CHANGE_WINDOWS as readonly string[]).includes(v),
};

/** A period of a Breakdown: the day it starts on, or empty for the latest one. */
const isPeriodStart = (v: string) => v === "" || (/^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toJSON()?.startsWith(v) === true);

/** What a key sets: a null value removes a setting. `design` is a View Design's name, for the view "design". */
export type WidgetSettingsInput = { widget?: number; view?: string; metrics?: string[]; title?: string | null; design?: string; settings?: Record<string, unknown>; confirmReveal?: boolean };

/** A Widget's settings as a program reads them; `leftOut` names what is set only in Ziffr. */
export type ApiWidgetSettings = { id: number; view: TemplateId; title: string | null; design?: string; settings: Record<string, unknown>; leftOut: string[] };

/** Refuses a setting that is not on the list or has the wrong shape. */
function checked(sent: Record<string, unknown>): Record<string, unknown> {
  for (const [k, v] of Object.entries(sent)) {
    const kind = Object.hasOwn(KEYS, k) ? KEYS[k] : undefined;
    if (!kind) throw new Unusable(`The setting “${k.slice(0, 60)}” is set only in Ziffr. A key may set: ${Object.keys(KEYS).join(", ")}.`);
    if (v === null) continue;
    const ok = kind === "flag" ? typeof v === "boolean"
      : kind === "count" ? Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 120
      : kind === "back" ? isVarianceBack(v)
      : kind === "columns" ? isVarianceColumns(v)
      : kind === "day" ? isSinceDay(v)
      : kind === "compare" ? Array.isArray(v) && v.length <= 10 && v.every((c) => typeof c === "string" && Object.hasOwn(COMPARE_LABEL, c))
      : typeof v === "string" && (kind === "choice" ? CHOICES[k](v) : kind === "period" ? isPeriodStart(v) : v.length <= (k === "note" ? 4000 : 500));
    if (!ok) throw new Unusable(`The setting “${k}” has a value it cannot take.`);
  }
  return sent;
}

/** A pinned analysis's question with slugs, never ids, and never the result kept with it. The caller has passed `seenWidget`. */
function question(w: Widget, byId: Map<number, { slug: string }>): AnalysisQuestion | null {
  const recipe = w.template === "analysis" ? readRecipe(w.settings?.analysis) : null;
  return recipe && { method: recipe.entry, slots: Object.fromEntries(Object.entries(recipe.slots).map(([slot, ids]) => [slot, ids.map((i) => byId.get(i)!.slug)])), settings: recipe.settings };
}

/** The Tags a program may be told of: those on a Metric the key's creator may read through a program. */
async function seenTags(creator: Actor, byId: Map<number, Metric>): Promise<{ id: string; name: string }[]> {
  // Visibility: `tagSight` alone counts what the person sees in the app; a Metric closed to programs must not tell its Tags.
  return (await tagSight(creator, { metrics: [...byId.values()], seen: new Set(byId.keys()) })).tags;
}

async function read(creator: Actor, w: Widget, byId: Map<number, Metric>): Promise<ApiWidgetSettings> {
  const analysis = question(w, byId);
  const all = (w.settings ?? {}) as Record<string, unknown>;
  const design = (w.settings?.design?.body as { name?: string } | undefined)?.name;
  const panels = w.template === "story" && w.settings?.panels ? panelsAsNamed(w.settings.panels, byId) : null;
  const tagId = tagSourceId(w.settings);
  const tag = tagId ? (await seenTags(creator, byId)).find((t) => t.id === tagId)?.name : undefined;
  const told: Record<string, unknown> = { ...(analysis ? { analysis } : {}), ...(panels ? { panels } : {}), ...(tag ? { tagSource: tag } : {}) };
  return {
    id: w.id, view: w.template, title: w.title, ...(design ? { design } : {}),
    settings: { ...Object.fromEntries(Object.entries(all).filter(([k, v]) => Object.hasOwn(KEYS, k) && v !== undefined && v !== null)), ...told },
    leftOut: Object.keys(all).filter((k) => !Object.hasOwn(KEYS, k) && k !== "design" && k !== "tagView" && !Object.hasOwn(told, k) && all[k] !== null && all[k] !== undefined),
  };
}

/** The one way a Widget's settings leave, for reading and writing: a Widget over a Metric the key's creator does not see is refused. */
async function seenWidget(creator: Actor, dashboardId: number, widgetId: number): Promise<Widget> {
  const cur = await widgetOn(creator, dashboardId, widgetId);
  const { byId } = await seenMetrics(creator);
  // Visibility: words about a hidden Metric stay behind, as on the dashboard itself.
  if (!widgetForReader(cur, (id) => byId.has(id)) || widgetMetricIds(cur.metric_ids ?? [], cur.settings).some((id) => !byId.has(id))) throw new Unusable("This widget shows a Metric the key's creator does not see.");
  return cur;
}

/** One Widget's settings (scope dashboards:read). A Widget that draws a Metric the creator does not see is refused. */
export async function getWidgetSettingsWithKey(actor: KeyActor, dashboardId: number, widgetId: number): Promise<ApiWidgetSettings> {
  assertScope(actor, "dashboards:read");
  const creator = creatorOf(actor);
  const d = await visible(creator, Number(dashboardId));
  const w = await seenWidget(creator, d.id, Number(widgetId));
  return read(creator, w, (await seenMetrics(creator)).byId);
}

/** The rating settings and Metric source settings against what the Widget reads; says whether it reads all Metrics. */
function checkSources(a: { cur: Widget | null; settings: Record<string, unknown>; sent: Record<string, unknown>; metricIds: number[] | undefined; tagSource: { id: string } | null | undefined; byId: Awaited<ReturnType<typeof seenMetrics>>["byId"] }): boolean {
  const { cur, settings, sent, metricIds, tagSource, byId } = a;
  // All each viewer sees, or a list: never both, and leaving "all" needs a list to show instead.
  const all = readsAll(settings);
  if (all && metricIds?.length) throw new Unusable("Name the Metrics or read all of them, not both.");
  if (cur && !all && readsAll((cur.settings ?? {}) as Record<string, unknown>) && !metricIds?.length && !tagSource) throw new Unusable("Name the Metrics to show instead of all of them.");
  if (sent.changeSince && settings.changeWindow !== "since") throw new Unusable("“changeSince” goes with “changeWindow”: “since”.");
  // A Scale key counts only when a Rating the program may read is on that Scale, so it tells nothing about any other.
  if (typeof sent.thenNowScale === "string") {
    const among = all ? [...byId.values()] : (metricIds ?? cur?.metric_ids ?? []).flatMap((id) => byId.get(id) ?? []);
    if (!among.some((m) => m.kind === "rating" && thenNowScaleKey(m.scale, m.polarity) === sent.thenNowScale)) throw new Unusable("No Rating among them is on the Scale that “thenNowScale” names.");
  }
  return all;
}

/** Adds a Widget with its settings, or changes one (`widget`), on a dashboard the creator may change (scope dashboards:write). */
export async function saveWidgetSettingsWithKey(actor: KeyActor, dashboardId: number, input: WidgetSettingsInput, call: { assistant?: boolean } = {}): Promise<ApiWidgetSettings> {
  const widgetId = await asKey(actor, async (creator) => {
    const d = await visible(creator, Number(dashboardId));
    const cur = input.widget !== undefined ? await seenWidget(creator, d.id, Number(input.widget)) : null;
    const view = (input.view ?? cur?.template ?? "number") as TemplateId;
    if (!SETTINGS_VIEWS.includes(view) || (cur && !SETTINGS_VIEWS.includes(cur.template))) throw new Unusable(`A key may set these views: ${SETTINGS_VIEWS.join(", ")}. Others are changed in Ziffr.`);
    const { analysis: asked, panels: askedPanels, tagSource: askedTag, ...plain } = input.settings ?? {};
    const sent = checked(plain);
    for (const [k, v] of Object.entries(sent)) if (v !== null && Object.hasOwn(VIEW_ONLY, k) && !VIEW_ONLY[k](view)) throw new Unusable(`The setting “${k}” is not one of the view “${view}”.`);
    const { bySlug, byId } = await seenMetrics(creator);
    if (askedPanels !== undefined && view !== "story") throw new Unusable("“panels” is only for the view “story”.");
    const panels = askedPanels === undefined || askedPanels === null ? undefined : panelsFromSlugs(askedPanels, bySlug);
    // The Tag is named, never sent as an id; a Tag the program may not be told of is refused as one that does not exist.
    let tagSource: { id: string } | null | undefined;
    if (askedTag !== undefined) {
      if (input.metrics !== undefined && askedTag !== null) throw new Unusable("Name the Metrics or a Tag, not both.");
      const found = askedTag === null ? null : (await seenTags(creator, byId)).find((t) => typeof askedTag === "string" && t.name.toLowerCase() === askedTag.trim().toLowerCase());
      if (askedTag !== null && !found) throw new Unusable("No Tag of that name on a Metric the key's creator sees.");
      tagSource = found ? { id: found.id } : null;
    }
    // A pinned analysis's question names Metrics, so it needs what saving an analysis needs.
    if (asked !== undefined && view !== "analysis") throw new Unusable("“analysis” is only for the view “analysis”.");
    if (view === "analysis") {
      if (input.metrics !== undefined) throw new Unusable("A pinned analysis names its Metrics in “settings.analysis”.");
      if (!cur && asked === undefined) throw new Unusable("Name the question in “settings.analysis”.");
      if (asked !== undefined) assertScope(actor, "analyses:write");
    }
    const q = asked as Partial<AnalysisQuestion> | null | undefined;
    if (asked !== undefined && (typeof q?.method !== "string" || !q.slots || typeof q.slots !== "object" || !Object.values(q.slots).every((l) => Array.isArray(l) && l.length <= 50))) throw new Unusable("“settings.analysis” takes method, slots (lists of slugs) and settings.");
    // Visibility: `recipeOf` refuses a Metric the key's creator may not read through a program.
    const recipe = asked !== undefined ? await recipeOf(creator, q as AnalysisQuestion) : null;
    // A View Design carries words of its own, so placing or changing one counts as writing them.
    const words = input.design !== undefined || (view === "design" && cur?.template !== "design") || Boolean(input.title) || Object.entries(sent).some(([k, v]) => KEYS[k] === "text" && v) || panelWords(panels);
    await assertMayWriteWords(actor, d.id, words, call);
    let design: WidgetSettings["design"];
    if (input.design !== undefined) {
      if (view !== "design") throw new Unusable("“design” is only for the view “design”.");
      const found = (await listViewDesigns(creator)).find((v) => v.name.toLowerCase() === input.design!.toLowerCase());
      if (!found) throw new Unusable("No View Design of that name; see GET /view-designs.");
      design = { id: found.id, body: found.body };
    }
    if (view === "design" && !design && !cur?.settings?.design) throw new Unusable("Name the View Design in “design”.");
    const settings = { ...(cur && cur.template === view ? cur.settings : TEMPLATES[view].settings), ...sent, ...(design ? { design } : {}), ...(recipe ? { analysis: recipe } : {}), ...(askedPanels !== undefined ? { panels: panels ?? null } : {}), ...(tagSource !== undefined ? { tagSource } : {}) } as Record<string, unknown>;
    for (const k of Object.keys(settings)) if (settings[k] === null) delete settings[k];
    // A composed Finding added with Panels only draws what its first Panel names.
    const metricIds = input.metrics !== undefined ? idsFor(bySlug, input.metrics) : !cur && panels?.[0]?.metricIds.length ? [panels[0].metricIds[0]] : undefined;
    const all = checkSources({ cur, settings, sent, metricIds, tagSource, byId });
    const confirm = { confirmReveal: input.confirmReveal === true };
    if (!cur) {
      if (view !== "note" && view !== "analysis" && !tagSource && !all && !metricIds?.length) throw new Unusable("Name at least one Metric.");
      return placeWidget(creator, d.id, { type: "spec", template: view, metricIds: metricIds ?? [], settings: settings as WidgetSettings, ...(input.title ? { title: input.title } : {}) }, undefined, confirm);
    }
    await updateWidget(creator, cur.id, {
      ...(view !== cur.template ? { template: view } : {}),
      ...(input.settings || design || view !== cur.template ? { settings: settings as WidgetSettings } : {}),
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(metricIds ? { metricIds } : {}),
      // A new question brings its own Metrics; the list on the widget follows it.
      ...(recipe ? { metricIds: recipeMetricIds(recipe) } : {}),
    }, confirm);
    return cur.id;
  });
  const creator = creatorOf(actor);
  const w = await seenWidget(creator, Number(dashboardId), widgetId);
  return read(creator, w, (await seenMetrics(creator)).byId);
}
