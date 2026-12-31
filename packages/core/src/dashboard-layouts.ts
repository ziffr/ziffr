// What a Dashboards list card draws besides the name (GLOSSARY: Dashboard, Widget): for each dashboard the person may
// open, the number of its widgets and the wireframe blocks of their places. One extra read for the whole list.
import { provisionalFor } from "./access";
import type { Actor } from "./actor";
import { db } from "./db";
import { switchableDashboards } from "./home";
import type { DashboardAccess } from "./access";
import { allRows } from "./workspace-data";
import { thumbnailBlocks, type ThumbBlock } from "./dashboard-thumbnail-geometry";

/** The wireframe and widget count of one dashboard; geometry and kinds only, never a title, a value or a Metric. Where it
 * shows a Provisional value the person sees, also that value's latest as-of day. */
export type DashboardLayout = { widgetCount: number; blocks: ThumbBlock[]; provisionalAsOf?: string };

/** The layouts of these dashboards, for the ones the actor may open only (a dashboard that is not theirs to open is
 * left out and nothing about it is read). `known` is the actor's own `switchableDashboards`, when the caller has it. */
export async function dashboardLayouts(actor: Actor, ids: number[], known?: DashboardAccess[]): Promise<Map<number, DashboardLayout>> {
  const openable = new Set((known ?? (await switchableDashboards(actor))).map((d) => d.id));
  const wanted = [...new Set(ids.filter((id) => Number.isInteger(id) && openable.has(id)))];
  const result = new Map<number, DashboardLayout>();
  if (!wanted.length) return result;
  // One read for all of them, page by page: above 1,000 widgets a dropped row would change a card.
  const rows = await allRows<{ dashboard_id: number; template: string; x: number; y: number; w: number; h: number; metric_ids: number[] | null }>((from, to) =>
    db().from("widgets").select("dashboard_id, template, x, y, w, h, metric_ids").eq("workspace_id", actor.workspaceId).in("dashboard_id", wanted).order("id").range(from, to));
  const by = new Map<number, typeof rows>();
  for (const r of rows) { const list = by.get(r.dashboard_id); if (list) list.push(r); else by.set(r.dashboard_id, [r]); }
  // Which of these dashboards shows a Provisional value (spec 0149), only of Metrics the person sees.
  const early = await provisionalFor(actor, rows.flatMap((r) => r.metric_ids ?? []));
  for (const id of wanted) {
    const w = by.get(id) ?? [];
    const asOf = w.flatMap((x) => (x.metric_ids ?? []).flatMap((m) => early[m]?.asOf ?? [])).sort().at(-1);
    result.set(id, { widgetCount: w.filter((x) => x.template !== "section").length, blocks: thumbnailBlocks(w), ...(asOf ? { provisionalAsOf: asOf } : {}) });
  }
  return result;
}
