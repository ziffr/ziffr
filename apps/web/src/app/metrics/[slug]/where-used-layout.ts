// Where used (GLOSSARY): which boxes of a Metric's flow are on screen, how each is worded and linked, and where it sits in the chart.
// Pure, and it works only on what `metricFlow` already cut to this person: it adds no name, id or link of its own.
import { formatValue } from "@ziffr/core/format";
import type { FlowKind, FlowNode, MetricFlow } from "@ziffr/core/metric-flow";
import { DEFAULT_NUMBER_STYLE, type NumberStyle } from "@ziffr/core/number-style";

/** Sizes of the drawn chart, in pixels: box, gap between columns, the toggle under an input and the slot a passing line takes. */
export const SIZE = { width: 184, gap: 40, box: 76, toggle: 44, row: 12, slot: 12, head: 8 } as const;

/** The kind of a box nobody is told the name of, one and several. */
const KIND: Record<FlowKind, [string, string]> = {
  metric: ["A Metric", "Metrics"],
  asked: ["People are asked", "ways of asking"],
  connection: ["A Channel", "Channels"], spreadsheet: ["A spreadsheet file", "spreadsheet files"],
  feed: ["A Feed", "Feeds"],
  import: ["An Import", "Imports"],
  "access-key": ["An Access Key", "Access Keys"],
  workflow: ["A Workflow", "Workflows"],
  dashboard: ["A Dashboard", "Dashboards"],
  analysis: ["An analysis", "analyses"],
  "analysis-canvas": ["An Analysis Canvas", "Analysis Canvases"],
  alert: ["An Alert", "Alerts"],
  "heads-up": ["A Heads-up", "Heads-ups"],
  deck: ["A Deck", "Decks"],
  offer: ["An Offer", "Offers"],
  hierarchy: ["A Hierarchy", "Hierarchies"],
  "added-up": ["An added-up figure", "added-up figures"],
  "item-below": ["An item below", "items below"],
};

/** The word under a named box, saying what it is. */
const NOUN: Record<FlowKind, string> = {
  metric: "Metric", asked: "", connection: "Channel", spreadsheet: "", feed: "Feed", import: "Import", "access-key": "Access Key",
  workflow: "Workflow", dashboard: "Dashboard", analysis: "Analysis", "analysis-canvas": "Analysis Canvas", alert: "Alert", "heads-up": "Heads-up", deck: "Deck", offer: "Offer", hierarchy: "Hierarchy", "added-up": "", "item-below": "",
};

/** The two lines of a box. An unseen one says its kind and count only; a Workspace is named only where the core named it. */
export function boxText(node: FlowNode, style: NumberStyle = DEFAULT_NUMBER_STYLE): { title: string; detail: string } {
  const away = node.elsewhere ? `in another Workspace${node.workspaceName ? ` (${node.workspaceName})` : ""}` : "";
  if (node.unseen) {
    const [one, many] = KIND[node.kind];
    const title = node.count > 1 ? `${node.count} ${many}` : one;
    // The structure view names the Workspace of every box, and says nothing about who may see what.
    if (node.workspaceName && !node.elsewhere) return { title, detail: `in ${node.workspaceName}` };
    return { title, detail: [node.count > 1 ? "You cannot see them" : "You cannot see it", away].filter(Boolean).join(", ") };
  }
  const title = node.name ?? KIND[node.kind][0];
  const noun = node.kind === "offer" ? "Offered to this Workspace" : node.assistant ? "Assistant" : NOUN[node.kind];
  const widgets = node.widgets?.length ? node.widgets.join(", ") : "";
  const where = node.kind === "offer" ? "" : away;
  const f = node.figure;
  const figure = f ? `${f.text ?? formatValue(f, f.value, style)}, ${f.period}` : "";
  return { title, detail: [node.hidden ? "Hidden" : "", noun, where, widgets, figure, node.note].filter(Boolean).join(" · ") };
}

/** The lines a text takes at about `wide` characters a line, broken at words as the browser does. */
function wrapped(text: string, wide: number): number {
  let lines = 1, used = 0;
  for (const word of text.split(" ")) {
    if (used && used + 1 + word.length > wide) { lines++; used = 0; }
    used += (used ? 1 : 0) + word.length;
    while (used > wide) { lines++; used -= wide; }
  }
  return lines;
}

/** Whether a box's second line is shown whole, over as many lines as it takes: a grey box, or one of another Workspace. A phone has
 * no hover to read what is cut off. */
export const showsWhole = (node: FlowNode) => Boolean(node.unseen || node.elsewhere || node.note);

