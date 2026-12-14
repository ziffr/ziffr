// Data labels of a filled chart (spec 0118, ticket 1): a label typed by hand, or read from cells, would keep showing an
// old figure, so it is replaced by the automatic label.

import { all, child, children, remove, setAttribute, type Element, type Splice } from "./xml";

const isOn = (element: Element | undefined) => element?.attrs.val === "1" || element?.attrs.val === "true";

/** Whether a label's own text could carry an old figure. */
function stale(tx: Element): boolean {
  if (child(tx, "c:strRef")) return true;
  if (all(tx, "a:fld").some((f) => f.attrs.type === "CELLRANGE")) return true;
  return all(tx, "a:r").some((r) => /\d/.test(child(r, "a:t")?.text ?? ""));
}

/** Switches off "value from cells" and switches the chart's own value on in its place. */
function noCellRange(source: string, labels: Element): Splice[] {
  const ranges = children(child(labels, "c:extLst"), "c:ext").flatMap((e) => children(e, "c15:showDataLabelsRange"));
  const on = ranges.filter(isOn);
  const value = child(labels, "c:showVal");
  const splices = on.map((r) => setAttribute(source, r, "val", "0"));
  if (on.length && value && !isOn(value)) splices.push(setAttribute(source, value, "val", "1"));
  return splices;
}

/** The changes for one label whose text is replaced. */
function automatic(source: string, label: Element): Splice[] {
  const tx = child(label, "c:tx")!;
  const splices = [remove(tx)];
  const flags = ["c:showVal", "c:showCatName", "c:showSerName", "c:showPercent"].map((n) => child(label, n));
  const value = flags[0];
  if (value && !flags.some(isOn)) splices.push(setAttribute(source, value, "val", "1"));
  const extensions = children(child(label, "c:extLst"), "c:ext");
  for (const ext of extensions) {
    if (child(ext, "c15:dlblFieldTable")) splices.push(remove(ext));
    else splices.push(...children(ext, "c15:showDataLabelsRange").filter(isOn).map((r) => setAttribute(source, r, "val", "0")));
  }
  return splices;
}

/** The changes to one series' labels; `replaced` says whether any label lost its own text. */
export function fixLabels(source: string, series: Element): { splices: Splice[]; replaced: boolean } {
  const labels = child(series, "c:dLbls");
  const typed = children(labels, "c:dLbl").filter((l) => {
    const tx = child(l, "c:tx");
    return tx !== undefined && stale(tx);
  });
  const splices = typed.flatMap((l) => automatic(source, l));
  const fromCells = labels ? noCellRange(source, labels) : [];
  const ranges = children(child(series, "c:extLst"), "c:ext").filter((e) => child(e, "c15:datalabelsRange"));
  splices.push(...fromCells, ...ranges.map(remove));
  return { splices, replaced: typed.length + fromCells.length + ranges.length > 0 };
}
