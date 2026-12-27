// Where used (GLOSSARY: Where used, Metric, Dashboard, Deck, Offer; spec 0120): where a Metric's numbers come from and everything that uses
// it, cut to the person who asks. The graph is gathered whole (metric-flow-gather.ts) and cut HERE, before anything leaves the core: a box
// the person may not see carries a kind and a count, no name, no id and no link, and box ids are made up for each answer. Who may see each
// kind is decided by the functions that decide it elsewhere; there is no second rule.
import { randomInt } from "node:crypto";
import { assertScope, creatorOf, Forbidden, Refused, type Actor, type KeyActor, type Scope } from "./actor";
import { visibleSight, visibleToPrograms } from "./access";
import { submittingKeyNames } from "./access-keys";
import { workflowFacts } from "./api-metric-workflow";
import { db } from "./db";
import { visitKey } from "./demo-visit";
import { feedChoices } from "./feeds";
import { admitPaced, type Pace, type PaceLimit } from "./form-pace";
import { SOURCE_LABEL } from "./format";
import { hierarchyFlow, type FlowFigure, type HierarchyFlow } from "./hierarchy-flow-hook";
import { listHeadsUps } from "./heads-ups";
import { FLOW_STEPS, FLOW_WALK, gatherFlow, type FlowKind, type Gathered, type GatheredNode } from "./metric-flow-gather";
import { readOfferedNames } from "./offered-metrics";
import { offerTargetsTold } from "./offers";
import { writeOrganisationLog } from "./organisation-log";
import { organisationActor, organisationOfWorkspaceId } from "./organisations";
import { DEMO_WORKSPACE_ID } from "./team";
import { openRows } from "./sealed-columns";
import type { WidgetSettings } from "./types";
import { widgetMetricIds } from "./widget-metrics";
import { lastSignIn, SIGN_IN_WINDOW_MS } from "./workspace-export";
import { getMetrics, memberRows } from "./workspace-data";

export { FLOW_STEPS, type FlowKind } from "./metric-flow-gather";

/** The most boxes one answer holds. */
export const FLOW_BOXES = 200;

/** How often one person may ask in a minute, in one process: each ask reads a whole Organisation. */
export const FLOW_PER_MINUTE = 30;
/** How many of one person's asks may be under way at once. */
const FLOW_AT_ONCE = 2;
/** What all demo visitors together may ask: a fresh cookie gives a fresh visit, so visits alone bound nothing. */
const DEMO_AT_ONCE = 10;
const DEMO_PER_MINUTE = 300;
const paces = new Map<string, Pace>();

/** Asked too often; `retryAfter` is the seconds to wait. The page shows the words, the API answers 429 `rate_limited`. */
export class FlowLimit extends Refused {
  constructor(message: string, readonly retryAfter: number) {
    super(message);
  }
}

/** What one ask counts against. In the demo every visitor acts as the same made-up people, so each visit has its own pace
 * (only the visit's hash is kept), under one ceiling for the whole demo. */
export function flowPaces(actor: Pick<Actor, "workspaceId" | "personId">, visit?: string | null): PaceLimit[] {
  const person = `${actor.workspaceId} ${actor.personId}`;
  const own = (key: string): PaceLimit => ({ key, atOnce: FLOW_AT_ONCE, perMinute: FLOW_PER_MINUTE, busyRetry: 2 });
  if (actor.workspaceId !== DEMO_WORKSPACE_ID || !visit) return [own(person)];
  return [own(`${person} ${visitKey(visit)}`), { key: "demo", atOnce: DEMO_AT_ONCE, perMinute: DEMO_PER_MINUTE, busyRetry: 2 }];
}

/** What all keys of one creator may ask together: a person can make many keys, so a pace per key alone bounds little. */
const CREATOR_KEYS_AT_ONCE = 4;
/** How many asks all of one creator's keys may begin in a minute. */
export const CREATOR_KEYS_PER_MINUTE = 90;

/** What one ask of an Access Key counts against: the key's own pace and one for all its creator's keys, both apart from the
 * creator's own, so a looping program does not block their page. In the demo also the ceiling of the whole demo. */
export function keyPaces(actor: { workspaceId: string; personId: string; key: { id: string } }): PaceLimit[] {
  const limits = [
    { key: `key ${actor.key.id}`, atOnce: FLOW_AT_ONCE, perMinute: FLOW_PER_MINUTE, busyRetry: 2 },
    { key: `keys ${actor.workspaceId} ${actor.personId}`, atOnce: CREATOR_KEYS_AT_ONCE, perMinute: CREATOR_KEYS_PER_MINUTE, busyRetry: 2 },
  ];
  return actor.workspaceId === DEMO_WORKSPACE_ID ? [...limits, { key: "demo", atOnce: DEMO_AT_ONCE, perMinute: DEMO_PER_MINUTE, busyRetry: 2 }] : limits;
}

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
  /** An Access Key box that is a connected assistant's; set only where the box is named. */
  assistant?: true;
  /** Where it stands in a Hierarchy (spec 0131), or that "People are asked" has no answer yet, in words. */
  note?: string;
  /** A Hierarchy box's figure; never sent to an Access Key. */
  figure?: FlowFigure;
};

