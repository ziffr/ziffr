// A Widget's settings for programs (spec 0142; GLOSSARY: Widget, Note Widget, Finding, View Design, View Link,
// Access Key). Reads and writes the settings that hold no Metric ids, and a pinned analysis's question with slugs in
// their place, so a Widget built in one Ziffr can be set up the same way in another. Every write goes through the functions the screen uses (placeWidget, updateWidget), so the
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
import { TEMPLATES } from "./widget-templates";
import type { TemplateId, Widget, WidgetSettings } from "./types";

/** Views this writes: what a key may place otherwise, and Note, story, View Design and pinned analysis widgets. */
export const SETTINGS_VIEWS: TemplateId[] = [...KEY_VIEWS.filter((v) => v !== "section"), "note", "story", "design", "analysis"];

type Kind = "text" | "flag" | "count" | "choice" | "period" | "compare";
/** The settings that travel: none of them names a Metric by id or holds a drawing. */
const KEYS: Record<string, Kind> = {
  window: "count", rows: "count", showTarget: "flag", showForecast: "flag", fullPeriods: "flag", noteHighlight: "flag", compareTarget: "flag",
  display: "choice", scaleAs: "choice", numberLook: "choice", showNotes: "choice", slope: "choice", period: "period", compare: "compare",
  highlight: "text", kicker: "text", headline: "text", subline: "text", footnote: "text", source: "text", note: "text",
};

/** The words each choice takes, as the views read them. */
const CHOICES: Record<string, (v: string) => boolean> = {
  display: isDisplayPeriod,
  scaleAs: (v) => v === "bar" || v === "gauge",
  numberLook: (v) => v === "calm",
  showNotes: (v) => v === "chart" || v === "off",
  slope: (v) => (SLOPE_CHOICES as readonly string[]).includes(v),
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

const read = (w: Widget, byId: Map<number, { slug: string }>): ApiWidgetSettings => {
  const analysis = question(w, byId);
  const all = (w.settings ?? {}) as Record<string, unknown>;
  const design = (w.settings?.design?.body as { name?: string } | undefined)?.name;
  return {
    id: w.id, view: w.template, title: w.title, ...(design ? { design } : {}),
    settings: { ...Object.fromEntries(Object.entries(all).filter(([k, v]) => Object.hasOwn(KEYS, k) && v !== undefined && v !== null)), ...(analysis ? { analysis } : {}) },
    leftOut: Object.keys(all).filter((k) => !Object.hasOwn(KEYS, k) && k !== "design" && !(analysis && k === "analysis") && all[k] !== null && all[k] !== undefined),
  };
};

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
  return read(w, (await seenMetrics(creator)).byId);
}

/** Adds a Widget with its settings, or changes one (`widget`), on a dashboard the creator may change (scope dashboards:write). */
export async function saveWidgetSettingsWithKey(actor: KeyActor, dashboardId: number, input: WidgetSettingsInput, call: { assistant?: boolean } = {}): Promise<ApiWidgetSettings> {
  const widgetId = await asKey(actor, async (creator) => {
    const d = await visible(creator, Number(dashboardId));
    const cur = input.widget !== undefined ? await seenWidget(creator, d.id, Number(input.widget)) : null;
    const view = (input.view ?? cur?.template ?? "number") as TemplateId;
    if (!SETTINGS_VIEWS.includes(view) || (cur && !SETTINGS_VIEWS.includes(cur.template))) throw new Unusable(`A key may set these views: ${SETTINGS_VIEWS.join(", ")}. Others are changed in Ziffr.`);
    const { analysis: asked, ...plain } = input.settings ?? {};
    const sent = checked(plain);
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
    const words = input.design !== undefined || (view === "design" && cur?.template !== "design") || Boolean(input.title) || Object.entries(sent).some(([k, v]) => KEYS[k] === "text" && v);
    await assertMayWriteWords(actor, d.id, words, call);
    let design: WidgetSettings["design"];
    if (input.design !== undefined) {
      if (view !== "design") throw new Unusable("“design” is only for the view “design”.");
      const found = (await listViewDesigns(creator)).find((v) => v.name.toLowerCase() === input.design!.toLowerCase());
      if (!found) throw new Unusable("No View Design of that name; see GET /view-designs.");
      design = { id: found.id, body: found.body };
    }
    if (view === "design" && !design && !cur?.settings?.design) throw new Unusable("Name the View Design in “design”.");
    const settings = { ...(cur && cur.template === view ? cur.settings : TEMPLATES[view].settings), ...sent, ...(design ? { design } : {}), ...(recipe ? { analysis: recipe } : {}) } as Record<string, unknown>;
    for (const k of Object.keys(settings)) if (settings[k] === null) delete settings[k];
    const { bySlug } = await seenMetrics(creator);
    const metricIds = input.metrics !== undefined ? idsFor(bySlug, input.metrics) : undefined;
    const confirm = { confirmReveal: input.confirmReveal === true };
    if (!cur) {
      if (view !== "note" && view !== "analysis" && !metricIds?.length) throw new Unusable("Name at least one Metric.");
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
  return read(w, (await seenMetrics(creator)).byId);
}
