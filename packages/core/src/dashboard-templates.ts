// Dashboard Templates (spec 0014, GLOSSARY: Dashboard Template, Slot): listing them and making a dashboard from one.
// Every function takes the Actor first. A dashboard made from a template is the actor's own, independent copy, and
// every Metric that fills a Slot must be one the actor sees. Saving a dashboard as a template is in templates.ts.
import { TEMPLATES } from "./widget-templates";
import { missingQuestion, questionsOfWidget } from "./analyses-design";
import { analysesPlanOf } from "./analyses-plan";
import { keptTemplateSettings } from "./dashboards";
import { assertNoRatingOnWidget } from "./rating-widget-guard";
import { listable } from "./hidden-filter";
import { inUse } from "./metric-row";
import { assertSettingsDesigns } from "./widget-designs";
import { isVarianceColumns } from "./variance-table";
import { isThenNowKey } from "./goals-then-now-rollup";
import { db } from "./db";
import { fontSet } from "./font-sets";
import { insertSealed } from "./sealed-columns";
import { assertCan, can, Forbidden, type Actor } from "./actor";
import { visibleMetricIds } from "./access";
import { BUILT_IN_DASHBOARD_TEMPLATES } from "./built-in-dashboard-templates";
import { createDashboard, visitorTemplateWidgets } from "./dashboards";
import { assertSeesMetrics } from "./sharing";
import { fillsComplete, fromDashboardTemplate, tagFillable } from "./team-templates";
import { tagSourceId } from "./tag-source";
import { tagSight, visibleTags } from "./tag-sight";
import { recordVersion } from "./versions";
import { widgetMetricIds } from "./widget-metrics";
import { getMetrics } from "./workspace-data";
import type { DashboardTemplate, Metric } from "./types";

/** A Dashboard Template as a person picks one. Its body holds Slot numbers, never Metrics, so its Preview can be
 * drawn in the browser with Sample Data (spec 0014, #191). */
export type DashboardTemplateSummary = Pick<DashboardTemplate, "id" | "owner_id" | "name" | "description" | "slots" | "body"> & { widgets: number; tagFillable: boolean[] };

/** A template by id: a built-in one by its text id, a team one by number, only of the actor's workspace. */
export async function dashboardTemplate(actor: Pick<Actor, "workspaceId" | "role">, id: number | string): Promise<DashboardTemplate | null> {
  if (typeof id === "string" && !/^\d+$/.test(id)) return BUILT_IN_DASHBOARD_TEMPLATES.find((t) => t.id === id) ?? null;
  const n = Number(id);
  // A Guest gets the built-in templates only, never one of the team's by id (rule 3).
  if (!Number.isInteger(n) || actor.role === "guest") return null;
  const { data } = await db().from("team_templates").select("id, owner_id, kind, name, description, slots, body").eq("id", n).eq("workspace_id", actor.workspaceId).eq("kind", "dashboard").maybeSingle();
  return (data as DashboardTemplate | null) ?? null;
}

/** The built-in Dashboard Templates and the team's own. A Slot's suggested Metrics are cut to the ones this person
 * sees: a template is seen by the whole team, its original Metrics are not (rule 3). */
export async function listDashboardTemplates(actor: Pick<Actor, "workspaceId" | "personId"> & Pick<Actor, "role">, visible?: ReadonlySet<number>): Promise<DashboardTemplateSummary[]> {
  // A Guest creates nothing: the built-in templates only, never the team's (rule 3).
  const { data } = actor.role === "guest" ? { data: [] } : await db().from("team_templates").select("id, owner_id, kind, name, description, slots, body").eq("workspace_id", actor.workspaceId).eq("kind", "dashboard").order("name");
  // A page that already decided what the person sees passes it, so visibility is not worked out twice.
  const seen = visible ?? await visibleMetricIds(actor.workspaceId, actor.personId, await getMetrics(actor.workspaceId));
  return [...BUILT_IN_DASHBOARD_TEMPLATES, ...((data ?? []) as DashboardTemplate[])].map((t) => ({
    id: t.id, owner_id: t.owner_id, name: t.name, description: t.description,
    slots: t.slots.map((s) => ({ label: s.label, multiple: s.multiple, exampleIds: (s.exampleIds ?? []).filter((id) => seen.has(id)) })),
    // The picker draws the widgets only, so no more than they go to the browser (rule 3).
    body: { widgets: t.body.widgets }, widgets: t.body.widgets.length,
    // Slots a Tag may fill instead of ticked Metrics (spec 0038).
    tagFillable: tagFillable(t.slots, t.body),
  }));
}

