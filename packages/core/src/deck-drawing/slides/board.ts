// The parts a board-style slide is made of (spec 0069; GLOSSARY: Slide Type, Metric, Target, Period): figure cards, the
// table under them, the chart beside a column of cards and a question, the stacked chart, and the headline a Deck
// Template words around a Metric's figures. Visibility: every function reads only the data it is given, which
// `listedData` has cut to the slide's Metrics, so no word or figure comes from another. Pure.
import { ROOM } from "../measure";
import { writeNumber } from "@ziffr/figures";
import { latestOfEach } from "../../display-periods";
import { periodLabel } from "../../periods";
import { SCALE_WORD, scaleOf as slideScale, type SlideScale } from "../../slide-figures";
import type { CanvasData, Metric } from "../../types";
import { drawChart, type ChartSeries } from "../chart";
import { textBody, type Box, type Cell, type Obj, type Row } from "../objects";
import type { Region, SlideSource } from "../slide-type";
import type { Role } from "../theme";
import { aimsOf, averageSeries, changeBracket, historyOf, ownSummary, periodCount, pointsChange, targetSeries } from "./figures";
import { nameOf, unitWords } from "./listed";

/** How a number is shortened, as every slide does it (`slide-figures`): billions and millions with two decimals,
 * thousands with none, or not at all. */
type Scale = { by: number; letter: SlideScale["suffix"] };

const scaleOf = (largest: number): Scale => {
  const { div, suffix } = slideScale(largest);
  return { by: div, letter: suffix };
};

const percent = (text: string) => text.replace(/(\d)%$/, "$1 %");

/** A unit that is a word, such as "sessions": the thousand, million or billion mark stays with the number, not with the word. */
const isWord = (unit: string) => /^[a-z]{3,}/.test(unit);

/** A number in this scale with its unit, as "342 k€" or "1.29 M€". */
function scaled(metric: Metric, data: CanvasData, value: number, { by, letter }: Scale, change = false): string {
  if (!letter) return percent(writeNumber(value, metric.decimals, data.numberStyle, { unit: metric.unit, side: metric.unit_position, change }));
  const number = writeNumber(value / by, by >= 1e6 ? 2 : 0, data.numberStyle, { change });
  return metric.unit_position === "before" && metric.unit ? `${metric.unit}${number} ${letter}` : isWord(metric.unit) ? `${number}${letter} ${metric.unit}` : `${number} ${letter}${metric.unit}`;
}

/** A Metric's newest value and its change, as a card and a worded headline write them. */
export type Standing = { name: string; value: string; delta: string; moved: string; since: string; tone: Role };

/** The newest figures of a Metric; null without a value. */
export function standingOf(metric: Metric, data: CanvasData): Standing | null {
  const found = ownSummary(metric, data);
  if (found.value === undefined) return null;
  const prev = found.comparisons.find((c) => c.key === "prev" && c.available);
  const since = `on the ${metric.period} before`;
  const name = nameOf(metric);
  const whole = scaleOf(Math.abs(found.value));
  const value = scaled(metric, data, found.value, whole);
  const abs = prev?.abs;
  if (abs === undefined) return { name, value, delta: "", moved: "with nothing to compare with yet", since, tone: "muted" };
  // A change is written in the value's own millions or billions, unless it would read 0 there; a small change of a
  // value in thousands is written in full.
  const own = whole.by >= 1e6 ? (abs === 0 || Math.abs(abs) >= whole.by / 200 ? whole : scaleOf(Math.abs(abs))) : Math.abs(abs) >= 1000 ? whole : scaleOf(0);
  const delta = metric.unit === "%" ? pointsChange(metric, data, abs) : scaled(metric, data, abs, own, true);
  const size =
    metric.unit !== "%" && typeof prev?.pct === "number"
      ? percent(writeNumber(Math.abs(prev.pct), 1, data.numberStyle, { unit: "%", side: "after" }))
      : delta.replace(/^[+−-]/, "");
  const moved = abs === 0 ? `level ${since.replace("on", "with")}` : `${abs > 0 ? "up" : "down"} ${size} ${since}`;
  const better = metric.polarity === "higher" ? abs > 0 : metric.polarity === "lower" ? abs < 0 : null;
  return { name, value, delta, moved, since, tone: abs === 0 || better === null ? "muted" : better ? "good" : "bad" };
}

