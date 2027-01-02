// Where used, gathering (GLOSSARY: Where used, Metric, Dashboard, Deck, Offer, Alert; spec 0120). Reads every place a Metric is used across
// the Workspaces of its Organisation, as a LineageReader. It reads ids and structure only, never a name: names are resolved by `metricFlow`,
// after the cut, from the same functions that show them elsewhere. Nothing is stored. ONLY `metric-flow.ts` may import this file
// (`metric-flow.guard.test.ts`).
import type { LineageReader } from "./actor";
import { describedDeck } from "./deck-form";
import { db } from "./db";
import { formulaInputs, offeredInputIds } from "./formula";
import { thenNowScaleKey } from "./goals-then-now-rollup";
import { lostOffers } from "./offers";
import { GOALS_HEATMAP_KIND, GOALS_THEN_NOW_KIND } from "./rating-widget-kinds";
import { readsAllRatings } from "./rating-widget-guard";
import { allDeckMetricIds } from "./visibility";
import { ANALYSIS_TEMPLATES, layoutShapes, widgetMetricIds } from "./widget-metrics";
import { allRows, getMetrics } from "./workspace-data";
import type { Metric, SourceId, ValueSource, WidgetSettings } from "./types";

/** How many steps of calculated Metrics are followed either way. */
export const FLOW_STEPS = 4;
/** How far past that the walk goes to count what is left out, before it stops and only says there is more. */
export const FLOW_WALK = FLOW_STEPS + 4;
/** The most boxes gathered before anyone's cut: a bound on the work, well over what an answer holds. */
export const FLOW_GATHERED = 1000;

/** What kind of thing a box stands for. */
export type FlowKind = "metric" | "asked" | "connection" | "spreadsheet" | "feed" | "import" | "access-key" | "workflow" | "dashboard" | "analysis" | "analysis-canvas" | "alert" | "heads-up" | "deck" | "offer" | "hierarchy" | "added-up" | "item-below";

/** A box before the cut: real ids, for the core alone. */
export type GatheredNode = {
  key: string;
  kind: FlowKind;
  /** 1 comes from, 2 the Metric, 3 calculated from it, 4 shown, 5 decks and Offers. */
  column: 1 | 2 | 3 | 4 | 5;
  workspaceId: string;
  /** The thing's own id (Metric, Dashboard, Deck, Feed, Workflow, Access Key, Alert, widget of an analysis, Offer). */
  ref?: number | string;
  /** Calculated steps from the Metric, for Metric boxes. */
  step?: number;
  /** Who it belongs to, for the things only that person has a box for (Alerts, the Analysis Canvas, saved analyses). */
  personId?: string;
  /** The widgets of a Dashboard that draw it. */
  widgets?: number[];
  /** The way values arrive, for a Connection box. */
  way?: SourceId;
  /** An Access Key box that is a connected assistant's. */
  assistant?: true;
  /** "People are asked": no value has come through a way people are asked yet. */
  unanswered?: true;
};

/** The whole graph, before anyone's cut. */
export type Gathered = {
  nodes: GatheredNode[];
  edges: [string, string][];
  /** Calculated Metrics further than `FLOW_STEPS` steps away, and boxes past `FLOW_GATHERED`, left out. */
  beyond: number;
  /** The Metrics among `beyond` that the walk reached, for the list of what is left out. */
  far: GatheredNode[];
  /** The walk or the gathering stopped early: there is more than `beyond` counts. */
  truncated: boolean;
  /** The gathering itself was full (`FLOW_GATHERED`): there is more, whoever looks. */
  full: boolean;
  /** The lines (`from>to`) that come only from a widget or a slide's shape naming no Metric (by Tag, or "all"). */
  matched: Set<string>;
  /** For each widget that draws by Tag or "all" only: the Metrics it matches. */
  byMatch: Map<number, number[]>;
  /** The lines (`from>to`) that carry an Offered Metric into another Workspace, with the Offers behind each. */
  crossed: Map<string, string[]>;
  /** Every line of the walk up and of the walk down, also past `FLOW_STEPS` and one past `FLOW_WALK`, so that the cut can walk again. */
  upstream: WalkLine[];
  downstream: WalkLine[];
  /** For each widget: the Metrics it draws. */
  drawnBy: Map<number, number[]>;
};

