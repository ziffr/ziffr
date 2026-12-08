// Charts of a deck's slides (spec 0069; GLOSSARY: Slide), drawn as shapes: one group of columns or lines, markers,
// category names and direct labels. It looks the same in a browser, PowerPoint, Keynote and Google Slides. There are no
// legend boxes: a series is named at the end of its line. Labels never collide: a label with no free place is left out,
// the latest first to get one. Numbers come written by the caller, so there is one way figures are written. Pure.
import type { Measure } from "./measure";
import type { Box, GroupObj, Obj, Pen } from "./objects";
import type { Role } from "./theme";

/** One series of a chart. */
export type ChartSeries = {
  name: string;
  /** One value per category; null where there is none. */
  values: (number | null)[];
  color: Role;
  /** A colour per column, where some stand out. */
  pointColors?: Role[];
  /** How it is drawn; absent: as the chart's kind says. A `level` series is one thin line across the columns, as a
   * target: straight where it is the same everywhere, in steps between the columns where it changes. */
  as?: "columns" | "line" | "level";
  dash?: boolean;
  /** Each value as written, null for none. Absent: no value labels. */
  words?: (string | null)[];
  /** The colour of the value labels; inside stacked columns it must read on the column's colour. */
  wordColor?: Role;
  /** The series' name written at its last value, in place of a legend. */
  endLabel?: string;
  /** A level to read against, such as a target: its name is set quietly. */
  quiet?: boolean;
};

/** What a chart shows. */
export type ChartSpec = {
  kind: "columns" | "line";
  categories: string[];
  series: ChartSeries[];
  /** Column series stand on one another. */
  stacked?: boolean;
  /** The value range; absent: from the values, with zero for columns. */
  min?: number;
  max?: number;
  /** The total of each stack as written, set above it and above a target line there. */
  totals?: (string | null)[];
  /** A change said over the chart: a bracket from one category to another with its words. Left out of a low chart. */
  bracket?: { from: number; to: number; words: string };
  /** The room kept for names at the right, so that charts side by side match. */
  endRoom?: number;
  /** A large chart: every value larger and bold. */
  strong?: boolean;
  /** Alternative text: what the chart shows. */
  alt: string;
};

/** Where a drawn chart put its categories and values, so a slide can add a bracket or a note. */
export type ChartScale = { plot: Box; band: number; column: number; x: (category: number) => number; y: (value: number) => number };

const VALUE = 12;
/** The size of the values of a chart with room for them, and of a large chart's, which are all bold. */
const STRONG = 14;
const NAME = 12;
const LINE_HEIGHT = 1.35;
const MARK = 8;
/** The colours words are read in on a slide. */
const READS: Role[] = ["ink", "muted", "accent", "good", "bad"];

type Point = { x: number; y: number };

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Whether a line between two points runs through a box. */
function crosses(a: Point, b: Point, box: Box): boolean {
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 2) + 1;
  for (let k = 0; k <= steps; k++) {
    const x = a.x + ((b.x - a.x) * k) / steps;
    const y = a.y + ((b.y - a.y) * k) / steps;
    if (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) return true;
  }
  return false;
}

/** The width a name gets where every n-th category is named: one at either end may not reach past the chart. */
const nameRoom = (band: number, every: number) => (every === 1 ? band : (band * (every + 1)) / 2);

const plain = (words: string) => words.replaceAll("\u00a0", " ");

/** "Oct 25", "Nov 25" as "Oct" over "25", then "Nov": the year only under the first name and where it changes. */
function yearOnce(names: string[]): string[] | null {
  const split = names.map((name) => /^(\S+)\u00a0(\d{2}|\d{4})$/.exec(name));
  if (split.some((s) => !s)) return null;
  return split.map((s, i) => (i === 0 || split[i - 1]![2] !== s![2] ? `${s![1]}\n${s![2]}` : s![1]!));
}