/** A Metric's Where used: boxes, the lines between them, and what the limits left out: `left` lists it and `more` counts it.
 * `truncated`: the search stopped early, so there is more than that. */
export type MetricFlow = { nodes: FlowNode[]; edges: { from: string; to: string }[]; more: number; left: FlowNode[]; truncated?: true };

/** A box as it is cut, still carrying its gathering key; for a half of a split box, the key of the box it was split from; and for a
 * merged box, every box behind it with its count. None of the three leaves the core. */
export type CutNode = Omit<FlowNode, "id"> & { key: string; of?: string; behind?: ReadonlyMap<string, number>; /** Kept before the rest when the boxes are too many. */ first?: true };

/** The boxes behind a box, each with its count, so that two halves of one are not counted twice. */
const originals = (box: CutNode) => new Map(box.behind ?? [[box.of ?? box.key, box.count]]);
const total = (counts: Map<string, number>) => [...counts.values()].reduce((sum, n) => sum + n, 0);

/** Puts unseen boxes of one kind with the same lines into one box with a count, until nothing more merges. */
export function collapseUnseen(nodes: CutNode[], edges: [string, string][]): { nodes: CutNode[]; edges: [string, string][] } {
  const behind = new Map(nodes.map((n) => [n.key, originals(n)]));
  for (;;) {
    const into = new Map<string, string>();
    const first = new Map<string, CutNode>();
    const before = new Map<string, string[]>();
    const after = new Map<string, string[]>();
    const index = (map: Map<string, string[]>, at: string, other: string) => { const list = map.get(at); if (list) list.push(other); else map.set(at, [other]); };
    for (const [from, to] of edges) { index(before, to, from); index(after, from, to); }
    for (const n of nodes) {
      if (!n.unseen) continue;
      const like = JSON.stringify([n.column, n.step, n.kind, n.elsewhere, n.workspaceName, before.get(n.key)?.sort() ?? [], after.get(n.key)?.sort() ?? []]);
      const kept = first.get(like);
      if (!kept) { first.set(like, n); continue; }
      const counts = behind.get(kept.key)!;
      for (const [of, count] of behind.get(n.key)!) counts.set(of, count);
      kept.behind = counts;
      kept.count = total(counts);
      into.set(n.key, kept.key);
    }
    if (!into.size) return { nodes, edges };
    nodes = nodes.filter((n) => !into.has(n.key));
    edges = [...new Map(edges.map(([a, b]) => [into.get(a) ?? a, into.get(b) ?? b] as [string, string]).map((e) => [e.join(">"), e])).values()];
  }
}

/** A grey box fed both by an Offered Metric the person is told the Offer of and by one they are not becomes several, one for each way
 * in, so that a shared box cannot say where the untold one went. What they feed is split in the same way, and the difference is kept
 * across later Offers. Apart from that, a grey box of another Workspace is named only when every Offer behind its lines, as drawn, is
 * one the person is told about. Halves that are then more than `FLOW_STEPS` steps on, and what only they feed, come back in `past`.
 * `crossed` holds the Offers behind each line that carries an Offered Metric; `told` the Workspace name of each Offer told. */