/** A headline a Deck Template worded: `{value:0}` and `{change:0}` stand for the first listed Metric's newest value and
 * its change. Null where a Metric it names has no value, so the slide keeps the headline Ziffr would write. */
export function worded(words: string, metrics: Metric[], data: CanvasData): string | null {
  let whole = true;
  const said = words.replace(/\{(value|change):(\d{1,2})\}/g, (_, what: string, at: string) => {
    const metric = metrics[Number(at)];
    const standing = metric ? standingOf(metric, data) : null;
    if (!standing) whole = false;
    return standing ? (what === "value" ? standing.value : standing.moved) : "";
  });
  return whole ? said : null;
}

/** One figure card: the name, the value large and its change. The first of a row may be dark. */
export function card(region: Region, box: Box, standing: Standing | null, name: string, dark = false): Obj[] {
  const { pen, measure } = region;
  const { x, y, w, h } = box;
  const words: Role = dark ? "covertext" : "ink";
  const line = standing?.delta ? `${standing.delta} ${standing.since}` : "";
  // A long value or change line is set smaller before it would run out of its card or be cut off.
  const value = standing?.value ?? "–";
  // A tall card keeps its words together in its middle and sets the value larger.
  const roomy = h >= 160;
  const drop = Math.max(0, (h - (roomy ? 140 : 112)) / 2);
  const fits = (size: 56 | 40 | 32 | 26 | 22 | 18) => measure.width(value, { size, bold: true, face: "head" }) <= (w - 32) * ROOM;
  const found = ([...(roomy ? [56 as const] : []), 40, 32, 26, 22, 18] as const).find(fits);
  // A value too long for one line even then (a long unit word) takes two, whole: a figure is never cut.
  const large = found ?? 16;
  const small = ([13, 12] as const).find((size) => measure.width(line, { size, bold: true }) <= (w - 32) * ROOM) ?? 11;
  // Where the change and its period do not fit together, the change alone is written whole.
  const said = measure.width(line, { size: small, bold: true }) <= (w - 32) * ROOM ? line : (standing?.delta ?? "");
  return [
    pen.rect(box, dark ? "cover" : "canvas"),
    pen.text({ x: x + 20, y: y + drop + 8, w: w - 32, h: 20 }, [measure.fit(name, w - 32, { size: 13 }, 1)], { size: 13, color: dark ? "covertext" : "muted", wrap: false }),
    pen.text({ x: x + 20, y: y + drop + 28, w: w - 32, h: roomy ? 78 : 56 }, [found ? value : measure.fit(value, (w - 32) * ROOM, { size: large, bold: true, face: "head" }, 2)], { size: large, color: words, bold: true, face: "head", wrap: !found, line: 1.2 }),
    ...(said ? [pen.text({ x: x + 20, y: y + h - drop - 26, w: w - 32, h: 20 }, [measure.fit(said, w - 32, { size: small, bold: true }, 1)], { size: small, bold: true, color: dark ? "covertext" : standing!.tone, wrap: false })] : []),
  ];
}

