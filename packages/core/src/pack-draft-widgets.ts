// The widgets of a Pack Draft (spec 0073, ticket 6; GLOSSARY: Pack Draft, Widget Template): which widgets of the
// actor's dashboards, and which Widget Templates the team saved, step 1 may take, and each as the template a Pack is
// made from. Every function takes the Actor first.
// Visibility: the sight of taking a dashboard. A widget comes only from a dashboard the actor may change, never a
// story, and only when they see every Metric it names; a widget that shows all Metrics with a Tag is not offered, so no
// Tag enters a Pack this way. A saved Widget Template comes only from the actor's Workspace, one the team made (not one
// a Pack installed), and only when they see every Metric it was made with. A browser sends ids; what goes into the
// draft is built here from what is stored.
import { TEMPLATE_VIEWS } from "@ziffr/pack/kinds";
import { Forbidden, type Actor } from "./actor";
import { db } from "./db";
import type { PackTemplateRow, PackWidgetBody } from "./pack-export";
import { openRows } from "./sealed-columns";
import { offeredIdsOf, packSafeTemplates } from "./template-offered";
import { fitsWidgetTemplate, widgetAsTemplate } from "./templates";
import type { Metric, Slot, Widget } from "./types";
import { widgetMetricIds } from "./widget-metrics";
import { TEMPLATES } from "./widget-templates";

/** Where a widget of a Pack Draft was taken from, as `taken_from` names it. */
export type PackWidgetSource = "widget" | "saved-widget";

type Listed = { id: number; name: string; detail: string };
type Placed = Pick<Widget, "id" | "template" | "metric_ids" | "settings" | "title"> & { dashboard_id: number };

/** What a widget is called: its own title, else the Metrics it shows, else its view. A title with a Placeholder in it
 * says little in a list, so it counts as none. */
function nameOf(w: Pick<Widget, "template" | "metric_ids" | "settings" | "title">, seen: ReadonlyMap<number, Metric>): string {
  const title = w.title?.trim();
  if (title && !title.includes("{")) return title.slice(0, 80);
  const shown = widgetMetricIds(w.metric_ids, w.settings).map((id) => seen.get(id)?.name).filter(Boolean).join(", ");
  return (shown || TEMPLATES[w.template].label).slice(0, 80);
}

/** The widgets of these dashboards that may be taken, by name. The caller passes only dashboards the actor may change. */
export async function draftWidgetOptions(actor: Actor, dashboards: { id: number; name: string }[], rows: Record<string, unknown>[], seen: ReadonlyMap<number, Metric>): Promise<Listed[]> {
  const names = new Map(dashboards.map((d) => [d.id, d.name]));
  const widgets = (await openRows("widgets", actor.workspaceId, rows)) as unknown as Placed[];
  return widgets
    .filter((w) => names.has(Number(w.dashboard_id)) && fitsWidgetTemplate(w) && widgetMetricIds(w.metric_ids ?? [], w.settings).every((id) => seen.has(id)))
    .map((w) => ({ id: Number(w.id), name: nameOf(w, seen), detail: `${TEMPLATES[w.template].label} on ${names.get(Number(w.dashboard_id))}` }));
}

type Saved = { id: number; name: string; description: string; view: string; slots: Slot[]; body: Omit<PackWidgetBody, "view" | "w" | "h">; w: number; h: number };

/** The Widget Templates of the actor's Workspace a draft may take. */
export async function savedWidgetTemplates(actor: Actor, seen: ReadonlyMap<number, Metric>): Promise<Saved[]> {
  const { data, error } = await db().from("team_templates").select("id, name, description, view, slots, body, w, h").eq("workspace_id", actor.workspaceId).eq("kind", "widget").is("pack_install_id", null);
  if (error) throw error;
  // A template made from an Offered Metric goes to a Pack only while its Offers still reach beyond the members (asked again here, not taken from the save).
  const safe = await packSafeTemplates(actor, (data ?? []) as Saved[]);
  return safe.filter((t) => (TEMPLATE_VIEWS as readonly string[]).includes(t.view) && t.slots.length > 0 && t.slots.every((s) => (s.exampleIds ?? []).every((id) => seen.has(id))));
}

/** One widget as a row a Pack is made from, with what it cannot keep and the ids of the Offers it was made from (kept on the server only, never in the file).
 * Forbidden for one the actor may not take. */
export async function draftWidgetRow(actor: Actor, source: PackWidgetSource, id: number, seen: ReadonlyMap<number, Metric>): Promise<{ row: Omit<PackTemplateRow, "pack_key">; notices: string[]; offered: number[] }> {
  if (source === "saved-widget") {
    const t = (await savedWidgetTemplates(actor, seen)).find((x) => Number(x.id) === id);
    if (!t) throw new Forbidden();
    return { row: { id, kind: "widget", source, name: t.name, description: t.description ?? "", slots: t.slots, body: { ...t.body, view: t.view, w: t.w, h: t.h } }, notices: [], offered: offeredIdsOf(t.body) ?? [] };
  }
  const t = await widgetAsTemplate(actor, id);
  return { row: { id, kind: "widget", source, name: nameOf(t.widget, seen), description: "", slots: t.slots, body: t.body }, notices: t.notices, offered: t.offered };
}
