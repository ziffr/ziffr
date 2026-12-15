// New data for a classic chart (spec 0118, ticket 1): the values PowerPoint draws from (the cache in the chart) and the
// cells of the chart's own workbook are written together. The number of points and series stays. A chart is left, and
// said to be, whenever both cannot be written: nothing is changed by halves. A pie or stacked chart with a part missing
// is cleared and says "n/a": the remaining parts would pass for the whole.

import { outsideAxis } from "./chart-axis";
import { fixLabels } from "./chart-labels";
import { localise } from "./chart-linked";
import { writeNotAvailable } from "./chart-title";
import { left, writeValue, type ChartPlace, type FillWarning, type LeftReason, type Outcome, type PeriodValue } from "./places";
import { readPart, writePart, type Parts } from "./package";
import { relations } from "./slides";
import { fillWorkbook, type RangeWrite } from "./workbook";
import { all, child, children, escapeXml, parseXml, path, PptxRefused, remove, setAttribute, setInner, splice, type Element, type Splice } from "./xml";

/** Column and bar, line, area, pie and doughnut, alone or combined. */
const CLASSIC = new Set(["bar", "bar3D", "line", "line3D", "area", "area3D", "pie", "pie3D", "doughnut", "ofPie"].map((k) => `c:${k}Chart`));

/** Kinds whose points are shares of one whole. */
const PIES = new Set(["pie", "pie3D", "doughnut", "ofPie"].map((k) => `c:${k}Chart`));
const MAX_POINTS = 10000;
// Excel itself allows 255 series in a chart.
const MAX_SERIES = 255;
const MAX_CHART_POINTS = 50000;
const MAX_CALL_POINTS = 200000;

/** One cache to rewrite and the cells it mirrors; `level` is the one level of a multi-level cache. */
type Target = { cache: Element; level?: Element; write: RangeWrite };

/** A reason a chart is left, thrown while it is being read; nothing has been written by then. */
class Left extends Error {
  readonly reason: LeftReason;
  constructor(reason: LeftReason) {
    super(reason);
    this.reason = reason;
  }
}

/** The part name of the chart's embedded workbook. */
function workbookOf(parts: Parts, chart: string): string {
  const all = [...relations(parts, chart).values()].filter((r) => /\/(package|oleObject)$/.test(r.type));
  const own = all.find((r) => r.type.endsWith("/package"));
  if (!own || !parts.has(own.target)) throw new Left("no-workbook");
  if (!/\.xlsx$/i.test(own.target)) throw new Left("unreadable-chart");
  return own.target;
}

/** The plot's groups of one kind each; throws for a chart kind that is not filled. */
function groupsOf(root: Element): Element[] {
  const groups = path(root, "c:chart", "c:plotArea")?.children.filter((c) => c.name.endsWith("Chart")) ?? [];
  if (!groups.length || groups.some((g) => !CLASSIC.has(g.name))) throw new Left("chart-kind");
  return groups;
}

const indexOf = (series: Element) => Number(child(series, "c:idx")?.attrs.val);

/** Whether a missing value belongs to a pie or a stack. */
function partMissing(groups: Element[], place: ChartPlace): boolean {
  const wholes = groups.filter((g) => PIES.has(g.name) || /^(stacked|percentStacked)$/.test(child(g, "c:grouping")?.attrs.val ?? ""));
  const indexes = new Set(wholes.flatMap((g) => children(g, "c:ser")).map(indexOf));
  return place.series.some((s) => indexes.has(s.index) && s.values.some((v) => !Number.isFinite(v)));
}

/** Every value of a series emptied. */
function emptied(series: Element): Target[] {
  const holder = child(series, "c:val");
  if (!holder) return [];
  const count = Number(path(holder, "c:numRef", "c:numCache", "c:ptCount")?.attrs.val ?? 0);
  if (!(count <= MAX_POINTS)) throw new Left("unreadable-chart");
  return [targetOf(holder, "num", Array.from({ length: count }, () => null))];
}

/** The reference and cache of a series' values or names, with as many points as are to be written. */
function targetOf(holder: Element, kind: "num" | "str" | "multiLvlStr", values: (string | number | null)[]): Target {
  const reference = child(holder, `c:${kind}Ref`);
  const cache = child(reference, `c:${kind}Cache`);
  const ref = child(reference, "c:f")?.text;
  const count = child(cache, "c:ptCount")?.attrs.val;
  if (!cache || !ref || count === undefined) throw new Left("unreadable-chart");
  if (Number(count) !== values.length) throw new Left("chart-shape");
  if (kind !== "multiLvlStr") return { cache, write: { ref, values } };
  // Some programs store plain categories as one level; more than one groups them.
  const levels = children(cache, "c:lvl");
  if (levels.length !== 1) throw new Left("grouped-categories");
  return { cache, level: levels[0], write: { ref, values } };
}