/** The box with a slide's question, and the answer once it is typed. */
export function questionBox(region: Region, box: Box, heading: string, question: string, answer: string): Obj[] {
  const { pen, measure } = region;
  const { x, y, w, h } = box;
  const inner = w - 40;
  // A tall box is read from across the room: its words are set larger. A question is never cut short to keep that size:
  // the box takes the largest sizes at which the question and its answer both stand whole.
  const sizes = h >= 200 ? ([[22, 16], [19, 15], [16, 14], [14, 12]] as const) : ([[16, 14], [14, 12]] as const);
  const most = answer ? 3 : 4;
  const lines = (text: string, size: number) => measure.wrap(text, inner, { size }).length;
  const [size, small] = sizes.find(([big, little]) => {
    const asks = lines(question, big);
    return asks <= most && (!answer || lines(answer, little) * little * 1.35 <= h - 66 - asks * big * 1.45);
  }) ?? sizes[sizes.length - 1];
  const asked = measure.fit(question, inner, { size }, most);
  const high = lines(asked, size) * size * 1.45 + 6;
  const rest = h - 48 - high - 12;
  return [
    pen.rect(box, "canvas"),
    pen.rect({ x, y, w, h: 4 }, "coveraccent"),
    pen.text({ x: x + 20, y: y + 20, w: inner, h: 20 }, [measure.fit(heading, inner, { size: 12, bold: true }, 1)], { size: 12, bold: true, caps: true, track: 0.12, wrap: false }),
    pen.text({ x: x + 20, y: y + 48, w: inner, h: high }, [asked], { size, line: 1.45 }),
    ...(answer && rest > 20 ? [pen.text({ x: x + 20, y: y + 52 + high, w: inner, h: rest }, [measure.fit(answer, inner, { size: small }, Math.floor(rest / (small * 1.4)))], { size: small, line: 1.35 })] : []),
  ];
}

/** A row of the table under the cards. */
export type BoardRow = { name: string; latest: string; before: string; change: string; tone: Role; trend: (number | null)[]; onTarget: boolean | null; aims: number[]; aim: string };

/** One Metric's row of that table. */
export function boardRow(metric: Metric, data: CanvasData, periods: number): BoardRow {
  const standing = standingOf(metric, data);
  const found = ownSummary(metric, data);
  const before = found.comparisons.find((c) => c.key === "prev" && c.available)?.previous;
  const newest = latestOfEach(data.series[metric.slug] ?? []).filter((p) => Number.isFinite(p.value)).at(-1)?.period;
  const aims = newest ? aimsOf(metric, data, newest) : [];
  return {
    aims,
    aim: aims.map((v) => scaled(metric, data, v, scaleOf(Math.abs(v)))).join(" – "),
    name: nameOf(metric),
    latest: standing?.value ?? "–",
    before: before === undefined ? "–" : scaled(metric, data, before, scaleOf(Math.abs(before))),
    change: standing?.delta || "–",
    tone: standing?.tone ?? "muted",
    trend: historyOf(metric, data, periods).values,
    onTarget: standing ? found.onTarget : null,
  };
}

/** A line of the last periods with its newest value marked; a period without a value leaves a gap. */
function spark({ pen }: Region, values: (number | null)[], aims: number[], box: Box): Obj[] {
  const known = values.filter((v): v is number => v !== null);
  if (known.length < 2) return [];
  const [low, high] = [Math.min(...known, ...aims), Math.max(...known, ...aims)];
  const at = (v: number, i: number): [number, number] => [box.x + (box.w * i) / (values.length - 1), high > low ? box.y + box.h - ((v - low) / (high - low)) * box.h : box.y + box.h / 2];
  const lines = values.slice(1).flatMap((v, i) => {
    const from = values[i];
    return v === null || from === null || from === undefined ? [] : [pen.line(at(from, i), at(v, i + 1), { color: "accent", width: 2 })];
  });
  // The newest period's target, as a level to read the line against; the target column names it.
  lines.unshift(...aims.map((aim) => pen.line([box.x, at(aim, 0)[1]], [box.x + box.w, at(aim, 0)[1]], { color: "muted", dash: true })));
  const last = values.at(-1);
  if (last === null || last === undefined) return lines;
  const [x, y] = at(last, values.length - 1);
  return [...lines, pen.shape("ellipse", { x: x - 4, y: y - 4, w: 8, h: 8 }, { fill: "accent" })];
}

const HEAD = 32;