export function splitByTold(nodes: CutNode[], edges: [string, string][], crossed: ReadonlyMap<string, string[]>, told: ReadonlyMap<string, string>): { nodes: CutNode[]; edges: [string, string][]; past: CutNode[] } {
  // What leads to each box: the Offers crossed on the way, as told (t) or not (u), a run of the same kind written once.
  // "" is a way in that crossed none. "!" in front: the way left this Workspace by an Offer not told, so it never leads back
  // into it (null: there is no such line).
  const away = new Set(nodes.filter((n) => n.elsewhere).map((n) => n.key));
  const through = (from: string, to: string, side: string): string | null => {
    if (side.startsWith("!") && !away.has(to)) return null;
    const offers = crossed.get(`${from}>${to}`);
    if (!offers) return side;
    const flag = offers.every((id) => told.has(id)) ? "t" : "u";
    const left = side.startsWith("!") || (flag === "u" && !away.has(from) && away.has(to));
    const path = side.replace("!", "");
    // The length is bounded so that Offers going round in a circle end too.
    return (left ? "!" : "") + (path.endsWith(flag) ? path : path.slice(0, 7) + flag);
  };
  const led = new Set(edges.map(([, to]) => to));
  const sides = new Map<string, Set<string>>(nodes.map((n) => [n.key, new Set<string>(led.has(n.key) ? [] : [""])]));
  for (let grew = true; grew; ) {
    grew = false;
    for (const [from, to] of edges) {
      const into = sides.get(to)!;
      for (const side of sides.get(from)!) {
        const next = through(from, to, side);
        if (next !== null && !into.has(next)) { into.add(next); grew = true; }
      }
    }
  }
  const split = new Set(nodes.filter((n) => n.unseen && [...sides.get(n.key)!].filter(Boolean).length > 1).map((n) => n.key));
  const half = (key: string, side: string) => (split.has(key) ? `${key}#${side}` : key);
  const lines = new Map<string, { line: [string, string]; offers?: string[] }>();
  for (const [from, to] of edges)
    for (const side of sides.get(from)!) {
      const next = through(from, to, side);
      if (next === null) continue;
      const line: [string, string] = [half(from, side), half(to, next)];
      lines.set(line.join(">"), { line, offers: crossed.get(`${from}>${to}`) });
    }
  // A box that no permitted way reaches is not there.
  const halves = nodes.filter((n) => sides.get(n.key)!.size > 0).flatMap((n) => (split.has(n.key) ? [...sides.get(n.key)!].map((side) => ({ ...n, key: half(n.key, side), of: n.key })) : [{ ...n }]));
  const byKey = new Map(halves.map((n) => [n.key, n]));
  // The Offers into its Workspace behind each box's lines: a line that carries an Offered Metric has its own, a line inside a
  // Workspace hands on what led to its source. An Offer's own box lies in another Workspace and takes nothing over.
  const behind = new Map<string, Set<string>>(halves.map((n) => [n.key, new Set<string>()]));
  for (let grew = true; grew; ) {
    grew = false;
    for (const { line: [from, to], offers } of lines.values()) {
      if (byKey.get(to)!.kind === "offer") continue;
      const into = behind.get(to)!;
      for (const id of offers ?? behind.get(from)!) if (!into.has(id)) { into.add(id); grew = true; }
    }
  }
  for (const n of halves) {
    const offers = [...behind.get(n.key)!];
    if (n.unseen && n.elsewhere && offers.length && offers.every((id) => told.has(id))) n.workspaceName = told.get(offers[0]);
  }
  // A half is as many steps on as what leads to it, not as what led to the whole box. Steps only rise, and a rise is handed on.
  const feeders = new Map<string, string[]>();
  for (const { line: [from, to] } of lines.values()) feeders.set(to, [...(feeders.get(to) ?? []), from]);
  for (let rose = split.size > 0; rose; ) {
    rose = false;
    for (const n of halves) {
      if (n.column !== 3 || n.step === undefined || !feeders.has(n.key)) continue;
      const step = Math.min(FLOW_WALK, 1 + Math.min(...feeders.get(n.key)!.map((k) => byKey.get(k)!.step ?? 0)));
      if (step > n.step) { n.step = step; rose = true; }
    }
  }
  const past = new Set(halves.filter((n) => n.column === 3 && n.step !== undefined && n.step > FLOW_STEPS).map((n) => n.key));
  for (let size = -1; past.size && size !== past.size; ) {
    size = past.size;
    for (const [to, from] of feeders) if (from.every((k) => past.has(k))) past.add(to);
  }
  return {
    nodes: halves.filter((n) => !past.has(n.key)),
    edges: [...lines.values()].map((l) => l.line).filter(([a, b]) => !past.has(a) && !past.has(b)),
    past: halves.filter((n) => past.has(n.key)),
  };
}

/** How many steps from `start` each thing is, breadth first. */
function stepsFrom(start: string, after: ReadonlyMap<string, string[]>): Map<string, number> {
  const steps = new Map([[start, 0]]);
  const queue = [start];
  for (let i = 0; i < queue.length; i++)
    for (const next of after.get(queue[i]) ?? [])
      if (!steps.has(next)) { steps.set(next, steps.get(queue[i])! + 1); queue.push(next); }
  return steps;
}

/** The steps of both walks over the lines this person may be shown, by Metric box key. Up, a line that takes a Metric of this
 * Workspace into another says it was offered there, so it needs that Offer told. Down, a way that left this Workspace by an Offer
 * not told never leads back into it: what reads it there, and all that shows that, would say where the Offer went. In a circle an
 * input is also read from the centre: where only such a way reaches it, nothing further is followed from it, and it is one of `untold`. */
function permittedSteps(centre: string, graph: Gathered, told: ReadonlyMap<string, string>): { up: Map<string, number>; down: Map<string, number>; untold: Set<string> } {
  const after = new Map<string, string[]>();
  const link = (from: string, to: string) => { const list = after.get(from); if (list) list.push(to); else after.set(from, [to]); };
  for (const l of graph.upstream) if (!l.offer || told.has(l.offer)) link(l.to, l.from);
  const up = stepsFrom(centre, after);
  after.clear();
  // Twice each Metric: as it is, and marked "!" where the way there left this Workspace by an Offer not told.
  for (const l of graph.downstream) {
    link(l.from, l.offer && !told.has(l.offer) ? `!${l.to}` : l.to);
    if (!l.home) link(`!${l.from}`, `!${l.to}`);
  }
  const whole = stepsFrom(centre, after);
  const untold = new Set(graph.nodes.flatMap((n) => (n.kind === "metric" && n.column === 1 && !whole.has(n.key) ? [n.key] : [])));
  for (const key of untold) after.delete(`!${key}`);
  const down = new Map<string, number>();
  for (const [state, steps] of stepsFrom(centre, after)) {
    const key = state.replace("!", "");
    down.set(key, Math.min(steps, down.get(key) ?? steps));
  }
  return { up, down, untold };
}

const numbered = (box: CutNode, id: string): FlowNode => {
  const n: Omit<CutNode, "key"> & { key?: string } = { ...box };
  delete n.key;
  delete n.of;
  delete n.behind;
  delete n.first;
  return { id, ...n };
};