/** What the "new dashboard" dialog offers: the templates, and the Metrics this person may fill Slots with (id and
 * name only). Nothing for a Guest, who creates nothing. */
export async function dashboardTemplateChoices(actor: Actor): Promise<{ templates: DashboardTemplateSummary[]; metrics: { id: number; name: string }[]; tags: { id: string; name: string }[] }> {
  if (!can(actor, "create")) return { templates: [], metrics: [], tags: [] };
  const { seen, choices, metrics } = await metricChoices(actor);
  // The Metrics and the ones the person sees are read once and handed to the Tag sight, which would read them again.
  const [templates, sight] = await Promise.all([listDashboardTemplates(actor, seen), tagSight(actor, { metrics, seen })]);
  return { templates, metrics: choices, tags: sight.tags.map((t) => ({ id: t.id, name: t.name })) };
}

/** The Tags a person chose for Slots, checked: each for a Slot a Tag may fill and a Tag the person sees; Forbidden otherwise. */
async function checkedTagFills(actor: Actor, t: DashboardTemplate | null, sent: unknown): Promise<(string | null)[]> {
  if (!t || !Array.isArray(sent) || !sent.some(Boolean)) return [];
  const fillable = tagFillable(t.slots, t.body);
  const seen = new Set((await visibleTags(actor)).map((x) => x.id));
  return t.slots.map((_, i) => {
    const id = sent[i];
    if (id === null || id === undefined || id === "") return null;
    const clean = tagSourceId({ tagSource: { id: String(id) } });
    if (!clean || !fillable[i] || !seen.has(clean)) throw new Forbidden();
    return clean;
  });
}

/** The Metrics a person may fill a template's Slots with, by id and name only, and the ids they see. */
export async function metricChoices(actor: Pick<Actor, "workspaceId" | "personId">): Promise<{ seen: ReadonlySet<number>; choices: { id: number; name: string }[]; metrics: Metric[] }> {
  const metrics = await getMetrics(actor.workspaceId);
  const seen = await visibleMetricIds(actor.workspaceId, actor.personId, metrics);
  // Archived Metrics fill no Slot (GLOSSARY: Archived Metric).
  return { metrics, seen, choices: listable(inUse(metrics)).filter((m) => seen.has(m.id) && m.kind !== "rating").map((m) => ({ id: m.id, name: m.name })) };
}

/** Makes a dashboard owned by the actor from a Dashboard Template, with one list of Metrics per Slot. Every Slot must
 * be filled and every Metric seen by the actor; Guests create nothing. One Version names the template. */
export async function createDashboardFromTemplate(actor: Actor, input: { template: number | string; name: string; fills: number[][]; tagFills?: (string | null)[] }, leftOut: string[] = []): Promise<number> {
  assertCan(actor, "create");
  const t = await dashboardTemplate(actor, input.template);
  if (!t) throw new Forbidden();
  // A Slot may be filled by choosing a Tag, which makes a Tag widget (spec 0038): only for a Slot such widgets can use, and
  // only a Tag the actor sees, so a word nobody told them is no more a Tag than one that does not exist.
  const tagFills = await checkedTagFills(actor, t, input.tagFills);
  return createDashboardFromBody(actor, t, input.name, input.fills, `Made from the template “${t.name}”`, tagFills, leftOut);
}

/** Makes a dashboard from a template's Slots and body that is not stored (a Workspace Export's dashboard): the same
 * checks as a stored template, so every Slot is filled and every Metric is one the actor sees. */
