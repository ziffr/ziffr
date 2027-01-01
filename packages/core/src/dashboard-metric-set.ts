// The Metric Set of a Dashboard (GLOSSARY: Metric Set, Dashboard, Widget; issue #2845): the Metrics new widgets of many
// Metrics start from, and one step that adds a Metric to every such widget. Every function takes the Actor first and is
// for the Dashboard's owner and Editors alone.
// Security: the set grants no sight. What is read is limited to this Workspace's Metrics the person may see now (no Offered
// Metrics); a hidden one is left out, neither named nor counted. A Widget keeps a list of its own and is
// changed only through `updateWidget`, with the same checks as a change made by hand.
import { visibleMetricIds } from "./access";
import { Forbidden, Refused, type Actor } from "./actor";
import { assertCanEditDashboard, updateWidget } from "./dashboards";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { MOST_PEERS } from "./peer-standing-peers";
import { readRecipe, STANDING_ENTRY } from "./pinned-analysis";
import { assertRevealConfirmed } from "./reveal-consent";
import { openRows } from "./sealed-columns";
import { suggestPeers } from "./standing-suggestion";
import { tagSourceId } from "./tag-source";
import type { Metric, Widget } from "./types";
import { takesTagSource } from "./widget-templates";
import { getMetrics } from "./workspace-data";

/** How many Metrics of a Metric Set one person may choose. Entries hidden from them do not count. */
export const MAX_METRIC_SET = 50;
/** The longest list taken from a browser: more than a Workspace Export holds of Metrics. */
const MOST_SENT = 10_000;

/** One Metric of a set, as an editor may see it. `calculated`: it is worked out from others in the set, such as a total. */
export type MetricSetEntry = { id: number; name: string; calculated: boolean };

/** A Dashboard's Metric Set as one editor sees it. */
export type MetricSet = { metrics: MetricSetEntry[] };

const isId = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;

/** The ids the set stores, in order. A failed read throws: a save must not take it for an empty set. */
async function stored(actor: Actor, dashboardId: number): Promise<number[]> {
  const { data, error } = await db().from("dashboard_metrics").select("metric_id").eq("workspace_id", actor.workspaceId).eq("dashboard_id", dashboardId).order("position");
  if (error) throw new Error("The Metric Set could not be read.");
  return (data ?? []).map((r) => r.metric_id as number);
}

/** The Workspace's Metrics this person sees, by id. */
async function seen(actor: Actor): Promise<Map<number, Metric>> {
  const all = await getMetrics(actor.workspaceId);
  const visible = await visibleMetricIds(actor.workspaceId, actor.personId, all);
  return new Map(all.filter((m) => visible.has(m.id)).map((m) => [m.id, m]));
}

/** The Dashboard's Metric Set, for its owner and Editors. */
export async function metricSet(actor: Actor, dashboardId: number): Promise<MetricSet> {
  await assertCanEditDashboard(actor, dashboardId);
  const ids = await stored(actor, dashboardId);
  if (!ids.length) return { metrics: [] };
  const own = await seen(actor);
  const calculated = new Set(suggestPeers(ids.flatMap((id) => own.get(id) ?? []), [...own.values()]).calculated);
  return { metrics: ids.flatMap((id) => (own.has(id) ? [{ id, name: own.get(id)!.name, calculated: calculated.has(id) }] : [])) };
}

/** Writes the set as given. Entries this person cannot see are kept, so that saving never takes away what is hidden from them. */
export async function saveMetricSet(actor: Actor, dashboardId: number, metricIds: number[]): Promise<void> {
  refuseInDemo(actor);
  await assertCanEditDashboard(actor, dashboardId);
  if (!Array.isArray(metricIds) || metricIds.length > MOST_SENT || !metricIds.every(isId)) throw new Forbidden();
  const wanted = [...new Set(metricIds)];
  const own = await seen(actor);
  if (!wanted.every((id) => own.has(id))) throw new Forbidden();
  const before = await stored(actor, dashboardId);
  // The limit counts what this person sees, never the hidden entries: a refusal would tell that there are some. One who
  // sees more than the limit (others added hidden ones) may still take away, but not add.
  if (wanted.length > MAX_METRIC_SET && !wanted.every((id) => before.includes(id))) throw new Refused(`A Metric Set holds at most ${MAX_METRIC_SET} Metrics.`);
  const next = [...wanted, ...before.filter((id) => !own.has(id))];
  const gone = before.filter((id) => !next.includes(id));
  if (gone.length) {
    const { error } = await db().from("dashboard_metrics").delete().eq("workspace_id", actor.workspaceId).eq("dashboard_id", dashboardId).in("metric_id", gone);
    if (error) throw new Error("The Metric Set could not be saved.");
  }
  if (!next.length) return;
  const rows = next.map((metric_id, position) => ({ workspace_id: actor.workspaceId, dashboard_id: dashboardId, metric_id, position }));
  const { error } = await db().from("dashboard_metrics").upsert(rows, { onConflict: "dashboard_id,metric_id" });
  if (error) throw new Error("The Metric Set could not be saved.");
}