/** A drawn box's height: the usual one, or more where its whole text needs it (20 px a title line, 16 px a detail line, 14 px around). */
export function boxHeight(node: FlowNode, style?: NumberStyle): number {
  if (!showsWhole(node)) return SIZE.box;
  const { title, detail } = boxText(node, style);
  return Math.max(SIZE.box, Math.min(2, wrapped(title, 20)) * 20 + wrapped(detail, 23) * 16 + 14);
}

/** What a click opens, or null for a box that opens nothing (every unseen one, and another Workspace's). `slug` is the Metric in the middle. */
export function hrefFor(node: FlowNode, slug: string): string | null {
  if (node.unseen) return null;
  const own = `/metrics/${encodeURIComponent(slug)}`;
  const id = node.link ? encodeURIComponent(String(node.link.id)) : null;
  switch (node.kind) {
    case "metric": return node.link?.slug ? `/metrics/${encodeURIComponent(node.link.slug)}` : null;
    case "dashboard": case "analysis": return id && `/dashboards/${id}`;
    case "deck": return id && `/decks/${id}`;
    case "workflow": return id && `/workflows?id=${id}`;
    case "feed": return id ? `/connectors/coming-in/feeds?feed=${id}` : "/connectors/coming-in/feeds";
    case "alert": return "/settings/alerts";
    case "hierarchy": case "added-up": case "item-below": return node.link ? `/hierarchies/items/${id}?number=${encodeURIComponent(node.link.slug ?? "")}` : null;
    case "analysis-canvas": return `/analyze?metric=${encodeURIComponent(slug)}`;
    case "heads-up": return "/analyze";
    case "import": case "spreadsheet": return `${own}?tab=history`;
    case "asked": case "connection": case "access-key": case "offer": return `${own}?tab=settings`;
  }
}

/** The words about what the chart leaves out: the button that opens its list, and the note where even the list is not whole. */
export function leftWords(flow: MetricFlow, opened: boolean): { button: string | null; note: string | null } {
  return {
    button: flow.more > 0 ? `And ${flow.more} more. ${opened ? "Hide" : "Show"} the list` : null,
    note: flow.truncated ? "There is even more than this: the search stops early, so not everything is shown or listed." : null,
  };
}

const isInput = (n: FlowNode) => n.column === 1 && n.step !== undefined;

/** The inputs one step further back than each input box: what its toggle opens. */
export function deeperInputs(flow: MetricFlow): Map<string, string[]> {
  const byId = new Map(flow.nodes.map((n) => [n.id, n]));
  const found = new Map<string, string[]>();
  for (const { from, to } of flow.edges) {
    const a = byId.get(from), b = byId.get(to);
    if (a && b && isInput(a) && isInput(b) && a.step! > b.step!) found.set(to, [...(found.get(to) ?? []), from]);
  }
  return found;
}

/** The boxes on screen: all but the inputs further back than the first step, which show once the box they feed is opened. */
export function visibleNodes(flow: MetricFlow, open: ReadonlySet<string>): FlowNode[] {
  const deeper = deeperInputs(flow);
  const shown = new Set(flow.nodes.filter((n) => !isInput(n) || n.step === 1).map((n) => n.id));
  for (const id of shown) if (open.has(id)) for (const next of deeper.get(id) ?? []) shown.add(next);
  return flow.nodes.filter((n) => shown.has(n.id));
}

/** The place of a box in left-to-right order: inputs furthest back first, calculated Metrics one step after another. */
const rank = (n: FlowNode) => (n.column === 1 ? 100 - (n.step ?? 1) : n.column === 3 ? 300 + (n.step ?? 1) : n.column * 100);

type Placed = { node: FlowNode; x: number; y: number; height: number };
export type Drawing = { boxes: Placed[]; lines: { key: string; path: string }[]; width: number; height: number };

