// Where used (GLOSSARY: Where used, Metric, Dashboard, Deck, Offer; spec 0120): where a Metric's numbers come from and everything that uses
// it, cut to the person who asks. The graph is gathered whole (metric-flow-gather.ts) and cut HERE, before anything leaves the core: a box
// the person may not see carries a kind and a count, no name, no id and no link, and box ids are made up for each answer. Who may see each
// kind is decided by the functions that decide it elsewhere; there is no second rule.
import { Forbidden, type Actor } from "./actor";
import { visibleSight } from "./access";
import { submittingKeyNames } from "./access-keys";
import { workflowFacts } from "./api-metric-workflow";
import { db } from "./db";
import { feedChoices } from "./feeds";
import { SOURCE_LABEL } from "./format";
import { listHeadsUps } from "./heads-ups";
import { gatherFlow, type FlowKind, type Gathered, type GatheredNode } from "./metric-flow-gather";
import { readOfferedNames } from "./offered-metrics";
import { listOffersOfMetric } from "./offers";
import { openRows } from "./sealed-columns";
import type { WidgetSettings } from "./types";
import { widgetMetricIds } from "./widget-metrics";
import { getMetrics, memberRows } from "./workspace-data";

export { FLOW_STEPS, type FlowKind } from "./metric-flow-gather";

/** The most boxes one answer holds. */
export const FLOW_BOXES = 200;

/** One box of the chart. `id` means nothing outside this answer. */
export type FlowNode = {
  id: string;
  kind: FlowKind;
  /** 1 comes from, 2 the Metric, 3 calculated from it, 4 shown, 5 decks and Offers. */
  column: 1 | 2 | 3 | 4 | 5;
  /** Calculated steps from the Metric, for Metric boxes. */
  step?: number;
  /** How many things the box stands for: more than one only for a run of boxes the person may not see. */
  count: number;
  /** The person may not see it: nothing below is set, except `elsewhere` and `workspaceName`. */
  unseen?: true;
  /** It is in another Workspace. */
  elsewhere?: true;
  /** The other Workspace's name, only where an offered number or an Offer already names it to the person. */
  workspaceName?: string;
  name?: string;
  /** What to open. */
  link?: { id: number | string; slug?: string };
  /** A hidden Metric (spec 0119), to be marked "Hidden". */
  hidden?: true;
  /** The titles of the Dashboard's widgets that draw it. */
  widgets?: string[];
};

/** A Metric's Where used: boxes, the lines between them, and how many boxes the limits left out. */
export type MetricFlow = { nodes: FlowNode[]; edges: { from: string; to: string }[]; more: number };

/** A box as it is cut, still carrying its gathering key. */
export type CutNode = Omit<FlowNode, "id"> & { key: string };

/** Puts unseen boxes of one kind with the same lines into one box with a count, until nothing more merges. */
export function collapseUnseen(nodes: CutNode[], edges: [string, string][]): { nodes: CutNode[]; edges: [string, string][] } {
  for (;;) {
    const into = new Map<string, string>();
    const first = new Map<string, CutNode>();
    for (const n of nodes) {
      if (!n.unseen) continue;
      const like = JSON.stringify([n.column, n.step, n.kind, n.elsewhere, n.workspaceName, edges.filter(([, to]) => to === n.key).map(([from]) => from).sort(), edges.filter(([from]) => from === n.key).map(([, to]) => to).sort()]);
      const kept = first.get(like);
      if (!kept) { first.set(like, n); continue; }
      kept.count += n.count;
      into.set(n.key, kept.key);
    }
    if (!into.size) return { nodes, edges };
    nodes = nodes.filter((n) => !into.has(n.key));
    edges = [...new Map(edges.map(([a, b]) => [into.get(a) ?? a, into.get(b) ?? b] as [string, string]).map((e) => [e.join(">"), e])).values()];
  }
}

/** Keeps the boxes nearest the Metric, up to `FLOW_BOXES`, numbers them, and counts what was left out. */
export function boundFlow(nodes: CutNode[], edges: [string, string][], beyond: number, limit = FLOW_BOXES): MetricFlow {
  const near = [2, 1, 3, 4, 5];
  const ordered = [...nodes].sort((a, b) => near.indexOf(a.column) - near.indexOf(b.column) || (a.step ?? 0) - (b.step ?? 0));
  const kept = ordered.slice(0, limit);
  const id = new Map(kept.map((n, i) => [n.key, `n${i + 1}`]));
  return {
    nodes: kept.map(({ key, ...n }) => ({ id: id.get(key)!, ...n })),
    edges: edges.flatMap(([a, b]) => (id.has(a) && id.has(b) ? [{ from: id.get(a)!, to: id.get(b)! }] : [])),
    more: beyond + ordered.slice(limit).reduce((sum, n) => sum + n.count, 0),
  };
}