export async function createDashboardFromBody(actor: Actor, t: Pick<DashboardTemplate, "name" | "slots" | "body">, name: string, fillsIn: unknown, message: string, tagFills?: Parameters<typeof fillsComplete>[2],
  /** Filled with the names of the widgets left out because the plan lacks their Analysis question. */ leftOut: string[] = []): Promise<number> {
  assertCan(actor, "create");
  const fills = Array.isArray(fillsIn) ? fillsIn.map((f) => (Array.isArray(f) ? f.map(Number).filter(Number.isInteger).slice(0, 50) : [])) : [];
  if (!fillsComplete(t.slots, fills, tagFills)) throw new Forbidden();
  const widgets = await visitorTemplateWidgets(actor, fromDashboardTemplate(t.body, fills.slice(0, t.slots.length), tagFills));
  // A template keeps its widgets' View Designs: checked again as they become widgets (spec 0024).
  for (const w of widgets) assertSettingsDesigns(w.settings);
  // A file may repeat a column, which the widget form never does: refused as there.
  for (const w of widgets) if (w.settings?.varianceColumns !== undefined && !isVarianceColumns(w.settings.varianceColumns)) throw new Error("A Variance table shows the Target, the variance and the period before, each once.");
  // The key of a Scale, as the widget form takes it; a file may hold anything else.
  for (const w of widgets) if (w.settings?.thenNowScale !== undefined && !isThenNowKey(w.settings.thenNowScale)) throw new Error("A Then and now names a Scale by its key.");
  const drawn = widgets.flatMap((w) => widgetMetricIds(w.metric_ids, w.settings));
  await assertSeesMetrics(actor, drawn);
  // Made from a template, a Pack, an import or the API: a Rating fills no Slot until the Goal tile exists.
  // Each widget by its own kind: a Slot takes no Rating, and a Goal tile (which a template never keeps) takes exactly one.
  for (const w of widgets) await assertNoRatingOnWidget(actor.workspaceId, widgetMetricIds(w.metric_ids, w.settings), [], w.template);
  // A widget that asks a question the plan lacks is left out and named (spec 0116); "Show forecast" goes off and the plain line stays.
  // A Forecast or Correlation widget that is made keeps its dated result, as one dropped by hand does.
  const plan = await analysesPlanOf(actor.workspaceId);
  const placing: typeof widgets = [];
  for (const w of widgets) {
    const from = missingQuestion(["forecast"], plan) && w.settings?.showForecast ? { ...w.settings, showForecast: false } : (w.settings ?? {});
    if (w.template !== "analysis" && missingQuestion(questionsOfWidget(w.template, from), plan)) {
      leftOut.push(w.title ?? TEMPLATES[w.template]?.label ?? w.template);
      continue;
    }
    placing.push({ ...w, settings: w.template === "analysis" ? from : await keptTemplateSettings(actor, w.template, w.metric_ids ?? [], from) });
  }
  const id = await createDashboard(actor, String(name ?? "").trim() || t.name);
  // The template's Font Set, kept only when it is listed. It goes on before the widgets and the first Version.
  const fonts = fontSet(t.body.fontSet)?.key;
  if (fonts) {
    const { error } = await db().from("dashboards").update({ font_set: fonts }).eq("id", id).eq("workspace_id", actor.workspaceId);
    if (error) {
      await db().from("dashboards").delete().eq("id", id).eq("workspace_id", actor.workspaceId);
      throw new Error("The dashboard could not be made from the template.");
    }
  }
  if (placing.length) {
    try {
      const placed = await insertSealed("widgets", actor.workspaceId, placing.map((w) => ({ ...w, owner_id: actor.personId, dashboard_id: id, saved: false })));
      if (placed.length !== placing.length) throw new Error("The dashboard could not be made from the template.");
    } catch (e) {
      // The dashboard was made a moment ago: without its widgets it goes again, rather than staying behind empty.
      await db().from("dashboards").delete().eq("id", id).eq("workspace_id", actor.workspaceId);
      throw e;
    }
  }
  await recordVersion("dashboard", id, actor.personId, { message: leftOut.length ? `${message}. ${leftOut.length} widget${leftOut.length === 1 ? "" : "s"} left out, not in your plan` : message });
  return id;
}