/** A line of a walk. `offer` is set where it takes a Metric of the looked-at Workspace into another; `home` where it ends in it. */
export type WalkLine = { from: string; to: string; offer?: string; home?: true };

type Row = Record<string, unknown>;
type Read = PromiseLike<{ data: unknown; error: { message: string } | null }>;
const FAILED = "Where this Metric is used could not be read. Try again in a moment.";
/** The ways a person's answer arrives: the channels they are asked through, and the web form. */
const ASKING: readonly SourceId[] = ["web_form", "mail", "slack", "telegram", "teams", "whatsapp"];

/** A read that fails is an error, never an empty answer. */
async function read<T = Row[]>(q: Read): Promise<T> {
  const { data, error } = await q;
  if (error) throw new Error(FAILED);
  return data as T;
}
const paged = (q: (from: number, to: number) => Read) => allRows<Row>((from, to) => read(q(from, to)).then((data) => ({ data, error: null })));

async function lineageReader(metricId: number): Promise<LineageReader | null> {
  const metric = await read<Row | null>(db().from("metrics").select("workspace_id").eq("id", metricId).maybeSingle());
  if (!metric) return null;
  const workspaceId = metric.workspace_id as string;
  const own = await read<Row | null>(db().from("workspaces").select("organisation_id").eq("id", workspaceId).maybeSingle());
  const org = (own?.organisation_id as string | null) ?? null;
  const others = org ? await paged((from, to) => db().from("workspaces").select("id").eq("organisation_id", org).order("id").range(from, to)) : [];
  return { metricId, workspaceId, workspaces: new Set([workspaceId, ...others.map((w) => w.id as string)]) } as unknown as LineageReader;
}

/** Everything that feeds the Metric and everything that uses it, in its Organisation. Of the Alerts and the saved analyses in My Widgets
 * only `personId`'s in the Metric's own Workspace are read: another person's are no part of anyone's chart, not even as a count, and one's
 * own elsewhere would show as a nameless box that says an Offer went there. Null when there is no such Metric. */