function shuffle<T>(list: T[]): T[] {
  for (let i = list.length - 1; i > 0; i--) { const j = randomInt(i + 1); [list[i], list[j]] = [list[j], list[i]]; }
  return list;
}

/** What is left out, as a list without lines: named things by column, kind and name, then unseen ones added up by kind and
 * Workspace. Nothing about its order or its ids comes from the database. */
function leftOut(boxes: CutNode[]): FlowNode[] {
  const grouped = new Map<string, CutNode>();
  const behind = new Map<string, Map<string, number>>();
  for (const box of boxes.filter((b) => b.unseen)) {
    const like = JSON.stringify([box.column, box.kind, box.elsewhere ?? false, box.workspaceName ?? ""]);
    const kept = grouped.get(like);
    if (kept) {
      const counts = behind.get(like)!;
      for (const [of, count] of originals(box)) counts.set(of, count);
      kept.count = total(counts);
    } else {
      behind.set(like, originals(box));
      const first = { ...box };
      delete first.step;
      grouped.set(like, first);
    }
  }
  const order = (a: CutNode, b: CutNode) => a.column - b.column || a.kind.localeCompare(b.kind) || (a.name ?? a.workspaceName ?? "").localeCompare(b.name ?? b.workspaceName ?? "");
  const named = shuffle(boxes.filter((b) => !b.unseen)).sort(order);
  return [...named, ...[...grouped.entries()].sort(([a, x], [b, y]) => order(x, y) || a.localeCompare(b)).map(([, box]) => box)].map((box, i) => numbered(box, `m${i + 1}`));
}

/** Keeps the boxes nearest the Metric, up to `FLOW_BOXES`, numbers them, and lists what was left out, with `far`. Within a column and step,
 * named boxes come first and unseen ones by kind, count and what feeds them, never by the order of their database ids. */
export function boundFlow(nodes: CutNode[], edges: [string, string][], far: CutNode[], limit = FLOW_BOXES): MetricFlow {
  const near = [2, 1, 3, 4, 5];
  const rank = (n: CutNode) => (n.column === 2 ? 0 : n.first ? 1 : 2);
  const place = (a: CutNode, b: CutNode) => rank(a) - rank(b) || near.indexOf(a.column) - near.indexOf(b.column) || (a.step ?? 0) - (b.step ?? 0) || Number(Boolean(a.unseen)) - Number(Boolean(b.unseen));
  const before = new Map<string, string[]>();
  for (const [from, to] of edges) before.set(to, [...(before.get(to) ?? []), from]);
  // Unseen boxes are shuffled first, so what still ties after sorting says nothing either.
  const shuffled = shuffle(nodes.filter((n) => n.unseen));
  const ordered = [...nodes.filter((n) => !n.unseen), ...shuffled].sort(place);
  const at = new Map<string, number>();
  // One group at a time, so that what feeds a box is mostly placed already.
  for (let start = 0, end = 0; start < ordered.length; start = end) {
    while (end < ordered.length && !place(ordered[start], ordered[end])) end++;
    if (ordered[start].unseen) {
      const fed = (n: CutNode) => (before.get(n.key) ?? []).map((k) => at.get(k) ?? ordered.length).sort((a, b) => a - b).join();
      const group = ordered.slice(start, end).sort((a, b) => a.kind.localeCompare(b.kind) || a.count - b.count || fed(a).localeCompare(fed(b)));
      ordered.splice(start, group.length, ...group);
    }
    for (let i = start; i < end; i++) at.set(ordered[i].key, i);
  }
  const kept = ordered.slice(0, limit);
  const lines = edges.flatMap(([a, b]) => { const from = at.get(a), to = at.get(b); return from !== undefined && to !== undefined && from < limit && to < limit ? [[from, to]] : []; });
  const left = leftOut([...ordered.slice(limit), ...far]);
  return {
    nodes: kept.map((box, i) => numbered(box, `n${i + 1}`)),
    edges: lines.sort(([a, b], [c, d]) => a - c || b - d).map(([a, b]) => ({ from: `n${a + 1}`, to: `n${b + 1}` })),
    more: left.reduce((sum, n) => sum + n.count, 0),
    left,
  };
}

/** Where a Metric's numbers come from and where it is used, as this person may see it. For a Member, Admin or Owner signed in as
 * themselves who may see the Metric. A Guest, an Access Key and anything acting through one get nothing, and every refusal reads
 * the same, naming nothing. Paced per person (`FLOW_PER_MINUTE`);
 * `visit` is a demo visit's id, so one visitor cannot hold the others back. */
export async function metricFlow(actor: Actor, metricId: number, visit?: string | null): Promise<MetricFlow> {
  if (actor.key || actor.viaKey || !Number.isSafeInteger(metricId)) throw new Forbidden();
  const pace = admitPaced(paces, flowPaces(actor, visit), Date.now());
  if (!pace.ok) throw new FlowLimit(pace.message, pace.retryAfter);
  try {
    return await asked(actor, metricId);
  } finally {
    pace.done();
  }
}

/** The same answer for a person's Access Key (the API and MCP): the creator's own cut, within what the key may read. It needs the
 * scope "metrics:read" and is paced per key. A key is sent no Access Key names, no offered inputs and no Workspace an Offer goes
 * to, and Dashboards, decks and Alerts are named only with the scope that reads them (`dashboards:read`, `decks:read`, `alerts:write`); without it they stay boxes of a kind and a count. */
