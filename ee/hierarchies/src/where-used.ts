// Where used for a Hierarchy cell (spec 0120 and 0131; GLOSSARY: Where used, Hierarchy, Hierarchy Item, Hierarchy Number,
// Added-up figure, Own figure): the Hierarchy, item and number it belongs to, the added-up figures above that its value
// flows into, and the items directly below that add up into it. The core hands over what this person may see; an item out
// of sight is neither named nor counted. Ziffr Business License, see ../../LICENSE.
import { db } from "@ziffr/core/db";
import { yearStartOf } from "@ziffr/core/fiscal-year";
import { childrenIn } from "@ziffr/core/hierarchy-access";
import { registerHierarchyFlow, type FlowFigure, type HierarchyBox, type HierarchyFlow, type HierarchyFlowAsk } from "@ziffr/core/hierarchy-flow-hook";
import { periodLabel, periodStart, shiftPeriod, type Span } from "@ziffr/core/periods";
import { isNotApplicable } from "@ziffr/core/rating-reader";
import { scaleOf, stepLabel } from "@ziffr/core/rating-scale";
import { openRows } from "@ziffr/core/sealed-columns";
import type { Metric } from "@ziffr/core/types";
import { workspaceToday } from "@ziffr/core/workspace-clock";
import { getLatestObservations } from "@ziffr/core/workspace-data";
import { ownCountsAt, rollUpChanges } from "./rollup";
import { sumsSeenBy } from "./sums";
import { cellsOfItems, namesOf, placesOf } from "./table";

type NumberRow = { id: string; name: string; hierarchy_id: string; rule: string; period: Span; unit: string | null; unit_position: "before" | "after"; decimals: number; scale: Metric["scale"] };

/** Where one Metric sits in a Hierarchy, or null when it is no cell. The tree and the roll-up setting are those of the
 * number's last ended period, as the item's page shows it. */