/** Which categories are named, every one or every n-th counted from the last, with each name's lines written in. */
function categoryNames(measure: Measure, names: string[], band: number, size: number): { every: number; lines: number; shown: [category: number, name: string][] } {
  // Every period named, its year said once, before any period goes without a name.
  const short = yearOnce(names);
  const fits = (words: string) => words.split("\n").every((line) => measure.columnFor([[line, { size }]], 4) <= band);
  if (short && !names.every(fits) && short.every(fits)) return { every: 1, lines: 2, shown: [...short.entries()] };
  for (let every = 1; ; every++) {
    const shown = [...names.entries()].filter(([i]) => (names.length - 1 - i) % every === 0);
    const wrapped = shown.map(([, name]) => measure.wrap(name, nameRoom(band, every) - 4, { size }));
    // A name is never cut inside a word: the words of its lines are the words of the name.
    const whole = wrapped.every((lines, i) => lines.length <= 2 && plain(lines.join(" ")) === plain(shown[i]![1]));
    // The last name alone always stands, cut where it must be.
    if (whole || every >= names.length) {
      const lines = Math.max(1, ...wrapped.map((l) => Math.min(2, l.length)));
      return { every, lines, shown: shown.map(([i, name]) => [i, measure.fit(name, nameRoom(band, every) - 4, { size }, 2)]) };
    }
  }
}

/** The range the values are drawn in. Columns start at zero, so their heights compare. */
function rangeOf(spec: ChartSpec, columns: ChartSeries[]): [number, number] {
  const known = spec.series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const stacks = spec.stacked
    ? spec.categories.flatMap((_, i) => {
        const values = columns.map((s) => s.values[i] ?? 0);
        return [values.filter((v) => v > 0).reduce((a, b) => a + b, 0), values.filter((v) => v < 0).reduce((a, b) => a + b, 0)];
      })
    : [];
  const all = [...known, ...stacks, ...(columns.length ? [0] : [])];
  let low = all.length ? Math.min(...all) : 0;
  let high = all.length ? Math.max(...all) : 1;
  if (!columns.length) {
    const air = (high - low || Math.abs(high) || 1) * 0.1;
    low -= air;
    high += air;
  }
  low = spec.min ?? low;
  high = spec.max ?? high;
  return [low, high > low ? high : low + 1];
}

/** A chart's title above it: a mark in the accent, what is shown and its unit, on one line. */
export function chartTitle(pen: Pen, measure: Measure, at: { x: number; y: number; w: number }, words: string, unit: string): Obj[] {
  const setting = { size: 13, bold: true };
  // A unit the words already say is not said again ("Orders", not "Orders, orders"). The object still carries it.
  const spaced = (text: string) => ` ${text.toLowerCase().split(/[\s,;:()]+/).filter(Boolean).join(" ")} `;
  const said = spaced(words).includes(spaced(unit));
  const title = measure.fit(unit && !said ? `${words}, ${unit}` : words, at.w - 12, setting, 1);
  return [
    pen.rect({ x: at.x, y: at.y + 3, w: 4, h: 14 }, "accent"),
    pen.text({ x: at.x + 12, y: at.y, w: at.w - 12, h: 20 }, [title], { ...setting, role: "chart-title", unit, wrap: false }),
  ];
}

