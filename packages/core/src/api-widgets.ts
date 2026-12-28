// A Widget's settings for programs (spec 0142; GLOSSARY: Widget, Note Widget, Finding, View Design, View Link,
// Access Key). Reads and writes the settings that hold no Metric ids, so a Widget built in one Ziffr can be set up the
// same way in another. Every write goes through the functions the screen uses (placeWidget, updateWidget), so the
// same checks apply, and records a Version of the dashboard. An assistant does not write words onto a dashboard that
// is shown outside (a View Link, automatic Snapshots, a mailed Snapshot).
import { assertScope, creatorOf, type Actor, type KeyActor } from "./actor";
import { asKey, idsFor, KEY_VIEWS, seenMetrics, Unusable, visible, widgetOn } from "./api-dashboards";
import { placeWidget, updateWidget } from "./dashboards";
import { db } from "./db";
import { widgetForReader } from "./section-rules";
import { listViewDesigns } from "./view-designs";
import { widgetMetricIds } from "./widget-metrics";
import { workspaceToday } from "./workspace-clock";
import { TEMPLATES } from "./widget-templates";
import type { TemplateId, Widget, WidgetSettings } from "./types";

/** Views this writes: what a key may place otherwise, and Note, story and View Design widgets. */
export const SETTINGS_VIEWS: TemplateId[] = [...KEY_VIEWS.filter((v) => v !== "section"), "note", "story", "design"];

type Kind = "text" | "flag" | "count" | "choice";
/** The settings that travel: none of them names a Metric by id or holds a drawing. */
const KEYS: Record<string, Kind> = {
  window: "count", rows: "count", showTarget: "flag", showForecast: "flag", showNotes: "flag", slope: "flag", fullPeriods: "flag", noteHighlight: "flag", compareTarget: "flag",
  display: "choice", scaleAs: "choice", numberLook: "choice", period: "choice", compare: "choice",
  highlight: "text", kicker: "text", headline: "text", subline: "text", footnote: "text", source: "text", note: "text",
};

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
      : typeof v === "string" && v.length <= (kind === "choice" ? 40 : k === "note" ? 4000 : 500);
    if (!ok) throw new Unusable(`The setting “${k}” has a value it cannot take.`);
  }
  return sent;
}

/** Whether what is written on this dashboard reaches people outside Ziffr. */
async function shownOutside(ws: string, dashboardId: number): Promise<boolean> {
  // A day of margin: a link is counted as live a little longer rather than too short.
  const today = await workspaceToday(ws, new Date(Date.now() - 86400000));
  const [links, board, mail] = await Promise.all([
    db().from("view_links").select("id", { count: "exact", head: true }).eq("object_type", "dashboard").eq("object_id", dashboardId).is("revoked_at", null).gte("expires_at", today),
    db().from("dashboards").select("snapshot_every").eq("id", dashboardId).eq("workspace_id", ws).maybeSingle(),
    db().from("deliveries").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("snapshot_dashboard_id", dashboardId),
  ]);
  if (links.error || board.error || mail.error) throw new Error("The dashboard could not be checked.");
  return Boolean(links.count || board.data?.snapshot_every || mail.count);
}

/** Whether the call is an assistant's: said to be one, or a key that is not a program's (an unreadable row counts). */
async function isAssistants(actor: KeyActor, assistant: boolean | undefined): Promise<boolean> {
  const { data } = await db().from("access_keys").select("kind").eq("id", Number(actor.key.id)).eq("workspace_id", actor.workspaceId).maybeSingle();
  return Boolean(assistant) || data?.kind !== "program";
}

const read = (w: Widget): ApiWidgetSettings => {
  const all = (w.settings ?? {}) as Record<string, unknown>;
  const design = (w.settings?.design?.body as { name?: string } | undefined)?.name;
  return {
    id: w.id, view: w.template, title: w.title, ...(design ? { design } : {}),
    settings: Object.fromEntries(Object.entries(all).filter(([k, v]) => Object.hasOwn(KEYS, k) && v !== undefined && v !== null)),
    leftOut: Object.keys(all).filter((k) => !Object.hasOwn(KEYS, k) && k !== "design" && all[k] !== null && all[k] !== undefined),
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
  return read(await seenWidget(creator, d.id, Number(widgetId)));
}

/** Adds a Widget with its settings, or changes one (`widget`), on a dashboard the creator may change (scope dashboards:write). */
export async function saveWidgetSettingsWithKey(actor: KeyActor, dashboardId: number, input: WidgetSettingsInput, call: { assistant?: boolean } = {}): Promise<ApiWidgetSettings> {
  const widgetId = await asKey(actor, async (creator) => {
    const d = await visible(creator, Number(dashboardId));
    const cur = input.widget !== undefined ? await seenWidget(creator, d.id, Number(input.widget)) : null;
    const view = (input.view ?? cur?.template ?? "number") as TemplateId;
    if (!SETTINGS_VIEWS.includes(view) || (cur && !SETTINGS_VIEWS.includes(cur.template))) throw new Unusable(`A key may set these views: ${SETTINGS_VIEWS.join(", ")}. Others are changed in Ziffr.`);
    const sent = checked(input.settings ?? {});
    // A View Design carries words of its own, so placing or changing one counts as writing them.
    const words = input.design !== undefined || (view === "design" && cur?.template !== "design") || Boolean(input.title) || Object.entries(sent).some(([k, v]) => KEYS[k] === "text" && v);
    if (words && (await isAssistants(actor, call.assistant)) && (await shownOutside(creator.workspaceId, d.id))) {
      throw new Unusable("This dashboard is shown outside Ziffr (a View Link or Snapshots), so an assistant does not write words on it. Write them in Ziffr.");
    }
    let design: WidgetSettings["design"];
    if (input.design !== undefined) {
      if (view !== "design") throw new Unusable("“design” is only for the view “design”.");
      const found = (await listViewDesigns(creator)).find((v) => v.name.toLowerCase() === input.design!.toLowerCase());
      if (!found) throw new Unusable("No View Design of that name; see GET /view-designs.");
      design = { id: found.id, body: found.body };
    }
    if (view === "design" && !design && !cur?.settings?.design) throw new Unusable("Name the View Design in “design”.");
    const settings = { ...(cur && cur.template === view ? cur.settings : TEMPLATES[view].settings), ...sent, ...(design ? { design } : {}) } as Record<string, unknown>;
    for (const k of Object.keys(settings)) if (settings[k] === null) delete settings[k];
    const { bySlug } = await seenMetrics(creator);
    const metricIds = input.metrics !== undefined ? idsFor(bySlug, input.metrics) : undefined;
    const confirm = { confirmReveal: input.confirmReveal === true };
    if (!cur) {
      if (view !== "note" && !metricIds?.length) throw new Unusable("Name at least one Metric.");
      return placeWidget(creator, d.id, { type: "spec", template: view, metricIds: metricIds ?? [], settings: settings as WidgetSettings, ...(input.title ? { title: input.title } : {}) }, undefined, confirm);
    }
    await updateWidget(creator, cur.id, {
      ...(view !== cur.template ? { template: view } : {}),
      ...(input.settings || design || view !== cur.template ? { settings: settings as WidgetSettings } : {}),
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(metricIds ? { metricIds } : {}),
    }, confirm);
    return cur.id;
  });
  const creator = creatorOf(actor);
  return read(await seenWidget(creator, Number(dashboardId), widgetId));
}