export async function hierarchyWhereUsed(ask: HierarchyFlowAsk): Promise<HierarchyFlow | null> {
  const ws = ask.workspaceId;
  const { data: cell } = await db().from("metrics").select("hierarchy_item_id, hierarchy_number_id").eq("workspace_id", ws).eq("id", ask.metricId).maybeSingle().throwOnError();
  const itemId = cell?.hierarchy_item_id as string | null | undefined;
  const numberId = cell?.hierarchy_number_id as string | null | undefined;
  if (!itemId || !numberId) return null;
  const { data: stored } = await db().from("hierarchy_numbers").select("id, name, hierarchy_id, rule, period, unit, unit_position, decimals, scale").eq("workspace_id", ws).eq("id", numberId).is("removed_at", null).maybeSingle().throwOnError();
  if (!stored) return null;
  const [number] = (await openRows("hierarchy_numbers", ws, [stored as NumberRow])) as NumberRow[];
  const [{ data: hierarchyRow }, places, today, yearStart] = await Promise.all([
    db().from("hierarchies").select("id, name").eq("workspace_id", ws).eq("id", number.hierarchy_id).single().throwOnError(),
    placesOf(ws, number.hierarchy_id),
    workspaceToday(ws),
    yearStartOf(ws),
  ]);
  const [hierarchy] = (await openRows("hierarchies", ws, [hierarchyRow as { id: string; name: string }])) as { id: string; name: string }[];
  const start = shiftPeriod(periodStart(today, number.period, yearStart), number.period, -1);
  const addedUp = number.rule === "added_up";

  const children = childrenIn(places, `${start.slice(0, 7)}-01`);
  const parent = new Map<string, string>();
  for (const [p, list] of children) for (const c of list) parent.set(c, p);
  const above: string[] = [];
  for (let x = parent.get(itemId); x && x !== itemId && !above.includes(x); x = parent.get(x)) above.push(x);
  const belowIds = addedUp ? children.get(itemId) ?? [] : [];

  const cells = await cellsOfItems(ws, [itemId, ...above, ...belowIds]);
  const sees = new Set(cells.filter((c) => ask.seen.has(c.id)).map((c) => c.hierarchy_item_id));
  const mayName = (id: string) => ask.admin || sees.has(id);
  // Access flows down, so the way up stops at the first item out of sight.
  const path: string[] = [];
  for (const id of addedUp ? above : []) {
    if (!mayName(id)) break;
    path.push(id);
  }
  const shown = belowIds.filter(mayName);

  // Only the figures of cells they see are read. None for the structure view: whether an own figure is there would show
  // in its count of boxes, through the line that stops.
  const mine = new Map(cells.filter((c) => c.hierarchy_number_id === number.id && ask.seen.has(c.id)).map((c) => [c.hierarchy_item_id, c.id]));
  const ids = [...mine.values()];
  const [names, values, sums, rollUps] = await Promise.all([
    namesOf(ws, [itemId, ...path, ...shown]),
    ids.length && !ask.structure ? getLatestObservations(ws, { metricIds: ids, from: start, to: start }) : [],
    ask.figures && addedUp ? sumsSeenBy(ws, ask.personId, { numberId: number.id, itemIds: [itemId, ...path, ...shown], periodStarts: [start] }) : [],
    addedUp ? rollUpChanges(ws, [number.id]) : null,
  ]);
  const ownCounts = ownCountsAt(rollUps?.get(number.id) ?? [], start);
  const valueOf = new Map(values.filter((o) => o.period_start === start).map((o) => [o.metric_id, o.value]));
  const own = (id: string): number | null => {
    const value = valueOf.get(mine.get(id) ?? -1) ?? null;
    return isNotApplicable(value) ? null : value;
  };
  const sumOf = new Map(sums.map((s) => [s.itemId, s]));
  const scale = scaleOf(number.scale);
  const period = periodLabel(start, number.period, yearStart);
  const figure = (value: number | null | undefined): { figure?: FlowFigure } => {
    if (!ask.figures || value === null || value === undefined) return {};
    return { figure: { value, period, unit: number.unit ?? "", unit_position: number.unit_position, decimals: number.decimals, ...(scale ? { text: stepLabel(scale, value) } : {}) } };
  };
  const summed = (id: string) => { const s = sumOf.get(id); return s && !s.updating ? s.value : null; };
  const incomplete = (id: string) => {
    const s = sumOf.get(id);
    if (!s) return "";
    if (s.updating) return ", updating";
    return s.countIn !== null && s.countIn < s.countOf ? `, ${s.countIn} of ${s.countOf} in` : "";
  };
  const name = (id: string) => names.get(id) ?? "";
  const link = (id: string) => ({ id, slug: number.id });
  const label = (id: string) => `${name(id)}, ${number.name}`;
  // With the roll-up setting on, an item's own figure where given is what the level above adds up.
  const centreOwnCounts = shown.length > 0 && ownCounts && own(itemId) !== null;
  const centre = `metric:${ask.metricId}`;

  // What is below is said only where something below may be named: owning a cell alone must not reveal that there is any.
  const belowSaid = shown.length > 0;
  const boxes: HierarchyBox[] = [{
    key: "hierarchy", kind: "hierarchy", column: 4, name: hierarchy.name, link: link(itemId),
    note: belowSaid && summed(itemId) !== null ? `${label(itemId)} · added up from below${incomplete(itemId)}` : label(itemId),
    ...(belowSaid ? figure(summed(itemId)) : {}),
  }];
  const edges: [string, string][] = [[centre, "hierarchy"]];

  let from = centre;
  for (const [i, id] of path.entries()) {
    const key = `added-up:${id}`;
    const notes = ["Added up"];
    if (i === 0 && centreOwnCounts) notes.push(`takes ${name(itemId)}’s own figure`);
    else if (i === 0 && belowSaid) notes.push(`adds up what is below ${name(itemId)}, not its own figure`);
    // The level above takes this item's own figure instead, so the value goes no further.
    const stops = ownCounts && i < path.length - 1 && own(id) !== null;
    if (stops) notes.push(`the level above takes ${name(id)}’s own figure instead`);
    boxes.push({ key, kind: "added-up", column: 3, step: i + 1, name: label(id), link: link(id), note: notes.join(" · ") + incomplete(id), ...figure(summed(id)) });
    edges.push([from, key]);
    from = key;
    if (stops) break;
  }

  for (const id of shown) {
    const key = `item-below:${id}`;
    const deeper = (children.get(id) ?? []).some(mayName);
    const value = deeper && !(ownCounts && own(id) !== null) ? summed(id) : own(id);
    const note = centreOwnCounts ? `Adds up here; the level above takes ${name(itemId)}’s own figure` : `Adds up into ${name(itemId)}`;
    boxes.push({ key, kind: "item-below", column: 1, name: label(id), link: link(id), note, ...figure(value) });
    edges.push([key, centre]);
  }
  return { boxes, edges };
}

/** Puts Hierarchies into Where used; called once at start. */
export function registerHierarchyWhereUsed(): void {
  registerHierarchyFlow(hierarchyWhereUsed);
}