/** Where a Metric's numbers come from and where it is used, as this person may see it. For a Member, Admin or Owner signed in as
 * themselves who may see the Metric (or set its Hidden switch). A Guest, an Access Key and anything acting through one get nothing, and
 * every refusal reads the same, naming nothing. */
export async function metricFlow(actor: Actor, metricId: number): Promise<MetricFlow> {
  if (actor.key || actor.viaKey || !Number.isSafeInteger(metricId)) throw new Forbidden();
  const ws = actor.workspaceId;
  const me = actor.personId;
  // The role as it is stored now, never as the Actor claims it.
  const role = (await memberRows(ws, true)).find((m) => m.user_id === me)?.role;
  if (role !== "owner" && role !== "admin" && role !== "member") throw new Forbidden();
  const metrics = await getMetrics(ws);
  const centre = metrics.find((m) => m.id === metricId);
  if (!centre) throw new Forbidden();
  const { seen, dashboards, decks } = await visibleSight(ws, me, metrics);
  // A hidden Metric is also shown to those who may set its switch (spec 0119).
  const sees = (m: (typeof metrics)[number]) => seen.has(m.id) || (Boolean(m.hidden_from_lists) && (role === "owner" || m.owner_id === me));
  if (!sees(centre)) throw new Forbidden();
  const graph = await gatherFlow(metricId);
  if (!graph) throw new Forbidden();
  return cut(actor, role, graph, { metrics, centre, sees, seen, dashboards, decks });
}

type Sight = {
  metrics: Awaited<ReturnType<typeof getMetrics>>;
  centre: Awaited<ReturnType<typeof getMetrics>>[number];
  sees: (m: Awaited<ReturnType<typeof getMetrics>>[number]) => boolean;
  seen: Set<number>;
  dashboards: Awaited<ReturnType<typeof visibleSight>>["dashboards"];
  decks: Awaited<ReturnType<typeof visibleSight>>["decks"];
};