/** Columns of boxes and the lines between them. A line that passes a column gets an empty slot there, so it never runs through a box. */
export function drawing(flow: MetricFlow, open: ReadonlySet<string>, style?: NumberStyle): Drawing {
  const nodes = visibleNodes(flow, open);
  const deeper = deeperInputs(flow);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const ranks = [...new Set(nodes.map(rank))].sort((a, b) => a - b);
  const columnOf = (id: string) => ranks.indexOf(rank(byId.get(id)!));
  const columns: string[][] = ranks.map((r) => nodes.filter((n) => rank(n) === r).map((n) => n.id));
  const edges = flow.edges.filter((e) => byId.has(e.from) && byId.has(e.to));
  const chains = edges.map(({ from, to }) => {
    const chain = [from];
    for (let c = columnOf(from) + 1; c < columnOf(to); c++) {
      const slot = `slot ${c} ${from}`;
      if (!columns[c].includes(slot)) columns[c].push(slot);
      chain.push(slot);
    }
    chain.push(to);
    return chain;
  });
  const box = (id: string) => boxHeight(byId.get(id)!, style);
  const height = (id: string) => (byId.has(id) ? box(id) + (deeper.has(id) ? SIZE.toggle : 0) : SIZE.slot);
  const at = new Map<string, { x: number; y: number }>();
  let bottom = 0;
  columns.forEach((ids, c) => {
    // Each box as near as the order allows to what feeds it, so lines cross less.
    const pull = (id: string) => {
      const ys = chains.flatMap((chain) => chain.slice(1).flatMap((next, i) => (next === id && at.has(chain[i]) ? [at.get(chain[i])!.y] : [])));
      return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : Number.MAX_SAFE_INTEGER;
    };
    const order = c === 0 ? ids : [...ids].sort((a, b) => pull(a) - pull(b));
    let y = SIZE.head;
    for (const id of order) {
      at.set(id, { x: c * (SIZE.width + SIZE.gap), y });
      y += height(id) + SIZE.row;
    }
    bottom = Math.max(bottom, y);
  });
  const middle = (id: string) => at.get(id)!.y + (byId.has(id) ? box(id) / 2 : SIZE.slot / 2);
  const lines = chains.map((chain, i) => {
    const { from, to } = edges[i];
    let path = `M ${at.get(from)!.x + SIZE.width} ${middle(from)}`;
    // Two boxes of one column (a pinned analysis on a Dashboard): the line bows out into the gap on their right.
    if (columnOf(from) === columnOf(to)) {
      const x = at.get(from)!.x + SIZE.width;
      path += ` C ${x + SIZE.gap} ${middle(from)}, ${x + SIZE.gap} ${middle(to)}, ${x} ${middle(to)}`;
    } else {
      for (let k = 1; k < chain.length; k++) {
        const x0 = at.get(chain[k - 1])!.x + SIZE.width, x1 = at.get(chain[k])!.x;
        path += ` C ${x0 + SIZE.gap / 2} ${middle(chain[k - 1])}, ${x1 - SIZE.gap / 2} ${middle(chain[k])}, ${x1} ${middle(chain[k])}`;
        if (k < chain.length - 1) path += ` L ${x1 + SIZE.width} ${middle(chain[k])}`;
      }
    }
    return { key: `${from} ${to}`, path };
  });
  return {
    boxes: nodes.map((node) => ({ node, ...at.get(node.id)!, height: height(node.id) })),
    lines,
    width: ranks.length * (SIZE.width + SIZE.gap),
    height: bottom,
  };
}

export type Row = { node: FlowNode; depth: number; from: string[] };

/** The same boxes as sections of an indented list, for a phone. A downstream box says what it is fed by when that is not the Metric alone. */
export function listSections(flow: MetricFlow, open: ReadonlySet<string>): { title: string; rows: Row[] }[] {
  const nodes = visibleNodes(flow, open);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const centre = nodes.find((n) => n.column === 2);
  const deeper = deeperInputs(flow);
  const row = (node: FlowNode, depth = 0): Row => {
    const feeders = flow.edges.filter((e) => e.to === node.id).flatMap((e) => byId.get(e.from) ?? []);
    const told = node.column > 2 && feeders.some((f) => f !== centre);
    return { node, depth, from: told ? feeders.map((f) => boxText(f).title) : [] };
  };
  const inputs: Row[] = [];
  const seen = new Set<string>();
  const walk = (node: FlowNode, depth: number) => {
    if (seen.has(node.id)) return;
    seen.add(node.id);
    inputs.push(row(node, depth));
    for (const id of deeper.get(node.id) ?? []) if (byId.has(id)) walk(byId.get(id)!, depth + 1);
  };
  for (const n of nodes) if (n.column === 1 && (n.step === undefined || n.step === 1)) walk(n, 0);
  const of = (column: number) => nodes.filter((n) => n.column === column);
  return [
    { title: "Where its numbers come from", rows: inputs },
    { title: "The Metric", rows: of(2).map((n) => row(n)) },
    { title: "Calculated from it", rows: of(3).sort((a, b) => (a.step ?? 1) - (b.step ?? 1)).map((n) => row(n, (n.step ?? 1) - 1)) },
    { title: "Where it is shown", rows: of(4).map((n) => row(n)) },
    { title: "Decks and Offers", rows: of(5).map((n) => row(n)) },
  ].filter((s) => s.rows.length > 0);
}