export async function gatherFlow(metricId: number, personId?: string): Promise<Gathered | null> {
  const who = await lineageReader(metricId);
  if (!who) return null;
  const nodes = new Map<string, GatheredNode>();
  const edges = new Map<string, [string, string]>();
  const over = new Set<string>();
  const matched = new Set<string>();
  const named = new Set<string>();
  const byMatch = new Map<number, number[]>();
  const drawn = new Map<number, number[]>();
  const add: Add = (n) => {
    let box = nodes.get(n.key);
    if (!box) {
      if (nodes.size >= FLOW_GATHERED) { over.add(n.key); return null; }
      nodes.set(n.key, (box = n));
    }
    return box;
  };
  // A line a widget, a formula or an Offer names stays named, whatever a Tag also matches.
  const join: Join = (from, to, byTag) => {
    const key = `${from}>${to}`;
    edges.set(key, [from, to]);
    if (!byTag) { named.add(key); matched.delete(key); }
    else if (!named.has(key)) matched.add(key);
  };

  const cache = new Map<string, Promise<Metric[]>>();
  const metricsOf = (ws: string) => { if (!cache.has(ws)) cache.set(ws, getMetrics(ws)); return cache.get(ws)!; };
  // Every Offer of the Organisation still standing: the only way a Metric is used in another Workspace.
  const live = (await paged((from, to) => db().from("offers").select("id, source_workspace_id, target_workspace_id, metric_id, created_by").in("source_workspace_id", [...who.workspaces]).is("withdrawn_at", null).order("id").range(from, to)))
    .filter((o) => who.workspaces.has(o.target_workspace_id as string));
  // An Offer nobody stands behind is no use of the Metric, whether or not it has been ended yet.
  const lost = new Set<string>();
  for (const source of new Set(live.map((o) => o.source_workspace_id as string)))
    for (const id of await lostOffers(source, live.filter((o) => o.source_workspace_id === source))) lost.add(id);
  const offers = live.filter((o) => !lost.has(o.id as string));
  // Which Offer each offered input of a calculated Metric was taken under (the loaded Metric does not carry it).
  const taken = new Map<number, { metric: number; offer: string }[]>();
  for (const r of await paged((from, to) => db().from("metrics").select("id, offered_inputs").in("workspace_id", [...who.workspaces]).eq("uses_offered_inputs", true).order("id").range(from, to)))
    taken.set(r.id as number, (r.offered_inputs ?? []) as { metric: number; offer: string }[]);
  const offersOf = (ws: string, id: number) => offers.filter((o) => o.source_workspace_id === ws && o.metric_id === id);

  const centre = (await metricsOf(who.workspaceId)).find((m) => m.id === who.metricId);
  if (!centre) return null;
  const centreKey = `metric:${centre.id}`;
  add({ key: centreKey, kind: "metric", column: 2, workspaceId: who.workspaceId, ref: centre.id, step: 0 });
  let beyond = 0;
  let truncated = false;
  let full = false;
  // Metrics past `FLOW_STEPS`: not drawn, but listed, so what is counted can be named.
  const far = new Map<string, GatheredNode>();
  const keepFar = (input: { ws: string; m: Metric }, column: 1 | 3, step: number) => {
    const key = `metric:${input.m.id}`;
    if (nodes.size + far.size >= FLOW_GATHERED) truncated = full = true;
    else if (!nodes.has(key)) far.set(key, { key, kind: "metric", column, workspaceId: input.ws, ref: input.m.id, step });
  };

  // Comes from: the Metrics it is calculated from, one step at a time.
  const up: { ws: string; m: Metric; step: number }[] = [{ ws: who.workspaceId, m: centre, step: 0 }];
  const seenUp = new Set([centre.id]);
  const upstream: Gathered["upstream"] = [];
  for (let i = 0; i < up.length; i++) {
    const { ws, m, step } = up[i];
    if (!m.formula) continue;
    const own = await metricsOf(ws);
    const inputs: { ws: string; m: Metric; offer?: string }[] = formulaInputs(m.formula).flatMap((slug) => own.filter((x) => x.slug === slug).map((x) => ({ ws, m: x })));
    for (const offered of offeredInputIds(m.formula)) {
      const entry = (taken.get(m.id) ?? []).find((e) => e.metric === offered);
      const offer = offers.find((o) => o.id === entry?.offer && o.target_workspace_id === ws && o.metric_id === offered);
      if (!offer) continue;
      const source = offer.source_workspace_id as string;
      const x = (await metricsOf(source)).find((c) => c.id === offered);
      if (x) inputs.push({ ws: source, m: x, ...(source === who.workspaceId && ws !== source ? { offer: offer.id as string } : {}) });
    }
    for (const input of inputs) {
      const known = seenUp.has(input.m.id);
      if (!known) seenUp.add(input.m.id);
      upstream.push({ from: `metric:${input.m.id}`, to: `metric:${m.id}`, ...(input.offer ? { offer: input.offer } : {}), ...(ws === who.workspaceId ? { home: true as const } : {}) });
      if (step + 1 > FLOW_WALK) { if (!known) truncated = true; continue; }
      if (step + 1 > FLOW_STEPS) { if (!known) { beyond++; keepFar(input, 1, step + 1); } }
      else {
        if (!add({ key: `metric:${input.m.id}`, kind: "metric", column: 1, workspaceId: input.ws, ref: input.m.id, step: step + 1 })) continue;
        join(`metric:${input.m.id}`, `metric:${m.id}`);
      }
      if (!known) up.push({ ...input, step: step + 1 });
    }
  }

  await arrivals(who, centre, add, join);

  // Calculated from it: in its own Workspace, and in the Workspaces it is offered to.
  const down: { ws: string; m: Metric; step: number }[] = [{ ws: who.workspaceId, m: centre, step: 0 }];
  const seenDown = new Set([centre.id]);
  const downstream: WalkLine[] = [];
  for (let i = 0; i < down.length; i++) {
    const { ws, m, step } = down[i];
    const readers: { ws: string; m: Metric; offer?: string }[] = (await metricsOf(ws)).filter((x) => x.formula && formulaInputs(x.formula).includes(m.slug)).map((x) => ({ ws, m: x }));
    for (const offer of offersOf(ws, m.id)) {
      const target = offer.target_workspace_id as string;
      readers.push(...(await metricsOf(target)).filter((x) => x.formula && offeredInputIds(x.formula).includes(m.id) && (taken.get(x.id) ?? []).some((e) => e.metric === m.id && e.offer === offer.id)).map((x) => ({ ws: target, m: x, ...(ws === who.workspaceId && target !== ws ? { offer: offer.id as string } : {}) })));
    }
    for (const r of readers) {
      const known = seenDown.has(r.m.id);
      if (!known) seenDown.add(r.m.id);
      downstream.push({ from: `metric:${m.id}`, to: `metric:${r.m.id}`, ...(r.offer ? { offer: r.offer } : {}), ...(r.ws === who.workspaceId ? { home: true as const } : {}) });
      if (step + 1 > FLOW_WALK) { if (!known) truncated = true; continue; }
      if (step + 1 > FLOW_STEPS) { if (!known) { beyond++; keepFar(r, 3, step + 1); } }
      else {
        if (!add({ key: `metric:${r.m.id}`, kind: "metric", column: 3, workspaceId: r.ws, ref: r.m.id, step: step + 1 })) continue;
        join(`metric:${m.id}`, `metric:${r.m.id}`);
      }
      if (!known) down.push({ ...r, step: step + 1 });
    }
  }

  const shown = down.filter((d) => d.step <= FLOW_STEPS);
  await uses(who, personId, shown, offersOf, byMatch, drawn, add, join);
  const lines = [...edges.values()].filter(([a, b]) => nodes.has(a) && nodes.has(b));
  const crossed = new Map<string, string[]>();
  for (const [a, b] of lines) {
    const from = nodes.get(a)!, to = nodes.get(b)!;
    if (from.kind !== "metric" || to.kind === "offer" || to.column < 3 || from.workspaceId === to.workspaceId) continue;
    const behind = offersOf(from.workspaceId, from.ref as number).filter((o) => o.target_workspace_id === to.workspaceId);
    if (behind.length) crossed.set(`${a}>${b}`, behind.map((o) => o.id as string));
  }
  return { crossed, upstream, downstream, drawnBy: drawn, full: full || over.size > 0, nodes: [...nodes.values()], edges: lines, far: [...far.values()].filter((n) => !nodes.has(n.key)), beyond: beyond + over.size, truncated: truncated || over.size > 0, matched, byMatch };
}

