// The further blocks of a compact slide (spec 0069; GLOSSARY: Deck Design, Slide Type, Metric, Target): the periods under
// a chart with their target and gap, the changes beside it, the earlier periods and targets of a table, and the names of
// its rows on and off target. Visibility: made only from the Metrics the slide lists, from data `listedData` has cut to
// them. A slide type fills them only where `DeckFacts.dense` says so, which is never through a View Link. Pure.
import { targetFor } from "../../compare";
import { latestOfEach } from "../../display-periods";
import { changePct } from "../../exact";
import { compactValue } from "../../format";
import { periodLabel, shiftPeriod } from "../../periods";
import type { CanvasData, Metric } from "../../types";
import type { Box, Obj, Row } from "../objects";
import type { Region } from "../slide-type";
import { figureColumn, tableCell } from "./rows";
import { changeText, historyOf } from "./figures";

/** A figure without its unit, for a block whose title says it. */
const bare = (metric: Metric, data: CanvasData, value: number) => compactValue({ ...metric, unit: "" }, value, data.numberStyle);

/** A period's target: written, and as one number where it is one (a range has two, so no gap is measured to it). */
export function aimOf(metric: Metric, data: CanvasData, period: string, write: (value: number) => string): { words: string; value: number | null } | null {
  const target = targetFor(metric, period, data.targets[metric.id]);
  const number = (v: number | string | null | undefined) => (v === null || v === undefined ? null : Number(v));
  const low = number(target.min);
  const high = number(target.max);
  if (low !== null && high !== null && low !== high) return { words: `${write(low)} – ${write(high)}`, value: null };
  const aim = low ?? high;
  return aim === null ? null : { words: write(aim), value: aim };
}

/** A Metric's newest period, if it has a value. */
const newestPeriod = (metric: Metric, data: CanvasData) => latestOfEach(data.series[metric.slug] ?? []).filter((p) => Number.isFinite(p.value)).at(-1)?.period;

/** The target of a Metric's newest period, written short; nothing without a value or a target. */
export function latestAim(metric: Metric, data: CanvasData): string | undefined {
  const period = newestPeriod(metric, data);
  return period ? aimOf(metric, data, period, (v) => compactValue(metric, v, data.numberStyle))?.words : undefined;
}

/** One line of the table under a chart. */
type DetailRow = { label: string; cells: string[] };

/** One change or extreme beside a chart. */
type Fact = { label: string; value: string; words?: string };

/** What a compact chart slide shows beside its one chart. */
export type ChartDetail = { periods: string[]; rows: DetailRow[]; facts: Fact[] };

/** The periods a chart shows, written out with their targets, and what changed over them. None without a value. */
export function chartDetail(metric: Metric, data: CanvasData, count: number, target: boolean): ChartDetail | undefined {
  const { periods, values } = historyOf(metric, data, count);
  const known = periods.flatMap((period, i) => (values[i] === null ? [] : [{ period, value: values[i]!, i }]));
  const newest = known.at(-1);
  if (!newest) return undefined;
  const short = (p: string) => periodLabel(p, metric.period, data.yearStart, true);
  const long = (p: string) => periodLabel(p, metric.period, data.yearStart);
  const rows: DetailRow[] = [{ label: "Value", cells: values.map((v) => (v === null ? "–" : bare(metric, data, v))) }];
  const aims = target ? periods.map((p) => aimOf(metric, data, p, (v) => bare(metric, data, v))) : [];
  if (aims.some(Boolean)) {
    const gap = (v: number | null, aim: number | null | undefined) => {
      if (v === null || aim === null || aim === undefined) return "–";
      return `${v > aim ? "+" : ""}${bare(metric, data, v - aim)}`;
    };
    rows.push({ label: "Target", cells: aims.map((a) => a?.words ?? "–") });
    rows.push({ label: metric.unit === "%" ? "Gap, points" : "Gap to target", cells: values.map((v, i) => gap(v, aims[i]?.value)) });
  }
  /** The change from an earlier value to the newest. */
  const since = (from: { period: string; value: number }): Fact => ({
    label: `Since ${short(from.period)}`,
    value: changeText(metric, data, newest.value - from.value, changePct(newest.value, from.value)),
    words: `to ${long(newest.period)}`,
  });
  const facts: Fact[] = [];
  const previous = known.find((k) => k.period === shiftPeriod(newest.period, metric.period, -1));
  if (previous) facts.push(since(previous));
  const first = known[0]!;
  if (first !== newest && first !== previous) facts.push(since(first));
  if (known.length > 2) {
    const by = [...known].sort((a, b) => a.value - b.value);
    for (const [label, at] of [["Highest", by.at(-1)!], ["Lowest", by[0]!]] as const) facts.push({ label, value: bare(metric, data, at.value), words: long(at.period) });
  }
  return { periods: periods.map(short), rows, facts };
}

/** The width of the changes beside a chart, and the room between it and them. */
export const FACTS_W = 216;
/** The room between a compact slide's blocks. */
export const DETAIL_GAP = 24;
const DETAIL_ROW = 26;
const LABEL_W = 120;

/** The height of the table under a chart. */
export const detailHeight = (detail: ChartDetail) => DETAIL_ROW * (detail.rows.length + 1);