/** Draws a chart into a box. */
export function drawChart(pen: Pen, measure: Measure, box: Box, spec: ChartSpec): { object: GroupObj; scale: ChartScale; endRoom: number } {
  const kindOf = (s: ChartSeries) => s.as ?? spec.kind;
  const columns = spec.series.filter((s) => kindOf(s) === "columns");
  const count = Math.max(1, spec.categories.length);
  const ends = spec.series.filter((s) => s.endLabel);
  const named = ends.length ? Math.min(box.w * 0.28, Math.max(...ends.map((s) => measure.columnFor([[s.endLabel!, { size: VALUE, bold: !s.quiet }]], 10)))) : 0;
  const endRoom = Math.max(named, spec.endRoom ?? 0);
  const band = (box.w - endRoom) / count;
  // Type a step larger where the chart has the room for it.
  const roomy = band >= 52 && box.h >= 300;
  const size = spec.strong || roomy ? STRONG : VALUE;
  const labelHeight = Math.ceil(size * LINE_HEIGHT);
  const nameSize = roomy ? NAME + 1 : NAME;
  const names = categoryNames(measure, spec.categories, band, nameSize);
  const namesHeight = Math.ceil(names.lines * nameSize * LINE_HEIGHT) + 6;
  const [low, high] = rangeOf(spec, columns);
  // Room above the highest value for its label, and below the lowest where one stands under a column or a point.
  const under = spec.series.some((s) => s.words && (kindOf(s) !== "columns" || s.values.some((v) => v !== null && v < 0))) ? labelHeight + 4 : 0;
  // A bracket has a band of its own above everything else, so that nothing runs into it.
  const bracket = spec.bracket && box.h >= 220 ? spec.bracket : undefined;
  const head = bracket ? labelHeight + 24 : 0;
  const plot: Box = { x: box.x, y: box.y + head + labelHeight + 6, w: box.w - endRoom, h: Math.max(1, box.h - head - labelHeight - 6 - under - namesHeight) };
  const x = (i: number) => plot.x + i * band + band / 2;
  const y = (v: number) => plot.y + plot.h - ((v - low) / (high - low)) * plot.h;
  const column = band * 0.62;

  const marks: Obj[] = [];
  const segments: [Point, Point][] = [];
  /** Columns, level lines and points: a label stands beside them, never on them. */
  const solids: Box[] = [];
  const taken: Box[] = [];
  const labels: Obj[] = [];
  /** Writes a value at the first of these places that is free, if any is. `on` names a column it is written inside. */
  const place = (words: string, places: Box[], color: Role, bold: boolean, on?: Box) => {
    const free = places.find(
      (p) =>
        p.x >= box.x - 1 &&
        p.x + p.w <= box.x + box.w + 1 &&
        p.y >= box.y - 1 &&
        !taken.some((t) => overlaps(t, p)) &&
        !solids.some((t) => t !== on && overlaps(t, p)) &&
        !segments.some(([a, b]) => crosses(a, b, p)),
    );
    if (!free) return false;
    taken.push(free);
    labels.push(pen.text(free, [words], { size, line: LINE_HEIGHT, color, bold: bold || spec.strong === true, align: "center", wrap: false }));
    return true;
  };
  /** The box of a value label centred on a point, kept inside the chart. */
  const around = (words: string, centre: number, top: number, bold: boolean): Box => {
    const w = measure.columnFor([[words, { size, bold: bold || spec.strong === true }]], 2);
    return { x: Math.max(box.x, Math.min(centre - w / 2, box.x + box.w - w)), y: top, w, h: labelHeight };
  };
  /** A value's place beyond the end of its column (above it, or below where `down`), moved on past every line, column or
   * point in the way, so that nothing runs through it. Null where that would take it far from its column. */
  const clear = (at: Box, down = false): Box | null => {
    let spot = at;
    for (;;) {
      const crossing = segments.filter(([a, b]) => crosses(a, b, spot)).map(([a, b]) => ({ y: Math.min(a.y, b.y), h: Math.abs(a.y - b.y) }));
      const hit = [...solids.filter((s) => overlaps(s, spot)), ...crossing];
      if (!hit.length) return Math.abs(spot.y - at.y) <= labelHeight * 2.5 ? spot : null;
      spot = { ...spot, y: down ? Math.max(...hit.map((s) => s.y + s.h)) + 2 : Math.min(...hit.map((s) => s.y)) - labelHeight - 2 };
    }
  };
  /**
   * How a series' values are written. The order is the order they get a place in: the latest, the first, the highest and
   * the lowest before the others, from the latest back. Where values are too wide to stand side by side only those four
   * are written, so that a crowded chart does not name whichever happen to find room.
   */
  const labelling = (series: ChartSeries): { order: number[]; wordsAt: (category: number) => string | null } => {
    const known = series.values.flatMap((v, i) => (v === null ? [] : [{ v, i }]));
    const byValue = [...known].sort((a, b) => a.v - b.v);
    const keys = new Set([known[known.length - 1], known[0], byValue[byValue.length - 1], byValue[0]].flatMap((k) => (k ? [k.i] : [])));
    const order = [...new Set([...keys, ...known.map((k) => k.i).reverse()])];
    const words = series.words ?? [];
    const crowded = words.some((w) => w && measure.width(w, { size }) > band + 4);
    return { order, wordsAt: (i) => (crowded && !keys.has(i) ? null : (words[i] ?? null)) };
  };

  // ---- columns
  const top = Array<number>(count).fill(0);
  const bottom = Array<number>(count).fill(0);
  const columnLabels: (() => void)[] = [];
  /** The middle of each series' latest column, where a series that stands in a stack is named. */
  const middles = new Map<ChartSeries, number>();
  /** The columns in the strong colour, over which a target is drawn light. */
  const dark: Box[] = [];
  for (const series of columns) {
    const { order, wordsAt } = labelling(series);
    /** Where this series' values would stand with no target line. */
    const ends: Box[] = [];
    for (const i of order) {
      const v = series.values[i]!;
      const from = spec.stacked ? (v >= 0 ? top[i]! : bottom[i]!) : Math.max(low, Math.min(0, high));
      const to = spec.stacked ? from + v : v;
      if (spec.stacked) (v >= 0 ? top : bottom)[i] = to;
      const [a, b] = [y(from), y(to)];
      const shape = { x: x(i) - column / 2, y: Math.min(a, b), w: column, h: Math.abs(b - a) };
      const words = wordsAt(i);
      marks.push(pen.rect(shape, series.pointColors?.[i] ?? series.color, { alt: `${spec.categories[i]}, ${series.name}: ${series.words?.[i] ?? v}` }));
      solids.push(shape);
      if ((series.pointColors?.[i] ?? series.color) === "accent") dark.push(shape);
      // The first drawn is the latest.
      if (!middles.has(series)) middles.set(series, shape.y + shape.h / 2);
      if (!words) continue;
      if (spec.stacked) {
        // Inside its part, where the part is tall and wide enough for it.
        const inside = around(words, x(i), shape.y + (shape.h - labelHeight) / 2, true);
        if (shape.h >= labelHeight + 2 && inside.w <= column) columnLabels.push(() => place(words, [inside], series.wordColor ?? "ink", true, shape));
      } else {
        const at = around(words, x(i), v >= 0 ? b - labelHeight - 3 : b + 3, i === count - 1);
        // Beyond the column's end or, where a target line or a taller neighbour stands there, a little further. Where a
        // line runs through one value, those it passes close over go above it too: some above and some below the same
        // line would read as some figures having met it.
        if (v >= 0) ends.push(at);
        columnLabels.push(() => {
          // Target lines, and level dashed lines such as an average.
          const lines = [...solids.filter((l) => l.h <= 2), ...segments.filter(([a, b]) => a.y === b.y).map(([a, b]) => ({ x: a.x, y: a.y - 0.5, w: b.x - a.x, h: 1 }))];
          const crossed = ends.some((end) => lines.some((l) => overlaps(l, end)));
          const near = crossed && v >= 0 ? lines.filter((l) => l.x < at.x + at.w && l.x + l.w > at.x && l.y < at.y + at.h && at.y - l.y <= labelHeight * 1.5) : [];
          const beyond = clear(near.length ? { ...at, y: Math.min(...near.map((l) => l.y)) - labelHeight - 2 } : at, v < 0);
          if (beyond) place(words, [beyond], series.wordColor ?? "ink", i === count - 1);
        });
      }
    }
  }

  // ---- lines and levels
  const pointLabels: (() => void)[] = [];
  const endLabels: { words: string; at: number; color: Role; bold: boolean }[] = [];
  /** A thin level across a stretch, drawn light where it runs inside a strong column. */
  const level = (from: number, to: number, atY: number, color: Role, height: number, alt?: string) => {
    marks.push(pen.rect({ x: from, y: atY - height / 2, w: to - from, h: height }, color, { alt }));
    for (const c of dark) {
      const [left, right] = [Math.max(from, c.x), Math.min(to, c.x + c.w)];
      if (right > left && atY > c.y + 2 && atY < c.y + c.h) marks.push(pen.rect({ x: left, y: atY - height / 2, w: right - left, h: height }, "onaccent"));
    }
    solids.push({ x: from, y: atY - height / 2, w: to - from, h: height });
  };
  for (const series of spec.series) {
    const as = kindOf(series);
    const points = Array.from({ length: count }, (_, i) => (series.values[i] === null || series.values[i] === undefined ? null : { x: x(i), y: y(series.values[i]!) }));
    const last = points.reduce<Point | null>((found, p) => p ?? found, null);
    // A name in a fill's own pale colour would not be read: it takes the ink.
    const at = (spec.stacked ? middles.get(series) : undefined) ?? last?.y;
    if (series.endLabel && at !== undefined) endLabels.push({ words: series.endLabel, at, color: series.quiet ? "muted" : READS.includes(series.color) ? series.color : "ink", bold: !series.quiet });
    if (as === "columns") continue;
    if (as === "line") {
      const known = points.filter((p) => p !== null);
      const flat = known.length > 1 && known.every((p) => p.y === known[0]!.y);
      // A level line is one line, so that its dashes run through.
      const pairs = flat ? [[known[0]!, known[known.length - 1]!] as const] : points.slice(1).map((p, i) => [points[i]!, p] as const);
      for (const [a, b] of pairs) {
        if (!a || !b) continue;
        segments.push([a, b]);
        marks.push(pen.line([a.x, a.y], [b.x, b.y], { color: series.color, width: series.dash ? 1 : 2.5, dash: series.dash }));
      }
    }
    if (as === "level") {
      // One line across the columns, stepping in the gap between two of them where the value changes.
      const alt = `${series.name}: ${series.endLabel ?? series.name}`;
      const [start, end] = [x(0) - column / 2, x(count - 1) + column / 2];
      for (let i = 0; i < count; ) {
        const p = points[i];
        let next = i + 1;
        while (p && points[next]?.y === p.y) next++;
        if (p) {
          const before = points[i - 1];
          level(Math.max(start, p.x - band / 2), Math.min(end, x(next - 1) + band / 2), p.y, series.color, 1.25, alt);
          if (before) level(p.x - band / 2 - 0.625, p.x - band / 2 + 0.625, (p.y + before.y) / 2, series.color, Math.abs(p.y - before.y) + 1.25, alt);
        }
        i = next;
      }
      continue;
    }
    const { order, wordsAt } = labelling(series);
    for (const i of order) {
      const p = points[i]!;
      if (!p) continue;
      const words = wordsAt(i);
      const alt = `${spec.categories[i]}, ${series.name}: ${series.words?.[i] ?? series.values[i]}`;
      // A dashed line is a level to read against: it gets no points of its own.
      if (!series.dash) {
        const solid = { x: p.x - MARK / 2, y: p.y - MARK / 2, w: MARK, h: MARK };
        marks.push(pen.shape("ellipse", solid, { fill: series.color, alt }));
        solids.push(solid);
      }
      if (!words) continue;
      const bold = i === count - 1;
      const above = around(words, p.x, p.y - MARK / 2 - labelHeight - 1, bold);
      const below = around(words, p.x, p.y + MARK / 2 + 1, bold);
      // A point lower than both its neighbours is named below itself, so the lines do not run through the name.
      const lowest = [points[i - 1], points[i + 1]].every((q) => !q || q.y <= p.y) && Boolean(points[i - 1] || points[i + 1]);
      // Where the lines run through both, beside the point: above or below it, to the side the lines leave free.
      const beside = [above, below].flatMap((at) => [at.w / 2 + 3, -at.w / 2 - 3].map((step) => ({ ...at, x: at.x + step })));
      pointLabels.push(() => place(words, [...(lowest ? [below, above] : [above, below]), ...beside], series.wordColor ?? "ink", bold));
    }
  }

  // The names at the ends first, spread so none stands on another; then the values, which give way to them.
  endLabels.sort((a, b) => a.at - b.at);
  const spread = endLabels.map((e) => {
    const words = measure.fit(e.words, endRoom - 6, { size: VALUE, bold: e.bold }, 2);
    return { ...e, words, h: labelHeight * words.split("\n").length };
  });
  let free = box.y;
  let below = spread.reduce((sum, e) => sum + e.h, 0);
  for (const e of spread) {
    const at = Math.min(Math.max(e.at - e.h / 2, free), plot.y + plot.h - below);
    free = at + e.h;
    below -= e.h;
    const spot = { x: plot.x + plot.w + 6, y: at, w: endRoom - 6, h: e.h };
    taken.push(spot);
    labels.push(pen.text(spot, [e.words], { size: VALUE, line: LINE_HEIGHT, color: e.color, bold: e.bold }));
  }
  for (const write of [...columnLabels, ...pointLabels]) write();
  // The total of each stack above it, clear of a target line that stands there.
  for (const [i, words] of (spec.totals ?? []).entries()) {
    if (!words) continue;
    const at = clear(around(words, x(i), y(top[i]!) - labelHeight - 2, true));
    if (at) place(words, [at], "ink", true);
  }

  if (bracket) {
    const [left, right, across] = [x(bracket.from), x(bracket.to), box.y + labelHeight + 8];
    /** Where the leader to a category ends: clear above whatever stands there. */
    const foreOf = (centre: number) => Math.max(across + 8, Math.min(plot.y + plot.h, ...[...solids, ...taken].filter((s) => s.x <= centre && centre <= s.x + s.w).map((s) => s.y)) - 6);
    const thin = { color: "muted" as const, width: 1 };
    marks.push(pen.line([left, across], [right, across], thin), pen.line([left, across], [left, foreOf(left)], thin), pen.line([right, across], [right, foreOf(right)], { ...thin, arrow: true }));
    const at = around(bracket.words, (left + right) / 2, box.y, true);
    labels.push(pen.text({ ...at, x: Math.max(box.x, Math.min(at.x, plot.x + plot.w - at.w)) }, [bracket.words], { size, line: LINE_HEIGHT, color: "ink", bold: true, align: "center", wrap: false }));
  }

  if (columns.length) marks.push(pen.line([plot.x, y(Math.max(low, Math.min(0, high)))], [plot.x + plot.w, y(Math.max(low, Math.min(0, high)))], { color: "muted" }));
  for (const [i, name] of names.shown) {
    const wide = band * names.every;
    const [start, end] = [x(i) - wide / 2, x(i) + wide / 2];
    const edge = names.every > 1 && (start < plot.x || end > plot.x + plot.w);
    const w = edge ? (band * (names.every + 1)) / 2 : wide;
    const left = edge ? (start < plot.x ? plot.x : plot.x + plot.w - w) : start;
    const align = edge ? (start < plot.x ? "left" : "right") : "center";
    labels.push(pen.text({ x: left + 2, y: plot.y + plot.h + under + 6, w: w - 4, h: namesHeight - 6 }, [name], { size: nameSize, line: LINE_HEIGHT, color: "muted", align }));
  }

  return { object: pen.group("Chart", spec.alt, [...marks, ...labels]), scale: { plot, band, column, x, y }, endRoom };
}