/** Adds one Metric the person sees to the end of the set, touching no other entry: another Editor's change stays. */
export async function addToMetricSet(actor: Actor, dashboardId: number, metricId: number): Promise<void> {
  refuseInDemo(actor);
  await assertCanEditDashboard(actor, dashboardId);
  if (!isId(metricId) || !(await seen(actor)).has(metricId)) throw new Forbidden();
  const position = (await stored(actor, dashboardId)).length;
  const { error } = await db().from("dashboard_metrics").upsert({ workspace_id: actor.workspaceId, dashboard_id: dashboardId, metric_id: metricId, position }, { onConflict: "dashboard_id,metric_id" });
  if (error) throw new Error("The Metric Set could not be saved.");
}

/** The widgets on the Dashboard that would take this Metric, each with the change to make. Only widgets of many Metrics
 * (never exact Slots, never a Tag widget) whose Metrics the person all sees, and that do not have it yet. A ranking
 * takes it only if it is of the peers' kind and not calculated from them. */
async function targets(actor: Actor, dashboardId: number, metricId: number): Promise<{ id: number; patch: Parameters<typeof updateWidget>[2] }[]> {
  const { data, error } = await db().from("widgets").select("*").eq("workspace_id", actor.workspaceId).eq("dashboard_id", dashboardId).order("id");
  if (error) throw new Error("The widgets could not be read.");
  const widgets = (await openRows("widgets", actor.workspaceId, data ?? [])) as Widget[];
  const own = await seen(actor);
  if (!own.has(metricId)) throw new Forbidden();
  return widgets.flatMap((w): { id: number; patch: Parameters<typeof updateWidget>[2] }[] => {
    const ids = w.metric_ids ?? [];
    if (ids.includes(metricId) || !ids.every((id) => own.has(id))) return [];
    const recipe = w.template === "analysis" ? readRecipe(w.settings?.analysis) : null;
    if (recipe?.entry === STANDING_ENTRY) {
      const peers = recipe.slots.peers;
      const metric = own.get(metricId);
      if (!metric || peers.length >= MOST_PEERS || !peers.every((id) => own.has(id))) return [];
      const group = [...peers.map((id) => own.get(id)!), metric];
      const kind = (m: Metric) => JSON.stringify([m.unit, m.unit_position, m.format, m.polarity]);
      if (metric.polarity === "target" || group.some((m) => kind(m) !== kind(metric)) || suggestPeers(group, [...own.values()]).calculated.includes(metricId)) return [];
      return [{ id: w.id, patch: { settings: { ...w.settings, analysis: { ...recipe, slots: { peers: [...peers, metricId] } } } } }];
    }
    // A slope chart of one Metric's rows draws no second one.
    if (tagSourceId(w.settings) !== null || !takesTagSource(w) || (w.template === "slope" && w.settings?.slope !== "metrics")) return [];
    return [{ id: w.id, patch: { metricIds: [...ids, metricId] } }];
  });
}

/** How many widgets "Add to every widget" would change, for the question asked before it. */
export async function previewAddToEvery(actor: Actor, dashboardId: number, metricId: number): Promise<number> {
  await assertCanEditDashboard(actor, dashboardId);
  if (!isId(metricId)) throw new Forbidden();
  return (await targets(actor, dashboardId, metricId)).length;
}

/** Adds a Metric to every widget of many Metrics on the Dashboard (see `targets`) and answers how many changed. Anyone
 * who would newly see it is asked about once, before the first change. A widget that cannot take it is left as it is. */
export async function addToEveryWidget(actor: Actor, dashboardId: number, metricId: number, opts: { confirmReveal?: boolean; expectedCount?: number } = {}): Promise<number> {
  refuseInDemo(actor);
  await assertCanEditDashboard(actor, dashboardId);
  if (!isId(metricId)) throw new Forbidden();
  const todo = await targets(actor, dashboardId, metricId);
  if (!todo.length) return 0;
  await assertRevealConfirmed(actor, { type: "dashboard", id: dashboardId }, [metricId], opts.confirmReveal, opts.expectedCount);
  let changed = 0;
  for (const t of todo) {
    try {
      await updateWidget(actor, t.id, t.patch, { confirmReveal: true });
      changed++;
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
    }
  }
  return changed;
}