/** Adds a box, or null when the gathering is full. */
type Add = (n: GatheredNode) => GatheredNode | null;
type Join = (from: string, to: string, byTag?: boolean) => void;

/** How values of the Metric itself arrive. A calculated Metric takes none. */
async function arrivals(who: LineageReader, m: Metric, add: Add, join: Join): Promise<void> {
  const ws = who.workspaceId;
  const to = `metric:${m.id}`;
  const box = (n: Omit<GatheredNode, "column" | "workspaceId">) => { add({ ...n, column: 1, workspaceId: ws }); join(n.key, to); };
  const workflow = await read<Row | null>(db().from("metrics").select("workflow_id").eq("id", m.id).eq("workspace_id", ws).single());
  if (workflow?.workflow_id) box({ key: `workflow:${workflow.workflow_id}`, kind: "workflow", ref: workflow.workflow_id as number });
  if (m.formula) return;
  const tokens = await read(db().from("tokens").select("submitter_id").eq("metric_id", m.id).is("stands_in_for", null));
  const submitters = [...new Set(tokens.map((t) => t.submitter_id as string))];
  const feeds = submitters.length ? await read(db().from("feeds").select("person_id").eq("workspace_id", ws).is("deleted_at", null).in("person_id", submitters)) : [];
  // One box for each way a value really came through. An imported value is the Import's, not also its Source's.
  const observed = () => db().from("observations").select("id, access_key_id").eq("workspace_id", ws).eq("metric_id", m.id);
  const typed = () => observed().eq("imported", false);
  // Typed by hand and read from a spreadsheet file are told apart by value_source, also for values stored before it.
  // value_source is computed per row, so only rows stored as typed by hand are ever asked, and a file's own word first.
  const any = async (q: ReturnType<typeof typed>) => (await read(q.limit(1))).length > 0;
  const byHand = (as: "web_form" | "spreadsheet") => any(typed().eq("source", "web_form").eq("value_source", as));
  const used = async (way: ValueSource) => {
    if (way === "web_form") return byHand(way);
    if (way === "api") return any(typed().is("access_key_id", null).eq("source", way));
    return (await any(typed().eq("source", way))) || (way === "spreadsheet" && (await byHand(way)));
  };
  const [byFile, ...ways] = await Promise.all([used("spreadsheet"), ...ASKING.map(used)]);
  // A Metric set up to take its values from a file says so before the first one, in place of "people are asked".
  // Only that it is a spreadsheet: the Source is its person's own, so no name and nothing about the file.
  const file = byFile || (m.connect_way === "spreadsheet" && !ways.includes(true));
  const keyed = await paged((from, upto) => typed().not("access_key_id", "is", null).order("id").range(from, upto));
  const ids = [...new Set(keyed.map((o) => o.access_key_id as number))];
  const keys = ids.length ? await read(db().from("access_keys").select("id, kind, feed_id").eq("workspace_id", ws).in("id", ids)) : [];
  // A Feed's own key is the Feed's box, not a second one, also where the Feed is no longer a Submitter.
  const gone = keys.flatMap((k) => (k.feed_id && !feeds.some((f) => f.person_id === k.feed_id) ? [k.feed_id as string] : []));
  const sent = gone.length ? await read(db().from("feeds").select("person_id").eq("workspace_id", ws).is("deleted_at", null).in("person_id", gone)) : [];
  const fed = [...feeds, ...sent];
  for (const f of fed) box({ key: `feed:${f.person_id}`, kind: "feed", ref: f.person_id as string });
  if (submitters.length > feeds.length && !file && !ways.includes(true)) box({ key: "asked", kind: "asked", unanswered: true });
  if (file) box({ key: "spreadsheet", kind: "spreadsheet" });
  ASKING.forEach((way, i) => { if (ways[i]) box({ key: `connection:${way}`, kind: "connection", way }); });
  // The API with no key left to name; a Feed's values without one are already its box.
  if (!fed.length && (await used("api"))) box({ key: "connection:api", kind: "connection", way: "api" });
  if ((await read(observed().eq("imported", true).limit(1))).length) box({ key: "import", kind: "import" });
  for (const k of keys) if (!k.feed_id) box({ key: `access-key:${k.id}`, kind: "access-key", ref: k.id as number, ...(k.kind === "assistant" ? { assistant: true as const } : {}) });
}