export async function metricFlowWithKey(actor: KeyActor, slug: unknown): Promise<MetricFlow> {
  assertScope(actor, "metrics:read");
  const creator = creatorOf(actor);
  const pace = admitPaced(paces, keyPaces(actor), Date.now());
  if (!pace.ok) throw new FlowLimit(pace.message, pace.retryAfter);
  try {
    const metric = (await getMetrics(creator.workspaceId)).find((m) => m.slug === slug);
    // A Metric that is missing is refused the same way as one the creator does not see.
    return await asked(creator, metric?.id ?? -1, actor.key.scopes);
  } finally {
    pace.done();
  }
}

/** `scopes` are those of the Access Key asking, or undefined for a person in the app. */
async function asked(actor: Actor, metricId: number, scopes?: readonly string[]): Promise<MetricFlow> {
  const ws = actor.workspaceId;
  const me = actor.personId;
  // The role as it is stored now, never as the Actor claims it.
  const role = (await memberRows(ws, true)).find((m) => m.user_id === me)?.role;
  if (role !== "owner" && role !== "admin" && role !== "member") throw new Forbidden();
  const metrics = await getMetrics(ws);
  // Sight first, so a Metric that is missing and one the person does not see take the same path.
  const sight = await visibleSight(ws, me, metrics);
  const { dashboards, decks } = sight;
  // A key is outside the members: what is calculated from offered numbers not opened beyond them is not its to read.
  const programs = scopes ? await visibleToPrograms(ws, me, metrics) : undefined;
  const seen = programs ? new Set([...sight.seen].filter((id) => programs.has(id))) : sight.seen;
  const centre = metrics.find((m) => m.id === metricId);
  if (!centre || !seen.has(centre.id)) throw new Forbidden();
  const graph = await gatherFlow(metricId, me);
  if (!graph) throw new Forbidden();
  const may = (scope: Scope) => !scopes || scopes.includes(scope);
  return cut(actor, role, graph, { metrics, centre, seen, forKey: Boolean(scopes), dashboards: may("dashboards:read") ? dashboards : [], decks: may("decks:read") ? decks : [], alerts: may("alerts:write"), saved: may("dashboards:read") });
}

type Sight = {
  metrics: Awaited<ReturnType<typeof getMetrics>>;
  centre: Awaited<ReturnType<typeof getMetrics>>[number];
  seen: Set<number>;
  dashboards: Awaited<ReturnType<typeof visibleSight>>["dashboards"];
  decks: Awaited<ReturnType<typeof visibleSight>>["decks"];
  forKey: boolean;
  alerts: boolean;
  /** Saved widgets are read with Dashboards: a key without that scope gets no name of a saved analysis. */
  saved: boolean;
};