/** The table under a chart: as many of the newest periods, eight at most, as hold their figures whole. */
export function detailTable(detail: ChartDetail, at: { x: number; y: number; w: number }, { pen, measure }: Region): Obj {
  const column = figureColumn(measure, [...detail.periods, ...detail.rows.flatMap((r) => r.cells)], 72, 240);
  const count = Math.max(1, Math.min(8, detail.periods.length, Math.floor((at.w - LABEL_W) / column)));
  const cols = [LABEL_W, ...Array.from({ length: count }, () => (at.w - LABEL_W) / count)];
  const line = (words: string[], header: boolean): Row => ({
    h: DETAIL_ROW,
    ...(header ? { header: true } : {}),
    cells: words.map((w, i) => tableCell(measure, w, cols[i]!, { header, right: i > 0, lines: 1 })),
  });
  const rows = [line(["Period", ...detail.periods.slice(-count)], true), ...detail.rows.map((r) => line([r.label, ...r.cells.slice(-count)], false))];
  return pen.table(at.x, at.y, cols, rows, "The figures of each period");
}

/** The changes beside a chart, each under a rule, as many as the height holds. */
export function detailFacts(detail: ChartDetail, box: Box, { pen, measure }: Region): Obj[] {
  const { x, w } = box;
  const shown = detail.facts.slice(0, Math.floor(box.h / 80));
  // They share the height, so the column ends where the chart and its table end.
  const each = Math.min(120, Math.floor(box.h / Math.max(1, shown.length)));
  return shown.flatMap((fact, i) => {
    const y = box.y + i * each;
    const label = { size: 11, bold: true, caps: true, track: 0.08 };
    const value = { size: each >= 100 ? 26 : 22, face: "head" as const, bold: true };
    return [
      pen.rect({ x, y, w, h: 2 }, i ? "rule" : "ink"),
      pen.text({ x, y: y + 8, w, h: 18 }, [measure.fit(fact.label, w, label, 1)], { ...label, color: "muted" }),
      pen.text({ x, y: y + 28, w, h: 34 }, [measure.fit(fact.value, w, value, 1)], { ...value, line: 1.2 }),
      pen.text({ x, y: y + (each >= 100 ? 66 : 57), w, h: 16 }, [measure.fit(fact.words ?? "", w, { size: 11 }, 1)], { size: 11, color: "muted" }),
    ];
  });
}

/** The headings a compact table puts in the place of "Before". */
export type PeriodColumns = { earlier: string[]; latest: string };

/** The earlier periods and the target of each row, where every Metric with a value shares its periods and the newest
 * of them; nothing where they do not, as one heading could not name them. `count` is how many periods the slide shows,
 * the newest among them, so at most four of the others stand before it. */
export function periodColumns(metrics: Metric[], data: CanvasData, count: number): { columns: PeriodColumns; rows: { earlier: string[]; target: string }[] } | undefined {
  const newestOf = metrics.map((m) => newestPeriod(m, data));
  const found = new Set(newestOf.filter((p) => p !== undefined));
  const grain = metrics[0]!.period;
  if (found.size !== 1 || metrics.some((m) => m.period !== grain)) return undefined;
  const newest = [...found][0]!;
  const back = Math.min(4, count - 1);
  const periods = Array.from({ length: back }, (_, i) => shiftPeriod(newest, grain, i - back));
  const values = metrics.map((m) => {
    const history = historyOf(m, data, periods.length + 1, newest);
    return new Map(history.periods.map((p, i) => [p, history.values[i]!]));
  });
  const first = periods.findIndex((p) => values.some((v) => typeof v.get(p) === "number"));
  if (first < 0) return undefined;
  const shown = periods.slice(first);
  const short = (p: string) => periodLabel(p, grain, data.yearStart, true);
  return {
    columns: { earlier: shown.map(short), latest: short(newest) },
    rows: metrics.map((m, i) => {
      const write = (v: number) => compactValue(m, v, data.numberStyle);
      return {
        earlier: shown.map((p) => {
          const v = values[i]!.get(p);
          return typeof v === "number" ? write(v) : "–";
        }),
        target: newestOf[i] ? (aimOf(m, data, newest, write)?.words ?? "–") : "–",
      };
    }),
  };
}

/** The height the names on and off target take. */
export const STANDING_H = 64;

/** Under a compact table, the names of its rows off target and on target; a side without a name is left out. */
export function standing(rows: { name: string; onTarget: boolean | null }[], at: { x: number; y: number; w: number }, { pen, measure }: Region): Obj[] {
  const sides = [
    { label: "Off target", names: rows.filter((r) => r.onTarget === false).map((r) => r.name) },
    { label: "On target", names: rows.filter((r) => r.onTarget === true).map((r) => r.name) },
  ].filter((side) => side.names.length);
  const w = (at.w - DETAIL_GAP) / 2;
  const label = { size: 11, bold: true, caps: true, track: 0.08 };
  return sides.flatMap((side, i) => {
    const x = at.x + i * (w + DETAIL_GAP);
    return [
      pen.rect({ x, y: at.y, w, h: 2 }, "ink"),
      pen.text({ x, y: at.y + 8, w, h: 18 }, [`${side.label}: ${side.names.length}`], { ...label, color: side.label === "Off target" ? "bad" : "muted" }),
      pen.text({ x, y: at.y + 28, w, h: 36 }, [measure.fit(side.names.join("; "), w, { size: 13 }, 2)], { size: 13, line: 1.35 }),
    ];
  });
}