/** Where the Metric, and the Metrics calculated from it, are shown. */
async function uses(who: LineageReader, personId: string | undefined, chain: { ws: string; m: Metric }[], offersOf: (ws: string, id: number) => Row[], byMatch: Map<number, number[]>, draws: Map<number, number[]>, add: Add, join: Join): Promise<void> {
  // Which of these Metrics each Workspace can draw: its own, and those offered to it.
  const perWorkspace = new Map<string, { own: Metric[]; offered: Metric[] }>();
  const at = (ws: string) => { if (!perWorkspace.has(ws)) perWorkspace.set(ws, { own: [], offered: [] }); return perWorkspace.get(ws)!; };
  for (const { ws, m } of chain) {
    at(ws).own.push(m);
    for (const offer of offersOf(ws, m.id)) {
      const target = offer.target_workspace_id as string;
      at(target).offered.push(m);
      if (!add({ key: `offer:${offer.id}`, kind: "offer", column: 5, workspaceId: target, ref: offer.id as string })) continue;
      join(`metric:${m.id}`, `offer:${offer.id}`);
    }
  }

  for (const [ws, { own, offered }] of perWorkspace) {
    const drawable = [...own, ...offered];
    const wanted = new Set(drawable.map((m) => m.id));
    const tagged = new Map<string, Set<number>>();
    if (own.length) for (const t of await read(db().from("metric_tags").select("metric_id, tag_id").eq("workspace_id", ws).in("metric_id", own.map((m) => m.id)))) {
      const set = tagged.get(t.tag_id as string) ?? new Set<number>();
      tagged.set(t.tag_id as string, set.add(t.metric_id as number));
    }
    const workflows = own.length ? await read(db().from("metrics").select("id").eq("workspace_id", ws).in("id", own.map((m) => m.id)).not("workflow_id", "is", null)) : [];
    const withWorkflow = new Set(workflows.map((r) => r.id as number));

    const widgets = await paged((from, to) => db().from("widgets").select("id, dashboard_id, template, metric_ids, settings").eq("workspace_id", ws).not("dashboard_id", "is", null).order("id").range(from, to));
    const onDashboard = new Set<number>();
    for (const w of widgets) {
      const { named, matched } = drawnBy(w, own, wanted, tagged, withWorkflow);
      const hit = [...named, ...matched];
      if (!hit.length) continue;
      const dashboard = w.dashboard_id as number;
      const key = `dashboard:${dashboard}`;
      const box = add({ key, kind: "dashboard", column: 4, workspaceId: ws, ref: dashboard, widgets: [] });
      if (!box) continue;
      onDashboard.add(dashboard);
      box.widgets!.push(w.id as number);
      draws.set(w.id as number, hit);
      if (!named.length) byMatch.set(w.id as number, matched);
      const lines = (to: string) => { for (const id of hit) join(`metric:${id}`, to, !named.includes(id)); };
      if (w.template === "analysis") {
        const analysis = `analysis:${w.id}`;
        if (!add({ key: analysis, kind: "analysis", column: 4, workspaceId: ws, ref: w.id as number })) continue;
        lines(analysis);
        join(analysis, key);
      } else lines(key);
    }

    // The Analysis Canvas is one person's own working set: each person's is a box of its own, shown to that person alone.
    const canvas = own.length ? await read(db().from("analysis_canvas").select("user_id, metric_id").eq("workspace_id", ws).in("metric_id", own.map((m) => m.id))) : [];
    const offeredCanvas = offered.length ? await read(db().from("offered_canvas").select("user_id, metric_id").eq("workspace_id", ws).in("metric_id", offered.map((m) => m.id))) : [];
    for (const row of [...canvas, ...offeredCanvas]) {
      const key = `analysis-canvas:${ws}:${row.user_id}`;
      add({ key, kind: "analysis-canvas", column: 4, workspaceId: ws, personId: row.user_id as string });
      join(`metric:${row.metric_id}`, key);
    }

    // Only in the Workspace the Metric is looked at from.
    const alerts = personId && ws === who.workspaceId ? await read(db().from("alerts").select("id, person_id, metric_id, source_workspace_id").eq("workspace_id", ws).eq("person_id", personId).in("metric_id", [...wanted])) : [];
    for (const a of alerts) {
      const list = a.source_workspace_id ? offered : own;
      if (!list.some((m) => m.id === a.metric_id)) continue;
      const key = `alert:${a.id}`;
      add({ key, kind: "alert", column: 4, workspaceId: ws, ref: a.id as number, personId: a.person_id as string });
      join(`metric:${a.metric_id}`, key);
    }

    // A saved analysis in My Widgets (no Dashboard) is one person's own, like an Alert: only theirs, only in this Workspace.
    const saved = personId && ws === who.workspaceId ? await paged((from, to) => db().from("widgets").select("id, metric_ids, settings").eq("workspace_id", ws).eq("owner_id", personId).eq("saved", true).is("dashboard_id", null).in("template", ANALYSIS_TEMPLATES).order("id").range(from, to)) : [];
    for (const w of saved) {
      const hit = widgetMetricIds((w.metric_ids ?? []) as number[], (w.settings ?? {}) as WidgetSettings).filter((id) => wanted.has(id));
      if (!hit.length) continue;
      const key = `analysis:${w.id}`;
      if (!add({ key, kind: "analysis", column: 4, workspaceId: ws, ref: w.id as number, personId })) continue;
      for (const id of hit) join(`metric:${id}`, key);
    }

    const decks = await paged((from, to) => db().from("decks").select("id, document, made").eq("workspace_id", ws).order("id").range(from, to));
    const parts: { deck: number; snapshot: number }[] = [];
    for (const d of decks) {
      const described = describedDeck(d.document, d.made);
      for (const s of described?.slides ?? []) if (s.type === "snapshot") parts.push({ deck: d.id as number, snapshot: s.snapshot.id });
      const named = allDeckMetricIds(d.document, d.made).filter((id) => wanted.has(id));
      // A slide of the editor may hold a widget that reads "all"; a made deck's description lists every Metric it draws.
      const shapes = described === undefined ? layoutShapes({ canvas: { document: d.document } }) : [];
      const matched = [...new Set(shapes.flatMap((s) => matchedBy(s.template, s.settings, own, tagged, withWorkflow)))].filter((id) => !named.includes(id));
      const hit = [...named, ...matched];
      if (!hit.length) continue;
      const key = `deck:${d.id}`;
      add({ key, kind: "deck", column: 5, workspaceId: ws, ref: d.id as number });
      for (const id of hit) join(`metric:${id}`, key, !named.includes(id));
    }
    // Through a Dashboard: a slide that keeps a Snapshot's numbers of a Dashboard that draws it.
    if (parts.length && onDashboard.size) {
      const snapshots = await read(db().from("dashboard_snapshots").select("id, dashboard_id").eq("workspace_id", ws).in("id", parts.map((p) => p.snapshot)).in("dashboard_id", [...onDashboard]));
      for (const p of parts) {
        const from = snapshots.find((s) => s.id === p.snapshot);
        if (!from) continue;
        const key = `deck:${p.deck}`;
        add({ key, kind: "deck", column: 5, workspaceId: ws, ref: p.deck });
        join(`dashboard:${from.dashboard_id}`, key);
      }
    }
  }
}