async function cut(actor: Actor, role: string, graph: Gathered, sight: Sight): Promise<MetricFlow> {
  const ws = actor.workspaceId;
  const me = actor.personId;
  const { metrics, centre, seen } = sight;
  const own = (n: GatheredNode) => n.workspaceId === ws;

  // Offers: a target is named only to those the Offers list names it to, and never to a key: not on its box, nor on the boxes there.
  const offers = sight.forKey ? new Map<string, string>() : await offerTargetsTold(actor, [...graph.nodes.flatMap((n) => (n.kind === "offer" ? [n.ref as string] : [])), ...graph.upstream.flatMap((l) => l.offer ?? [])], { metrics, seen });
  // Offered inputs: named, with their Workspace, to whoever is served the offered number.
  // Never read for a key: the number it would name belongs to another Workspace.
  const elsewhere = sight.forKey ? [] : [...graph.nodes, ...graph.far].filter((n) => n.kind === "metric" && n.column === 1 && !own(n)).map((n) => n.ref as number);
  const offered: Awaited<ReturnType<typeof readOfferedNames>> = {};
  for (let at = 0; at < elsewhere.length; at += 200) Object.assign(offered, await readOfferedNames(actor, elsewhere.slice(at, at + 200)));
  const feeds = new Map((await feedChoices(actor)).map((f) => [f.id, f.name]));
  // A key is never told the names of Access Keys.
  const keys = !sight.forKey && graph.nodes.some((n) => n.kind === "access-key") ? await submittingKeyNames(actor, centre.id) : {};
  const workflow = graph.nodes.some((n) => n.kind === "workflow") ? (await workflowFacts(actor, centre)).workflow : null;

  // Steps are those of the ways this person may be shown, so a shorter way that is not shown cannot be read off them.
  const centreKey = `metric:${centre.id}`;
  const { up, down, untold } = permittedSteps(centreKey, graph, offers);
  const near: GatheredNode[] = [];
  const far: GatheredNode[] = [];
  for (const n of [...graph.nodes, ...graph.far]) {
    if (n.kind !== "metric" || n.column === 2) { near.push(n); continue; }
    const step = (n.column === 1 ? up : down).get(n.key);
    if (step !== undefined && step <= FLOW_WALK) (step > FLOW_STEPS ? far : near).push({ ...n, step });
  }
  const truncated = graph.full || [...up.values(), ...down.values()].some((step) => step > FLOW_WALK);

  // Widget titles only for the Dashboards the person sees.
  const titled = graph.nodes.filter((n) => (n.kind === "dashboard" || n.kind === "analysis") && own(n));
  const widgetIds = titled.flatMap((n) => (n.kind === "analysis" ? [n.ref as number] : sight.dashboards.some((d) => d.id === n.ref) ? n.widgets ?? [] : []));
  type WidgetRow = { id: number; dashboard_id: number | null; title: string | null; metric_ids: number[] | null; settings: WidgetSettings | null };
  const rows: WidgetRow[] = [];
  for (let at = 0; at < widgetIds.length; at += 200) {
    const { data, error } = await db().from("widgets").select("id, dashboard_id, title, metric_ids, settings").eq("workspace_id", ws).in("id", widgetIds.slice(at, at + 200));
    if (error) throw new Error("Where this Metric is used could not be read. Try again in a moment.");
    rows.push(...((await openRows("widgets", ws, data)) as WidgetRow[]));
  }
  const widgets = new Map(rows.map((w) => [w.id, w]));
  // A title is free text and may name what the widget draws, so it is shown only when the person sees every Metric the widget names.
  const titleOf = (id: number, fallback: string) => {
    const w = widgets.get(id);
    return w?.title && widgetMetricIds(w.metric_ids ?? [], w.settings ?? {}).every((m) => seen.has(m)) ? w.title : fallback;
  };

  // A widget that names no Metric is a use only where it draws one the person sees: otherwise its line would tell them the Tag, Rating
  // or period of a Metric they do not see.
  const draws = (widget: number) => graph.byMatch.get(widget)?.some((id) => seen.has(id)) ?? true;

  const show = (n: GatheredNode): Partial<FlowNode> | null => {
    switch (n.kind) {
      case "metric": {
        if (!own(n)) {
          const named = n.column === 1 ? offered[n.ref as number] : null;
          return named ? { name: named.name, workspaceName: named.source } : null;
        }
        const m = metrics.find((x) => x.id === n.ref);
        return m && seen.has(m.id) ? { name: m.name, link: { id: m.id, slug: m.slug }, ...(m.hidden_from_lists ? { hidden: true as const } : {}) } : null;
      }
      case "asked": return { name: "People are asked", ...(n.unanswered ? { note: "No answer yet" } : {}) };
      case "import": return { name: "Imported" };
      case "connection": return { name: SOURCE_LABEL[n.way!] };
      case "feed": {
        const name = feeds.get(n.ref as string);
        return name === undefined ? null : { name, ...(role === "member" ? {} : { link: { id: n.ref! } }) };
      }
      case "access-key": return keys[n.ref as number] === undefined ? null : { name: keys[n.ref as number], ...(n.assistant ? { assistant: true as const } : {}) };
      case "workflow": return workflow && workflow.id === n.ref ? { name: workflow.name, link: { id: workflow.id } } : null;
      case "dashboard": {
        const d = own(n) ? sight.dashboards.find((x) => x.id === n.ref) : undefined;
        return d ? { name: d.name, link: { id: d.id }, widgets: (n.widgets ?? []).filter(draws).map((id) => titleOf(id, "Widget")) } : null;
      }
      case "analysis": {
        // A saved analysis in My Widgets has a person and no Dashboard: theirs alone, and it has no page of its own to open.
        if (n.personId) return sight.saved && own(n) && n.personId === me ? { name: titleOf(n.ref as number, "Saved analysis") } : null;
        const dashboard = widgets.get(n.ref as number)?.dashboard_id;
        return own(n) && sight.dashboards.some((d) => d.id === dashboard) ? { name: titleOf(n.ref as number, "Pinned analysis"), link: { id: dashboard! } } : null;
      }
      case "deck": {
        const d = own(n) ? sight.decks.find((x) => x.id === n.ref) : undefined;
        return d ? { name: d.name, link: { id: d.id } } : null;
      }
      case "alert": return sight.alerts && own(n) && n.personId === me ? { name: "Your Alert", link: { id: n.ref! } } : null;
      case "analysis-canvas": return { name: "Your Analysis Canvas" };
      case "offer": {
        const name = offers.get(n.ref as string);
        return name === undefined ? null : { name, workspaceName: name };
      }
      default: return null;
    }
  };

  // Lines up are drawn again from the permitted ones, so no gathered line into a Metric on the way up stays: in a circle, one from the
  // Metric itself would say it was offered there. A line between calculated Metrics starts before the last step. No line leads on from
  // an input that only an Offer not told makes a reader of the Metric.
  const column = new Map(graph.nodes.map((n) => [n.key, n.column]));
  const drawn = new Set(near.map((n) => n.key));
  let edges: [string, string][] = [
    ...graph.edges.filter(([from, to]) => !(column.get(from) === 1 && column.get(to)! < 3 && up.has(from)) && !(column.get(to) === 1 && from.startsWith("metric:")) && !(column.get(to) === 3 && (down.get(from) ?? 0) >= FLOW_STEPS) && !(column.get(to)! >= 3 && untold.has(from))),
    ...graph.upstream.flatMap((l): [string, string][] => ((!l.offer || offers.has(l.offer)) && (up.get(l.to) ?? FLOW_STEPS) < FLOW_STEPS ? [[l.from, l.to]] : [])),
  ];
  edges = [...new Map(edges.map((e) => [e.join(">"), e])).values()];
  // Lines from a Tag or "all" widget stay only from Metrics the person sees; a use left with nothing leading to it goes too.
  edges = edges.filter(([a, b]) => !graph.matched.has(`${a}>${b}`) || seen.has(Number(a.slice("metric:".length))));
  const gone = new Set<string>(graph.nodes.filter((n) => n.kind === "metric" && !drawn.has(n.key)).map((n) => n.key));
  const fed = new Set(graph.edges.map(([, to]) => to));
  for (let size = -1; size !== gone.size; ) {
    size = gone.size;
    edges = edges.filter(([a, b]) => !gone.has(a) && !gone.has(b));
    const led = new Set(edges.map(([, to]) => to));
    for (const n of near) if (n.column >= 4 && fed.has(n.key) && !led.has(n.key)) gone.add(n.key);
  }

  // The one cut of a gathered thing, drawn or only listed.
  const cutOne = (n: GatheredNode): CutNode => {
    const shown = show(n);
    // Which Workspace a nameless box is in is decided afterwards, from the lines that remain (`splitByTold`).
    const away = !own(n) ? { elsewhere: true as const } : {};
    return { key: n.key, kind: n.kind, column: n.column, ...(n.step === undefined ? {} : { step: n.step }), count: 1, ...away, ...(shown ?? { unseen: true as const }) };
  };
  // Another person's Analysis Canvas is their private working set: no box at all, not even a grey one. (Another person's saved
  // analyses are never gathered.)
  const nodes = near.filter((n) => !gone.has(n.key) && !(n.kind === "analysis-canvas" && !(own(n) && n.personId === me))).map(cutOne);
  const kept = new Set(nodes.map((n) => n.key));
  edges = edges.filter(([a, b]) => kept.has(a) && kept.has(b));

  // Heads-ups are worked out per person, so only the person's own are gathered, here.
  const heads = (await listHeadsUps(actor, sight.forKey ? { audience: "beyond" } : {})).filter((h) => (h.metrics as number[]).includes(centre.id));
  if (heads.length) {
    nodes.push({ key: "heads-up", kind: "heads-up", column: 4, count: heads.length, name: "Heads-ups" });
    edges.push([`metric:${centre.id}`, "heads-up"]);
  }

  const split = splitByTold(nodes, edges, graph.crossed, offers);
  // A Dashboard names only the widgets that draw it by a line that is still there.
  const original = (key: string) => key.split("#")[0];
  const lines = new Set(split.edges.map(([a, b]) => `${original(a)}>${original(b)}`));
  for (const box of split.nodes) {
    if (!box.widgets) continue;
    const ids = graph.nodes.find((n) => n.key === original(box.key))!.widgets ?? [];
    box.widgets = ids.filter((id) => draws(id) && graph.drawnBy.get(id)!.some((m) => lines.has(`metric:${m}>${original(box.key)}`) || lines.has(`metric:${m}>analysis:${id}`))).map((id) => titleOf(id, "Widget"));
  }
  const collapsed = collapseUnseen(split.nodes, split.edges);
  // Past the last step only Metrics are ever listed, without a Workspace: anything more would say there is a shorter way there.
  const past = split.past.filter((n) => n.kind === "metric").map((n) => { const box = { ...n }; delete box.workspaceName; return box; });
  // A Hierarchy cell's place (ee/hierarchies), already cut with `seen`. Added after the steps are counted: the way up
  // goes to the top. A key is given no figures and no name it does not see a cell of, whoever its creator is.
  const tree = await hierarchyFlow({ workspaceId: ws, personId: me, metricId: centre.id, seen, admin: !sight.forKey && role !== "member", figures: !sight.forKey });
  const boxes = hierarchyNodes(tree);
  return { ...boundFlow([...collapsed.nodes, ...boxes], [...collapsed.edges, ...(tree?.edges ?? [])], [...far.map(cutOne), ...past]), ...(truncated ? { truncated: true as const } : {}) };
}