/** The table: this period, the last one, the change, the trend and the target; a row off target is tinted. */
export function boardTable(region: Region, box: Box, rows: BoardRow[], period: string, periods: number): Obj[] {
  const { pen, measure } = region;
  const { x, y, w } = box;
  const shares = [310, 150, 150, 157, 205, 180];
  const cols = shares.map((s) => (s * w) / 1152);
  const high = Math.min(60, Math.floor((box.h - HEAD) / Math.max(1, rows.length)));
  const cell = (words: string, i: number, look: { header?: boolean; bold?: boolean; color?: Role; fill?: Role; inset?: number; size?: 13 | 18 } = {}): Cell => {
    const size = look.header ? 12 : (look.size ?? 14);
    const right = i > 0 && i < 4;
    return {
      body: textBody([measure.fit(words, cols[i]! - 16 - (look.inset ?? 0), { size, bold: look.bold }, 1)], {
        size,
        bold: look.bold === true,
        color: look.color ?? (look.header ? "muted" : "ink"),
        align: right ? "right" : "left",
        valign: "middle",
        caps: look.header,
        inset: [8 + (look.inset ?? 0), 2, 8, 2],
        line: 1.2,
      }),
      borderBottom: { color: look.header ? "ink" : "rule", width: look.header ? 2 : 1 },
      ...(look.fill ? { fill: look.fill } : {}),
    };
  };
  const headings = ["Metric", period ? `This ${period}` : "Latest", period ? `Last ${period}` : "Before", "Change", period ? `${periods} ${period}s` : `Last ${periods}`, "Target"];
  const table: Row[] = [
    { h: HEAD, header: true, cells: headings.map((words, i) => cell(words, i, { header: true })) },
    ...rows.map((r) => {
      const fill: Role | undefined = r.onTarget === false ? "badsoft" : undefined;
      const word = r.onTarget === null ? "No target" : r.onTarget ? "On target" : "Off target";
      const withAim = `${word} (${r.aim})`;
      const state = r.onTarget !== null && r.aim && measure.width(withAim, { size: 13, bold: true }) <= (cols[5]! - 32) * ROOM ? withAim : word;
      return {
        h: high,
        cells: [
          cell(r.name, 0, { bold: true, fill }),
          cell(r.latest, 1, { bold: true, size: 18, fill }),
          cell(r.before, 2, { color: "muted", fill }),
          cell(r.change, 3, { bold: true, color: r.tone, fill }),
          cell("", 4, { fill }),
          cell(state, 5, { fill, inset: 16, size: 13, bold: true, color: r.onTarget === null ? "muted" : r.onTarget ? "good" : "bad" }),
        ],
      };
    }),
  ];
  const left = (i: number) => x + cols.slice(0, i).reduce((a, b) => a + b, 0);
  const marks = rows.flatMap((r, n) => {
    const top = y + HEAD + n * high;
    const dot = r.onTarget === null ? [] : [pen.shape(r.onTarget ? "ellipse" : "rect", { x: left(5) + 8, y: top + high / 2 - 5, w: 10, h: 10 }, { fill: r.onTarget ? "good" : "bad" })];
    return [...spark(region, r.trend, r.aims, { x: left(4) + 24, y: top + high * 0.28, w: cols[4]! - 48, h: high * 0.44 }), ...dot];
  });
  return [pen.table(x, y, cols, table, "The figures of each Metric"), ...(marks.length ? [pen.group("Trends", "The trend of each Metric, and whether it is on target", marks)] : [])];
}

/** A large chart under its title: the newest column in the accent and the earlier ones quieter, or, with a part, stacked with the totals
 * above and a legend. Null where there is no value to draw. */
