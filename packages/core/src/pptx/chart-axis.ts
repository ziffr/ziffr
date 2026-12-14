// Whether new figures fall outside an axis the file fixes (spec 0118, ticket 4): PowerPoint would cut them off, so the
// person is told. The axis is never changed.

import type { ChartPlace } from "./places";
import { child, children, path, type Element } from "./xml";

/** The fixed ends of an axis; an end PowerPoint chooses itself is unbounded. */
function ends(axis: Element): { min: number; max: number } {
  const of = (name: string) => path(axis, "c:scaling", name)?.attrs.val;
  return { min: Number(of("c:min") ?? -Infinity), max: Number(of("c:max") ?? Infinity) };
}

/** The values a series will draw, by point: the new ones, or those it keeps. */
function drawn(series: Element, place: ChartPlace): (number | null)[] {
  const index = Number(child(series, "c:idx")?.attrs.val);
  const given = place.series.find((s) => s.index === index);
  if (given) return given.values;
  const values: (number | null)[] = [];
  const cache = path(series, "c:val", "c:numRef", "c:numCache");
  const count = Number(child(cache, "c:ptCount")?.attrs.val ?? 0);
  for (const point of children(cache, "c:pt")) {
    const at = Number(point.attrs.idx);
    if (at >= 0 && at < Math.min(count, 10000)) values[at] = Number(child(point, "c:v")?.text);
  }
  return values;
}

/** Whether a new value, a new stack or a new date lies outside a fixed axis. `categories` are those written. */
export function outsideAxis(root: Element, place: ChartPlace, categories: (string | number | null)[][]): boolean {
  const plot = path(root, "c:chart", "c:plotArea");
  if (!plot) return false;
  const outside = (axes: Element[], values: (string | number | null)[]) =>
    axes.some((axis) => {
      const { min, max } = ends(axis);
      return values.some((v) => typeof v === "number" && (v < min || v > max));
    });
  if (categories.some((list) => outside(children(plot, "c:dateAx"), list))) return true;
  return plot.children.some((group) => {
    const grouping = child(group, "c:grouping")?.attrs.val;
    const series = children(group, "c:ser");
    // Shares of a whole always fit; a group nothing was written into has nothing new to cut off.
    if (grouping === "percentStacked" || !series.some((s) => place.series.some((p) => p.index === Number(child(s, "c:idx")?.attrs.val)))) return false;
    const ids = children(group, "c:axId").map((a) => a.attrs.val);
    const axes = children(plot, "c:valAx").filter((a) => ids.includes(child(a, "c:axId")?.attrs.val ?? ""));
    const lists = series.map((s) => drawn(s, place));
    if (grouping !== "stacked") return outside(axes, lists.flat());
    const points = Math.max(0, ...lists.map((l) => l.length));
    return Array.from({ length: points }, (_, i) => {
      const at = lists.map((l) => l[i]).filter((v): v is number => Number.isFinite(v));
      const up = at.filter((v) => v >= 0);
      const down = at.filter((v) => v < 0);
      return outside(axes, [up.length ? up.reduce((a, b) => a + b) : null, down.length ? down.reduce((a, b) => a + b) : null]);
    }).some(Boolean);
  });
}