/** The Hierarchy's boxes as cut boxes; the Hierarchy and the way up are kept first when there are too many. */
function hierarchyNodes(tree: HierarchyFlow | null): CutNode[] {
  return (tree?.boxes ?? []).map((b) => ({ ...b, count: 1, ...(b.kind === "item-below" ? {} : { first: true as const }) }));
}

const STRUCTURE_REFUSED = "Only an Organisation Admin may do that.";
/** Refused when the sign-in is older than 10 minutes. */
export const STRUCTURE_SIGN_IN = "To see the structure, sign in again. It needs a sign-in from the last 10 minutes.";

/** The Organisation of the Metric when this person, signed in as themselves, administers it; else Forbidden. The operator
 * administers only the Installation's own implicit Organisation (`organisationActor`). */
async function structureAdmin(actor: Actor, metricId: number): Promise<{ organisationId: string; workspaceId: string }> {
  if (actor.key || actor.viaKey || actor.workspaceId === DEMO_WORKSPACE_ID || !Number.isSafeInteger(metricId)) throw new Forbidden(STRUCTURE_REFUSED);
  const { data, error } = await db().from("metrics").select("workspace_id").eq("id", metricId).maybeSingle();
  if (error) throw new Error("Where this Metric is used could not be read. Try again in a moment.");
  const organisationId = data ? (await organisationOfWorkspaceId(data.workspace_id as string)).id : null;
  if (!organisationId) throw new Forbidden(STRUCTURE_REFUSED);
  await organisationActor(actor, organisationId);
  return { organisationId, workspaceId: data!.workspace_id as string };
}