async function cut(actor: Actor, role: string, graph: Gathered, sight: Sight): Promise<MetricFlow> {
  const ws = actor.workspaceId;
  const me = actor.personId;
  const { metrics, centre, seen } = sight;
  const own = (n: GatheredNode) => n.workspaceId === ws;

  // Offers: a target is named only to those the Offers list names it to.
  const offers = new Map<string, string>();
  const targets = new Map<string, string>();
  for (const n of graph.nodes) {
    if (n.kind !== "metric" || !own(n) || !seen.has(n.ref as number)) continue;
    for (const o of await listOffersOfMetric(actor, n.ref as number)) {
      offers.set(o.id, o.targetName);
      const box = graph.nodes.find((x) => x.kind === "offer" && x.ref === o.id);
      if (box) targets.set(box.workspaceId, o.targetName);
    }
  }
  // Offered inputs: named, with their Workspace, to whoever is served the offered number.
  const elsewhere = graph.nodes.filter((n) => n.kind === "metric" && n.column === 1 && !own(n)).map((n) => n.ref as number);
  const offered = elsewhere.length ? await readOfferedNames(actor, elsewhere) : {};
  const feeds = new Map((await feedChoices(actor)).map((f) => [f.id, f.name]));
  const keys = seen.has(centre.id) && graph.nodes.some((n) => n.kind === "access-key") ? await submittingKeyNames(actor, centre.id) : {};
  const workflow = graph.nodes.some((n) => n.kind === "workflow") ? (await workflowFacts(actor, centre)).workflow : null;

  // Widget titles only for the Dashboards the person sees.
  const titled = graph.nodes.filter((n) => (n.kind === "dashboard" || n.kind === "analysis") && own(n));
  const widgetIds = titled.flatMap((n) => (n.kind === "analysis" ? [n.ref as number] : sight.dashboards.some((d) => d.id === n.ref) ? n.widgets ?? [] : []));
  type WidgetRow = { id: number; dashboard_id: number; title: string | null; metric_ids: number[] | null; settings: WidgetSettings | null };
  let rows: WidgetRow[] = [];
  if (widgetIds.length) {
    const { data, error } = await db().from("widgets").select("id, dashboard_id, title, metric_ids, settings").eq("workspace_id", ws).in("id", widgetIds);
    if (error) throw new Error("Where this Metric is used could not be read. Try again in a moment.");
    rows = (await openRows("widgets", ws, data)) as WidgetRow[];
  }
  const widgets = new Map(rows.map((w) => [w.id, w]));
  // A title is free text and may name what the widget draws, so it is shown only when the person sees every Metric the widget names.
  const titleOf = (id: number, fallback: string) => {
    const w = widgets.get(id);
    return w?.title && widgetMetricIds(w.metric_ids ?? [], w.settings ?? {}).every((m) => seen.has(m)) ? w.title : fallback;
  };

  const show = (n: GatheredNode): Partial<FlowNode> | null => {
    switch (n.kind) {
      case "metric": {
        if (!own(n)) {
          const named = n.column === 1 ? offered[n.ref as number] : null;
          return named ? { name: named.name, workspaceName: named.source } : null;
        }
        const m = metrics.find((x) => x.id === n.ref);
        return m && sight.sees(m) ? { name: m.name, link: { id: m.id, slug: m.slug }, ...(m.hidden_from_lists ? { hidden: true as const } : {}) } : null;
      }
      case "asked": return { name: "People are asked" };
      case "import": return { name: "Imported" };
      case "connection": return { name: SOURCE_LABEL[n.way!] };
      case "feed": {
        const name = feeds.get(n.ref as string);
        return name === undefined ? null : { name, ...(role === "member" ? {} : { link: { id: n.ref! } }) };
      }
      case "access-key": return keys[n.ref as number] === undefined ? null : { name: keys[n.ref as number] };
      case "workflow": return workflow && workflow.id === n.ref ? { name: workflow.name, link: { id: workflow.id } } : null;
      case "dashboard": {
        const d = own(n) ? sight.dashboards.find((x) => x.id === n.ref) : undefined;
        return d ? { name: d.name, link: { id: d.id }, widgets: (n.widgets ?? []).map((id) => titleOf(id, "Widget")) } : null;
      }
      case "analysis": {
        const dashboard = widgets.get(n.ref as number)?.dashboard_id;
        return own(n) && sight.dashboards.some((d) => d.id === dashboard) ? { name: titleOf(n.ref as number, "Pinned analysis"), link: { id: dashboard! } } : null;
      }
      case "deck": {
        const d = own(n) ? sight.decks.find((x) => x.id === n.ref) : undefined;
        return d ? { name: d.name, link: { id: d.id } } : null;
      }
      case "alert": return own(n) && n.personId === me ? { name: "Your Alert", link: { id: n.ref! } } : null;
      case "analysis-canvas": return { name: "Your Analysis Canvas" };
      case "offer": {
        const name = offers.get(n.ref as string);
        return name === undefined ? null : { name, workspaceName: name };
      }
      default: return null;
    }
  };

  const nodes: CutNode[] = [];
  for (const n of graph.nodes) {
    // Another person's Analysis Canvas is their private working set: no box at all, not even a grey one.
    if (n.kind === "analysis-canvas" && !(own(n) && n.personId === me)) continue;
    const shown = show(n);
    const away = !own(n) ? { elsewhere: true as const, ...(targets.has(n.workspaceId) ? { workspaceName: targets.get(n.workspaceId) } : {}) } : {};
    nodes.push({ key: n.key, kind: n.kind, column: n.column, ...(n.step === undefined ? {} : { step: n.step }), count: 1, ...away, ...(shown ?? { unseen: true as const }) });
  }
  const kept = new Set(nodes.map((n) => n.key));
  const edges = graph.edges.filter(([a, b]) => kept.has(a) && kept.has(b));

  // Heads-ups are worked out per person, so only the person's own are gathered, here.
  if (seen.has(centre.id)) {
    const heads = (await listHeadsUps(actor)).filter((h) => (h.metrics as number[]).includes(centre.id));
    if (heads.length) {
      nodes.push({ key: "heads-up", kind: "heads-up", column: 4, count: heads.length, name: "Heads-ups" });
      edges.push([`metric:${centre.id}`, "heads-up"]);
    }
  }

  const collapsed = collapseUnseen(nodes, edges);
  return boundFlow(collapsed.nodes, collapsed.edges, graph.beyond);
}