export function boardChart(region: Region, box: Box, slide: SlideSource, data: CanvasData, metric: Metric, part: Metric | undefined): Obj[] | null {
  const { pen, measure } = region;
  const { x, y, w, h } = box;
  const { periods, values } = historyOf(metric, data, periodCount(slide));
  if (!periods.length) return null;
  // Scaled to the largest value, unless that is one far above the rest: then to the middle one.
  const sizes = values.flatMap((v) => (v === null ? [] : [Math.abs(v)])).sort((a, b) => a - b);
  const [largest, middle] = [sizes.at(-1) ?? 0, sizes[Math.floor(sizes.length / 2)] ?? 0];
  const { by, letter } = scaleOf(middle < scaleOf(largest).by / 10 ? middle : largest);
  // A value far smaller than the scale keeps two figures of its own, never a bare "0".
  const places = (n: number) => (by > 1 && n !== 0 && Math.abs(n) < 1 ? Math.min(6, 1 - Math.floor(Math.log10(Math.abs(n)))) : by >= 1e6 ? (Math.abs(n) >= 1000 ? 0 : 2) : by === 1e3 ? 0 : metric.decimals);
  const written = (v: number | null) => (v === null ? null : writeNumber(v / by, places(v / by), data.numberStyle, {}));
  const unit = isWord(metric.unit) && letter ? `${SCALE_WORD[letter]} ${metric.unit}` : metric.unit_position === "after" ? `${letter}${metric.unit === "%" ? "%" : metric.unit}` : `${metric.unit}${letter}`;
  // A unit that is only a word the name already says ("leads") is left out of the title.
  const said = !unit || nameOf(metric).toLowerCase().includes(unit.toLowerCase());
  const categories = periods.map((p) => periodLabel(p, metric.period, data.yearStart, true).replaceAll(" ", " "));
  const title = measure.fit(said ? nameOf(metric) : `${nameOf(metric)}, ${unit}`, part ? w * 0.5 : w, { size: 16, bold: true }, 1);
  const top: Obj[] = [pen.text({ x, y, w: part ? w * 0.5 : w, h: 24 }, [title], { size: 16, bold: true, role: "chart-title", unit: unit || unitWords(metric.unit), wrap: false }), pen.rect({ x, y: y + 30, w, h: 2 }, "ink")];
  let series: ChartSeries[] = [{ name: nameOf(metric), values, color: "accent", pointColors: part ? undefined : values.map((_, i) => (i === values.length - 1 ? "accent" : "past")), words: values.map(written) }];
  if (part) {
    const known = new Map(latestOfEach(data.series[part.slug] ?? []).map((p) => [p.period, p.value]));
    const inside = periods.map((p, i) => (values[i] === null || !known.has(p) ? null : Math.min(known.get(p)!, values[i]!)));
    const rest = values.map((v, i) => (v === null ? null : v - (inside[i] ?? 0)));
    const other = typeof slide.options.rest === "string" ? slide.options.rest : "The rest";
    series = [
      { name: nameOf(part), values: inside, color: "accent" },
      { name: other, values: rest, color: "accentsoft" },
    ];
    let right = x + w;
    for (const entry of [...series].reverse()) {
      const wide = measure.columnFor([[entry.name, { size: 12 }]], 4);
      right -= wide;
      top.push(pen.text({ x: right, y: y + 4, w: wide, h: 18 }, [entry.name], { size: 12, color: "muted", wrap: false }));
      top.push(pen.rect({ x: right - 18, y: y + 7, w: 12, h: 12 }, entry.color));
      right -= 36;
    }
  }
  const aimed = (v: number) => written(v)!;
  const targets = slide.options.target === false ? [] : targetSeries(metric, data, periods, false, aimed);
  series.push(...targets);
  if (!targets.length && !part) series.push(...averageSeries(metric, values, aimed));
  // The totals of a stack stand above it, so the plot leaves them their line.
  const plot = { x, y: y + (part ? 56 : 40), w, h: h - (part ? 56 : 40) };
  const drawn = drawChart(pen, measure, plot, { kind: "columns", categories, series, stacked: Boolean(part), totals: part ? values.map(written) : undefined, strong: true, bracket: changeBracket(metric, data, periods, categories, values), alt: `${nameOf(metric)} over ${periods.length} periods` });
  return [...top, drawn.object];
}