/** Whether to offer the structure view of this Metric to this person. */
export async function mayAskStructure(actor: Actor, metricId: number): Promise<boolean> {
  try {
    await structureAdmin(actor, metricId);
    return true;
  } catch (e) {
    if (e instanceof Forbidden) return false;
    throw e;
  }
}

/** The structure view (`shape: "structure"` in spec 0120) for an Organisation Admin: every box by kind, Workspace name and count,
 * and nothing else. No name, id or link of anything inside a Workspace leaves here. It needs a sign-in from the last 10 minutes
 * (the session and the account's last sign-in), and every ask is written to the Organisation Log before anything is answered. */
export async function metricFlowStructure(actor: Actor, metricId: number, options: { sessionStartedAt: Date | null | undefined }, visit?: string | null): Promise<MetricFlow> {
  const { organisationId, workspaceId } = await structureAdmin(actor, metricId);
  const recent = (at: Date | null | undefined) => Boolean(at) && Date.now() - at!.getTime() <= SIGN_IN_WINDOW_MS;
  if (!recent(options.sessionStartedAt) || !recent(await lastSignIn(actor.personId))) throw new Refused(STRUCTURE_SIGN_IN);
  const pace = admitPaced(paces, flowPaces(actor, visit), Date.now());
  if (!pace.ok) throw new FlowLimit(pace.message, pace.retryAfter);
  try {
    // First the record, then the answer: a log that cannot be written refuses the ask.
    await writeOrganisationLog({ organisationId, kind: "Where used structure viewed", actorId: actor.personId, workspaceId });
    const graph = await gatherFlow(metricId, actor.personId);
    if (!graph) throw new Forbidden(STRUCTURE_REFUSED);
    // Counts only: every box of a Hierarchy counts here, whoever may see it, and no name or figure of it leaves.
    const cells = (await getMetrics(workspaceId)).map((m) => m.id);
    const tree = await hierarchyFlow({ workspaceId, personId: actor.personId, metricId, seen: new Set(cells), admin: true, figures: false, structure: true });
    return await structure(organisationId, graph, { workspaceId, metricId, tree });
  } finally {
    pace.done();
  }
}

async function structure(organisationId: string, graph: Gathered, hierarchy: { workspaceId: string; metricId: number; tree: HierarchyFlow | null }): Promise<MetricFlow> {
  const { data, error } = await db().from("workspaces").select("id, name").eq("organisation_id", organisationId);
  if (error) throw new Error("Where this Metric is used could not be read. Try again in a moment.");
  const names = new Map((data ?? []).map((w) => [w.id as string, String(w.name)]));
  const groupOf = (n: GatheredNode) => `${n.column}:${n.kind}:${n.workspaceId}`;
  // One box for each column, kind and Workspace. Analysis Canvases are somebody's private working set and are left out.
  const grouped = (from: GatheredNode[]) => {
    const boxes = new Map<string, CutNode>();
    for (const n of from) {
      if (n.kind === "analysis-canvas") continue;
      const box = boxes.get(groupOf(n));
      if (box) box.count++;
      else boxes.set(groupOf(n), { key: groupOf(n), kind: n.kind, column: n.column, count: 1, unseen: true, workspaceName: names.get(n.workspaceId) ?? "" });
    }
    return [...boxes.values()];
  };
  const keys = new Map(graph.nodes.filter((n) => n.kind !== "analysis-canvas").map((n) => [n.key, groupOf(n)]));
  const edges = new Map<string, [string, string]>();
  for (const [a, b] of graph.edges) {
    const from = keys.get(a), to = keys.get(b);
    if (from && to && from !== to) edges.set(`${from}>${to}`, [from, to]);
  }
  const groups = new Map<string, CutNode>();
  const groupKeys = new Map([[`metric:${hierarchy.metricId}`, keys.get(`metric:${hierarchy.metricId}`) ?? ""]]);
  for (const b of hierarchy.tree?.boxes ?? []) {
    const key = `${b.column}:${b.kind}:${hierarchy.workspaceId}`;
    groupKeys.set(b.key, key);
    const box = groups.get(key);
    if (box) box.count++;
    else groups.set(key, { key, kind: b.kind, column: b.column, count: 1, unseen: true, workspaceName: names.get(hierarchy.workspaceId) ?? "" });
  }
  for (const [a, b] of hierarchy.tree?.edges ?? []) {
    const from = groupKeys.get(a), to = groupKeys.get(b);
    if (from && to && from !== to) edges.set(`${from}>${to}`, [from, to]);
  }
  return { ...boundFlow([...grouped(graph.nodes), ...groups.values()], [...edges.values()], grouped(graph.far)), ...(graph.truncated ? { truncated: true as const } : {}) };
}
