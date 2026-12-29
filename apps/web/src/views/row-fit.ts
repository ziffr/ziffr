"use client";
// Which rows of a Breakdown fit the room a Finding has for them (GLOSSARY: Finding, Breakdown): a list never draws past its
// box onto the headline or the source. What does not fit is counted in a last row, never dropped in silence. The rules are
// pure; the hook only measures the list.
import { useLayoutEffect, useRef, useState, type RefObject } from "react";

/** The rows to draw in `room` lines and the rest, both in their given order. A row takes `cost` lines; one line is kept for
 * the rest's own row; rows `keep` answers true for (the highlighted one) stay in before larger ones. */
export function fitRows<T>(rows: T[], room: number, opts: { max?: number; keep?: (row: T) => boolean; cost?: (row: T) => number } = {}): { shown: T[]; rest: T[] } {
  const { max = Infinity, keep = () => false, cost = () => 1 } = opts;
  if (rows.length <= max && rows.reduce((n, r) => n + cost(r), 0) <= room) return { shown: rows, rest: [] };
  const taken = new Set<T>();
  let left = room - 1;
  const take = (r: T) => {
    if (taken.has(r) || taken.size >= max || cost(r) > left) return false;
    taken.add(r);
    left -= cost(r);
    return true;
  };
  rows.filter(keep).forEach(take);
  // In order, and no further than the first that does not fit, so the list stays "largest first".
  for (const r of rows) if (!taken.has(r) && !take(r)) break;
  return { shown: rows.filter((r) => taken.has(r)), rest: rows.filter((r) => !taken.has(r)) };
}

/** A label cut in two, so the middle gives way and labels that start alike (paths) stay apart. */
export function splitLabel(label: string): [head: string, tail: string] {
  if (label.length <= 16) return [label, ""];
  const at = label.length - Math.min(16, Math.floor(label.length / 2));
  return [label.slice(0, at), label.slice(at)];
}

/** A label of at most `max` characters, cut in the middle: its start and its end stay. */
export function middle(label: string, max: number): string {
  if (label.length <= max) return label;
  const head = Math.floor((max - 1) / 2);
  return `${label.slice(0, head)}…${label.slice(label.length - (max - 1 - head))}`;
}

/** A ref for a list with a height of its own, and how many lines and columns of rows fit it. A row's line is its `[data-line]`
 * element. Unbounded until measured (the first render on the server): the list clips until then. */
export function useLineRoom<T extends HTMLElement>(): [RefObject<T | null>, { lines: number; cols: number }] {
  const ref = useRef<T>(null);
  const [room, setRoom] = useState({ lines: Infinity, cols: 1 });
  // What was last measured: setting it again from an effect that runs after every draw would draw without end.
  const last = useRef(room);
  const measure = () => {
    const el = ref.current;
    const line = el?.querySelector<HTMLElement>("[data-line]")?.offsetHeight;
    if (!el || !line) return;
    const css = getComputedStyle(el);
    const gap = parseFloat(css.rowGap) || 0;
    const height = el.clientHeight - (parseFloat(css.paddingTop) || 0) - (parseFloat(css.paddingBottom) || 0);
    const lines = Math.max(0, Math.floor((height + gap) / (line + gap)));
    const cols = css.display === "grid" ? Math.max(1, css.gridTemplateColumns.split(" ").length) : 1;
    if (last.current.lines === lines && last.current.cols === cols) return;
    last.current = { lines, cols };
    setRoom(last.current);
  };
  // After every draw too: the type grows with the card (widget scale) without the list's own size changing.
  useLayoutEffect(measure);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, room];
}