/** A period as the day number a date axis counts in. */
function dayNumber(period: PeriodValue, since1904: boolean): number {
  const days = Math.round((Date.parse(`${period.start.slice(0, 10)}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86400000);
  if (!Number.isFinite(days)) throw new Left("chart-shape");
  return since1904 ? days - 1462 : days;
}

/** The new names of the points of one series. */
function categoryTarget(root: Element, series: Element, categories: NonNullable<ChartPlace["categories"]>): Target {
  const holder = child(series, "c:cat");
  if (!holder) throw new Left("unreadable-chart");
  const names = () => categories.map((c) => (typeof c === "string" ? c : writeValue(c)));
  if (child(holder, "c:multiLvlStrRef")) return targetOf(holder, "multiLvlStr", names());
  if (child(holder, "c:strRef")) return targetOf(holder, "str", names());
  const since1904 = /^(1|true)$/.test(child(root, "c:date1904")?.attrs.val ?? "");
  const days = categories.map((c) => {
    if (typeof c === "string") throw new Left("chart-shape");
    return dayNumber(c.period, since1904);
  });
  return targetOf(holder, "num", days);
}

/** Every cache the place changes, the series it changes them in, and whether the chart is cleared. */
function targetsOf(root: Element, place: ChartPlace): { targets: Target[]; series: Element[]; names: Target[]; cleared: boolean } {
  const groups = groupsOf(root);
  const every = groups.flatMap((g) => children(g, "c:ser"));
  const byIndex = new Map(every.map((s) => [indexOf(s), s]));
  // New names over figures that stayed would pass old figures off as current.
  if (place.categories && [...byIndex.keys()].some((i) => !place.series.some((s) => s.index === i))) throw new Left("chart-shape");
  if (new Set(place.series.map((s) => s.index)).size !== place.series.length || !place.series.length) throw new Left("chart-shape");
  const values: Target[] = [];
  const names: Target[] = [];
  const series = place.series.map((given) => {
    const found = byIndex.get(given.index);
    const holder = found && child(found, "c:val");
    if (!found || !holder) throw new Left("chart-shape");
    values.push(targetOf(holder, "num", given.values.map((v) => (typeof v === "number" && Number.isFinite(v) ? v : null))));
    if (place.categories) names.push(categoryTarget(root, found, place.categories));
    return found;
  });
  if (!partMissing(groups, place)) return { targets: [...values, ...names], series, names, cleared: false };
  // Every series, also one not asked for: an old figure must not stand beside the cleared ones.
  return { targets: [...every.flatMap(emptied), ...names], series: every, names, cleared: true };
}

/** The splice that sets the points of a cache; a null has no point, which draws a gap. */
function points(source: string, { cache, level, write }: Target): Splice {
  const prefix = cache.tag.slice(0, cache.tag.indexOf(":") + 1);
  const old = new Map(children(level ?? cache, "c:pt").map((p) => [Number(p.attrs.idx), p.attrs.formatCode]));
  const xml = write.values.map((value, i) => {
    if (value === null) return "";
    const format = old.get(i) === undefined ? "" : ` formatCode="${escapeXml(old.get(i)!)}"`;
    return `<${prefix}pt idx="${i}"${format}><${prefix}v>${escapeXml(String(value))}</${prefix}v></${prefix}pt>`;
  });
  if (level) return setInner(source, level, xml.join(""));
  const count = child(cache, "c:ptCount")!;
  return { start: count.end, end: child(cache, "c:extLst")?.start ?? cache.close, with: xml.join("") };
}

/** A missing value is drawn as a gap, never as zero, whatever the chart was set to. */
function drawGaps(source: string, root: Element): Splice[] {
  const chart = child(root, "c:chart")!;
  const found = child(chart, "c:dispBlanksAs");
  if (found) return found.attrs.val === "gap" ? [] : [setAttribute(source, found, "val", "gap")];
  const prefix = chart.tag.slice(0, chart.tag.indexOf(":") + 1);
  const at = (child(chart, "c:showDLblsOverMax") ?? child(chart, "c:extLst"))?.start ?? chart.close;
  return [{ start: at, end: at, with: `<${prefix}dispBlanksAs val="gap"/>` }];
}

/** Refuses a chart, or a call, that holds more than is ever held for real. Counted from what the chart claims, before
 * anything is allocated by those counts. */
function spend(books: Books, root: Element): void {
  let points = 0;
  for (const count of all(root, "c:ptCount")) points += Math.max(0, Number(count.attrs.val)) || 0;
  books.points = (books.points ?? 0) + points;
  if (all(root, "c:ser").length > MAX_SERIES || points > MAX_CHART_POINTS || books.points > MAX_CALL_POINTS)
    throw new PptxRefused("too-large");
}

/** The workbooks of a file by part name, as `openPptx` opened them or as made for a linked chart, and
 * the names of those written to. */
export type Books = { opened: Map<string, Parts>; written: Set<string>; points?: number };

/** Whether the chart takes its data from a workbook outside the file. */
const isLinked = (parts: Parts, chart: string) => [...relations(parts, chart).values()].some((r) => r.external && /\/(package|oleObject)$/.test(r.type));

/** Writes the chart and its workbook, or leaves both and says why. A chart linked to an outside workbook gets one of its
 * own, and the link is taken out. */
export function fillChart(parts: Parts, books: Books, chart: string, place: ChartPlace): Outcome {
  const original = readPart(parts, chart);
  if (!original) return left("no-such-place");
  try {
    spend(books, parseXml(original));
    const linked = isLinked(parts, chart);
    const own = linked ? localise(parts, chart, original) : null;
    if (linked && !own) return left("linked-workbook");
    const source = own?.source ?? original;
    const root = parseXml(source);
    const book = own ? "" : workbookOf(parts, chart);
    const { targets, series, names, cleared } = targetsOf(root, place);
    const opened = own?.book ?? books.opened.get(book);
    if (!opened) return left("unreadable-chart");
    const filled = fillWorkbook(opened, targets.map((t) => t.write));
    if ("reason" in filled) return left(filled.reason);
    const splices = targets.map((t) => points(source, t));
    const labels = series.map((s) => fixLabels(source, s));
    const pivot = child(root, "c:pivotSource");
    const gap = !cleared && place.series.some((s) => s.values.some((v) => !Number.isFinite(v)));
    splices.push(...labels.flatMap((l) => l.splices), ...(pivot ? [remove(pivot)] : []), ...(cleared ? writeNotAvailable(source, root) : []), ...(gap ? drawGaps(source, root) : []));
    const warnings: FillWarning[] = [];
    if (own?.replacedLabels || labels.some((l) => l.replaced)) warnings.push("label-made-automatic");
    if (pivot) warnings.push("pivot-link-removed");
    if (own) warnings.push("workbook-link-removed");
    if (cleared) warnings.push("chart-cleared");
    else if (outsideAxis(root, place, names.map((n) => n.write.values))) warnings.push("outside-axis");
    const written = splice(source, splices);
    filled.commit();
    const name = own?.commit() ?? book;
    if (own) books.opened.set(name, opened);
    books.written.add(name);
    writePart(parts, chart, written);
    return { filled: true, warnings };
  } catch (error) {
    if (error instanceof Left) return left(error.reason);
    // A damaged workbook costs this chart, not the file; one that is unsafe or too large still refuses the file.
    if (error instanceof PptxRefused && (error.code === "broken" || error.code === "not-a-pptx")) return left("unreadable-chart");
    throw error;
  }
}

/** What a chart that can be filled holds now: its series by `c:idx` and, when its points can be renamed, their names.
 * A `date` category is the day number the file holds. */
export type ChartData = {
  /** The chart's own title, where it has one as text. */
  title?: string;
  /** What a person calls it: "Column chart", "Pie chart", "Combined chart". */
  kind: string;
  series: { index: number; name: string; values: (number | null)[] }[];
  categories: { kind: "text" | "date"; names: string[] } | null;
  /** The names are grouped on several levels, so they are not offered. */
  grouped?: true;
};

/** The cached points under one reference, as text; undefined where there is no point. A multi-level cache counts only
 * when it has one level. */
function cached(holder: Element | undefined, kind: "num" | "str" | "multiLvlStr"): (string | undefined)[] | null {
  const cache = path(holder, `c:${kind}Ref`, `c:${kind}Cache`);
  const count = Number(child(cache, "c:ptCount")?.attrs.val ?? NaN);
  if (!Number.isInteger(count) || count < 0 || count > MAX_POINTS) return null;
  const levels = kind === "multiLvlStr" ? children(cache, "c:lvl") : [cache];
  if (levels.length !== 1) return null;
  const found = new Map(children(levels[0], "c:pt").map((p) => [Number(p.attrs.idx), child(p, "c:v")?.text]));
  return Array.from({ length: count }, (_, i) => found.get(i));
}

const KIND_WORDS: Record<string, string> = {
  bar: "Column chart", line: "Line chart", area: "Area chart", pie: "Pie chart", ofPie: "Pie chart", doughnut: "Doughnut chart",
};

/** The kind and title of a chart, in a person's words. */
function described(root: Element): { kind: string; title?: string } {
  const kinds = new Set(
    groupsOf(root).map((g) => {
      const key = g.name.replace(/^c:|(3D)?Chart$/g, "");
      return key === "bar" && child(g, "c:barDir")?.attrs.val === "bar" ? "Bar chart" : (KIND_WORDS[key] ?? "Chart");
    }),
  );
  const tx = path(root, "c:chart", "c:title", "c:tx");
  const rich = child(tx, "c:rich");
  const words = rich
    ? children(rich, "a:p").map((p) => all(p, "a:t").map((t) => t.text).join("")).join(" ")
    : (cached(tx, "str") ?? []).join(" ");
  const title = words.replace(/[\s\p{Cc}]+/gu, " ").trim().slice(0, 200);
  return { kind: kinds.size === 1 ? [...kinds][0] : "Combined chart", ...(title ? { title } : {}) };
}

/** Reads a chart and tries the same steps `fillChart` takes, writing nothing: the data of a chart that can be filled,
 * or why it cannot. */
export function readChart(parts: Parts, books: Books, chart: string): ChartData | { reason: LeftReason } {
  const source = readPart(parts, chart);
  if (!source) return { reason: "no-such-place" };
  try {
    spend(books, parseXml(source));
    // A linked chart is judged as it will be filled: with the workbook made for it. Nothing is committed.
    const linked = isLinked(parts, chart);
    const own = linked ? localise(parts, chart, source) : null;
    if (linked && !own) return { reason: "linked-workbook" };
    const root = parseXml(own?.source ?? source);
    const book = own?.book ?? books.opened.get(workbookOf(parts, chart));
    if (!book) return { reason: "unreadable-chart" };
    const every = groupsOf(root).flatMap((g) => children(g, "c:ser"));
    const series = every.map((s) => {
      const points = cached(child(s, "c:val"), "num");
      if (!points) throw new Left("unreadable-chart");
      const tx = child(s, "c:tx");
      const name = child(tx, "c:v")?.text ?? (cached(tx, "str") ?? []).join(" ").trim();
      const values = points.map((v) => (v !== undefined && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null));
      return { index: indexOf(s), name: name.slice(0, 200), values };
    });
    // Zeros, so that the try is of an ordinary fill and not of a cleared pie.
    const place: ChartPlace = { kind: "chart", slide: 0, shape: "", series: series.map((s) => ({ index: s.index, values: s.values.map(() => 0) })) };
    const tried = (categories?: ChartPlace["categories"]): LeftReason | null => {
      const written = fillWorkbook(book, targetsOf(root, { ...place, categories }).targets.map((t) => t.write));
      return "reason" in written ? written.reason : null;
    };
    const reason = tried();
    if (reason) return { reason };

    const about = described(root);
    const holder = child(every[0], "c:cat");
    const multi = child(holder, "c:multiLvlStrRef");
    if (children(child(multi, "c:multiLvlStrCache"), "c:lvl").length > 1) return { ...about, series, categories: null, grouped: true };
    const kind = multi || child(holder, "c:strRef") ? ("text" as const) : child(holder, "c:numRef") ? ("date" as const) : null;
    const points = kind && cached(holder, multi ? "multiLvlStr" : kind === "text" ? "str" : "num");
    if (!kind || !points) return { ...about, series, categories: null };
    // A date is given as a day of the 1900 calendar, also from a chart that counts from 1904.
    const shift = kind === "date" && /^(1|true)$/.test(child(root, "c:date1904")?.attrs.val ?? "") ? 1462 : 0;
    const names = points.map((v) => (shift && v?.trim() ? String(Number(v) + shift) : (v ?? "").slice(0, 200)));
    const day = { period: { start: "2000-01-01", span: "month", yearStart: 1 } };
    try {
      return { ...about, series, categories: tried(names.map((n) => (kind === "text" ? n : day))) ? null : { kind, names } };
    } catch (error) {
      if (!(error instanceof Left)) throw error;
      return { ...about, series, categories: null };
    }
  } catch (error) {
    if (error instanceof Left) return { reason: error.reason };
    if (error instanceof PptxRefused && (error.code === "broken" || error.code === "not-a-pptx")) return { reason: "unreadable-chart" };
    throw error;
  }
}