/** Which of the Metrics a widget draws: those it names, and apart from them those it, or a widget on its free layout, draws without
 * naming them (by Tag, or "all I may see"). */
function drawnBy(w: Row, own: Metric[], wanted: ReadonlySet<number>, tagged: ReadonlyMap<string, Set<number>>, withWorkflow: ReadonlySet<number>): { named: number[]; matched: number[] } {
  const settings = (w.settings ?? {}) as WidgetSettings;
  const named = widgetMetricIds((w.metric_ids ?? []) as number[], settings).filter((id) => wanted.has(id));
  // A Tag is a source of the widget itself only: inside a free layout or on a slide every Tag source is taken out (spec 0038).
  const inside = layoutShapes(settings).map((s) => ({ template: s.template, settings: { ...s.settings, tagSource: null } }));
  const hit = new Set([{ template: w.template as string, settings }, ...inside].flatMap((s) => matchedBy(s.template, s.settings, own, tagged, withWorkflow)));
  return { named, matched: [...hit].filter((id) => !named.includes(id)) };
}

/** The Metrics one widget or shape of this kind draws without naming them. */
function matchedBy(template: string, settings: WidgetSettings, own: Metric[], tagged: ReadonlyMap<string, Set<number>>, withWorkflow: ReadonlySet<number>): number[] {
  const hit = new Set<number>();
  // A widget that names none draws only Metrics in use that lists may show.
  const listed = own.filter((m) => !m.archived_at && !m.hidden_from_lists);
  const tag = settings.tagSource?.id;
  if (tag) for (const m of listed) if (m.kind !== "rating" && tagged.get(tag)?.has(m.id)) hit.add(m.id);
  if (readsAllRatings(template, settings)) {
    for (const m of listed) {
      if (m.kind !== "rating") continue;
      if (template === GOALS_THEN_NOW_KIND && (!settings.thenNowScale || thenNowScaleKey(m.scale, m.polarity) !== settings.thenNowScale)) continue;
      if (template === GOALS_HEATMAP_KIND && settings.heatmapPeriod && m.period !== settings.heatmapPeriod) continue;
      hit.add(m.id);
    }
  }
  if (settings.metricSource === "all" && (template === "what-changed" || template === "overdue-board")) {
    for (const m of listed) {
      if (m.kind === "rating" || m.inputs_withheld) continue;
      if (template === "overdue-board" && (m.formula || !withWorkflow.has(m.id))) continue;
      hit.add(m.id);
    }
  }
  return [...hit];
}
