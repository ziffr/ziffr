// The list of Offered Metrics a picker shows (GLOSSARY: Offered Metric, Offer, Widget, Slot; spec 0100 decision 5): the Metrics other
// Workspaces of the Organisation have offered to the actor's Workspace, for a person who may place them.
//
// Who gets a list: a non-Guest member of the target Workspace, never an Access Key, and, where a Dashboard is named, only its owner
// and Editors (the same check that placing uses). Everyone else gets `null`: not an empty list, so nothing tells a person that
// Offers exist for them. Whether each Offer is served now is decided by the one reader, `readOfferedMetrics` as `member`: the
// list is whatever that reader returns, so a withdrawn Offer, a target that stopped accepting, an archived Metric or a Metric
// whose maker no longer stands behind it is simply not there.
//
// What leaves: only the id (the Metric's id in its source, which placing needs), the name, the unit, the period and the source
// Workspace's name, and two numbers for the limit. No value, no slug, no Owner, no description, no Workspace id.
import { can, type Actor } from "./actor";
import { offersAreOn } from "./accepts-offers";
import { dashboardRole } from "./dashboards";
import { db } from "./db";
import { MAX_OFFERED_PER_DASHBOARD } from "./offered-limits";
import { notOwn } from "./offered-dashboards";
import { MAX_OFFERED_METRICS, readOfferedMetrics } from "./offered-metrics";
import type { Period } from "./types";
import { widgetMetricIds } from "./widget-metrics";

/** One Offered Metric as a picker lists it. */
export type OfferedChoice = { id: number; name: string; unit: string; period: Period };
/** The Offered Metrics of one source Workspace, under its name ("From Alder"). */
export type OfferedGroup = { source: string; metrics: OfferedChoice[] };
/** What a picker shows: the groups, how many distinct Offered Metrics the Dashboard already holds, and the most it may hold. */
export type OfferedPick = { groups: OfferedGroup[]; used: number; limit: number };

const READ_FAILED = "Offered Metrics could not be read. Try again in a moment.";

/** The Offered Metrics the actor may place, grouped by the source Workspace's name; `null` when the actor may place none (a Guest,
 * a key, a person who may not edit the named Dashboard, Offers switched off) and `{ groups: [] }` when there are simply none. Name a
 * `dashboardId` to count what that Dashboard holds and to require edit rights on it; leave it out where something new is made (a
 * Deck from a template, a Widget Template used on a new Dashboard). */
export async function listOfferedForPicker(actor: Actor, where: { dashboardId?: number } = {}): Promise<OfferedPick | null> {
  if (!(await offersAreOn())) return null;
  if (actor.key !== undefined || actor.role === "guest" || !can(actor, "create")) return null;
  let held: number[] = [];
  if (where.dashboardId !== undefined) {
    if (!Number.isSafeInteger(where.dashboardId)) return null;
    const role = await dashboardRole(actor, where.dashboardId);
    if (role !== "owner" && role !== "editor") return null;
    const { data, error } = await db().from("widgets").select("metric_ids, settings").eq("dashboard_id", where.dashboardId).eq("workspace_id", actor.workspaceId);
    if (error) throw new Error(READ_FAILED);
    held = await notOwn(actor.workspaceId, (data ?? []).flatMap((w) => widgetMetricIds(Array.isArray(w.metric_ids) ? (w.metric_ids as number[]) : [], w.settings ?? undefined)));
  }
  const offers = await db().from("offers").select("metric_id").eq("target_workspace_id", actor.workspaceId).is("withdrawn_at", null).order("created_at", { ascending: false }).limit(MAX_OFFERED_METRICS);
  if (offers.error) throw new Error(READ_FAILED);
  const ids = [...new Set((offers.data ?? []).map((o) => o.metric_id as number))];
  const read = ids.length ? await readOfferedMetrics(actor, ids, "member") : {};
  const bySource = new Map<string, OfferedChoice[]>();
  for (const id of ids) {
    const o = read[id];
    if (!o) continue;
    bySource.set(o.source_workspace_name, [...(bySource.get(o.source_workspace_name) ?? []), { id: o.id, name: o.name, unit: o.unit, period: o.period }]);
  }
  const groups = [...bySource].map(([source, metrics]) => ({ source, metrics: metrics.sort((a, b) => a.name.localeCompare(b.name)) })).sort((a, b) => a.source.localeCompare(b.source));
  return { groups, used: new Set(held).size, limit: MAX_OFFERED_PER_DASHBOARD };
}
