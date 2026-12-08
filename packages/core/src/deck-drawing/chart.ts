// Charts of a deck's slides (spec 0069; GLOSSARY: Slide), drawn as shapes: one group of columns or lines, markers,
// category names and direct labels. It looks the same in a browser, PowerPoint, Keynote and Google Slides. There are no
// legend boxes: a series is named at the end of its line. Labels never collide, and a value stays by its own mark: a
// label with no free place there is left out, the latest first to get one. Numbers come written by the caller, so there is one way figures are written. Pure.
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
   * target: straight where it is the same everywhere, in steps between the columns where it changes, and a short line
   * of its own for each category where a step is large. */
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
  /** The total of each stack as written, set above it. */
  totals?: (string | null)[];
  /** A change said over the chart: a bracket from one category to another with its words, or the words alone where the
   * bracket's legs would be long. Left out of a low chart. */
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
/** The longest leg a bracket has, and the height of a step of a level, as a share of the plot, that is still joined. */
const LEG = 60;
const STEP = 0.25;
/** The colours words are read in on a slide. */
const READS: Role[] = ["ink", "muted", "accent", "good", "bad"];

type Point = { x: number; y: number };

/** A flat line or the riser of a step: drawn last, in pieces, so that it can be left open around a value that has no
 * other place by its own mark. */
type Flat = { box: Box; make: (piece: Box) => Obj };

/** What is left of a thin box, along its length, once the holes that meet it are taken out. */
function cut(box: Box, holes: Box[]): Box[] {
  const [at, long] = box.w >= box.h ? (["x", "w"] as const) : (["y", "h"] as const);
  let pieces = [box];
  for (const hole of holes) {
    pieces = pieces.flatMap((p) => {
      if (!overlaps(p, hole)) return [p];
      const ends = [
        { ...p, [long]: hole[at] - 2 - p[at] },
        { ...p, [at]: hole[at] + hole[long] + 2, [long]: p[at] + p[long] - hole[at] - hole[long] - 2 },
      ];
      // A stub of a level between two values reads as a minus sign: only a stretch long enough to be a line stays.
      return ends.filter((e) => e[long] > (long === "w" ? 14 : 2));
    });
  }
  return pieces;
}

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

/** Where a change's words stand over its two categories, and the bracket's lines: none where a leg would be long, since
 * legs down much of the chart say less than the words alone. */
function bracketAt(pen: Pen, [left, right]: [number, number], wide: Box, { box, plot }: { box: Box; plot: Box }, drawn: { solids: Box[]; segments: [Point, Point][] }): { words: Box; legs: Obj[] } {
  const head = box.y + wide.h + 8;
  /** Where the leader to a category ends: clear above whatever stands there. */
  const foreOf = (centre: number) => Math.min(plot.y + plot.h, ...drawn.solids.filter((s) => s.x <= centre && centre <= s.x + s.w).map((s) => s.y)) - 6;
  const fores = [foreOf(left), foreOf(right)] as const;
  const wordsAt = (across: number): Box => ({ ...wide, x: Math.max(box.x, Math.min(wide.x, plot.x + plot.w - wide.w)), y: across - wide.h - 8 });
  /** Whether the words and the line across have nothing in their way at this height. */
  const clear = (across: number) =>
    [wordsAt(across), { x: left, y: across - 2, w: right - left, h: 4 }].every(
      (b) => !drawn.solids.some((s) => overlaps(s, b)) && !drawn.segments.some(([p, q]) => crosses(p, q, b)),
    );
  // Down to just over the two categories where there is room, else in the band at the top.
  const low = Math.max(head, Math.min(...fores) - 14);
  const across = clear(low) ? low : head;
  if (Math.max(...fores) - across > LEG) return { words: wordsAt(across), legs: [] };
  const thin = { color: "muted" as const, width: 1 };
  const [a, b] = [Math.max(across + 8, fores[0]), Math.max(across + 8, fores[1])];
  return { words: wordsAt(across), legs: [pen.line([left, across], [right, across], thin), pen.line([left, across], [left, a], thin), pen.line([right, across], [right, b], { ...thin, arrow: true })] };
}

/** Draws a chart into a box. */
export function drawChart(pen: Pen, measure: Measure, box: Box, spec: ChartSpec): { object: GroupObj; scale: ChartScale; endRoom: number } {
  const kindOf = (s: ChartSeries) => s.as ?? spec.kind;
  const columns = spec.series.filter((s) => kindOf(s) === "columns");
  const count = Math.max(1, spec.categories.length);
  const ends = spec.series.filter((s) => s.endLabel);
  const named = ends.length ? Math.min(box.w * 0.28, Math.max(...ends.map((s) => measure.columnFor([[s.endLabel!, { size: VALUE, bold: !s.quiet }]], 10)))) : 0;
  // Room beside the last column for its value where that is wider than the column's share: beside the column where the
  // columns before it stand in its way, else only so far that the names at the ends do not.
  const lead = (() => {
    const only = !spec.stacked && columns.length === 1 ? columns[0]! : undefined;
    const known = only?.values.flatMap((v, i) => (v === null ? [] : [{ v, i }])) ?? [];
    const last = known.at(-1);
    const words = last && only?.words?.[last.i];
    if (!last || !words) return 0;
    const share = (box.w - Math.max(named, spec.endRoom ?? 0)) / count;
    const wide = measure.columnFor([[words, { size: STRONG, bold: true }]], 2);
    if (wide <= share) return 0;
    const walled = known.slice(-3, -1).some((k) => Math.sign(k.v) === Math.sign(last.v) && Math.abs(k.v) >= Math.abs(last.v));
    return walled ? wide + 3 : ends.length ? (wide - share * 0.62) / 2 : 0;
  })();
  const endRoom = Math.max(named, spec.endRoom ?? 0) + lead;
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
  const under = spec.series.some((s) => (s.words || spec.totals) && (kindOf(s) !== "columns" || s.values.some((v) => v !== null && v < 0))) ? labelHeight + 4 : 0;
  // A bracket has a band of its own above everything else, so that nothing runs into it.
  const bracket = spec.bracket && box.h >= 220 ? spec.bracket : undefined;
  const head = bracket ? labelHeight + 24 : 0;
  const plot: Box = { x: box.x, y: box.y + head + labelHeight + 6, w: box.w - endRoom, h: Math.max(1, box.h - head - labelHeight - 6 - under - namesHeight) };
  const x = (i: number) => plot.x + i * band + band / 2;
  const y = (v: number) => plot.y + plot.h - ((v - low) / (high - low)) * plot.h;
  // One or two periods do not make columns as wide as half a slide.
  const column = Math.min(band * 0.62, 140);

  const marks: (Obj | Flat)[] = [];
  /** The level lines among the solids, and the values written over a gap in them. */
  const levels = new Set<Box>();
  const holes: Box[] = [];
  const segments: [Point, Point][] = [];
  /** Columns, level lines and points: a label stands beside them, never on them. */
  const solids: Box[] = [];
  const taken: Box[] = [];
  const labels: Obj[] = [];
  /** Writes a value at the first of these places that is free, if any is. `on` names a column it is written inside;
   * `through` opens the level lines there, for a value that has no other place by its mark. */
  const place = (words: string, places: Box[], color: Role, bold: boolean, { on, through }: { on?: Box; through?: boolean } = {}) => {
    const free = places.find(
      (p) =>
        p.x >= box.x - 1 &&
        p.x + p.w <= box.x + box.w + 1 &&
        p.y >= box.y - 1 &&
        !taken.some((t) => overlaps(t, p)) &&
        !solids.some((t) => t !== on && !(through && levels.has(t)) && overlaps(t, p)) &&
        !segments.some(([a, b]) => !(through && a.y === b.y) && crosses(a, b, p)),
    );
    if (!free) return false;
    taken.push(free);
    if (through) holes.push(free);
    labels.push(pen.text(free, [words], { size, line: LINE_HEIGHT, color, bold: bold || spec.strong === true, align: "center", wrap: false }));
    return true;
  };
  /** The box of a value label centred on a point, kept inside the chart. */
  const around = (words: string, centre: number, top: number, bold: boolean): Box => {
    const w = measure.columnFor([[words, { size, bold: bold || spec.strong === true }]], 2);
    return { x: Math.max(box.x, Math.min(centre - w / 2, box.x + box.w - w)), y: top, w, h: labelHeight };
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
  const latestLabels: (() => void)[] = [];
  /** The middle of each series' latest column, where a series that stands in a stack is named. */
  const middles = new Map<ChartSeries, number>();
  /** The columns in the strong colour, over which a target is drawn light. */
  const dark: Box[] = [];
  for (const series of columns) {
    const { order, wordsAt } = labelling(series);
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
        if (shape.h >= labelHeight + 2 && inside.w <= column) columnLabels.push(() => place(words, [inside], series.wordColor ?? "ink", true, { on: shape }));
      } else {
        // A value stays with its own column: just beyond its end or, where a target line or a taller neighbour stands
        // there, just inside its end. Only a column too short or narrow for that opens the line around its value.
        const bold = i === count - 1;
        const at = around(words, x(i), v >= 0 ? b - labelHeight - 3 : b + 3, bold);
        const fill = series.pointColors?.[i] ?? series.color;
        const onFill: Role = fill === "accent" || fill === "good" || fill === "bad" ? "onaccent" : "ink";
        const inside = at.w <= column ? [2, labelHeight * 0.6].filter((down) => down + labelHeight + 1 <= shape.h).map((down) => ({ ...at, y: v >= 0 ? b + down : b - down - labelHeight })) : [];
        const beside = bold ? [{ ...at, x: x(i) + column / 2 + 2, y: b - labelHeight / 2 }] : [];
        (bold && lead ? latestLabels : columnLabels).push(() => {
          const color = series.wordColor ?? "ink";
          if (place(words, [at], color, bold) || place(words, inside, onFill, bold, { on: shape })) return;
          if (!place(words, [at], color, bold, { through: true }) && !place(words, beside, color, bold)) place(words, beside, color, bold, { through: true });
        });
      }
    }
  }

  // ---- lines and levels
  const pointLabels: (() => void)[] = [];
  const endLabels: { words: string; at: number; color: Role; bold: boolean }[] = [];
  /** A thin level across a stretch, drawn light where it runs inside a strong column. */
  const level = (from: number, to: number, atY: number, color: Role, height: number, alt?: string) => {
    const whole = { x: from, y: atY - height / 2, w: to - from, h: height };
    marks.push({ box: whole, make: (piece) => pen.rect(piece, color, { alt }) });
    for (const c of dark) {
      const [left, right] = [Math.max(from, c.x), Math.min(to, c.x + c.w)];
      if (right > left && atY > c.y + 2 && atY < c.y + c.h) marks.push({ box: { ...whole, x: left, w: right - left }, make: (piece) => pen.rect(piece, "onaccent") });
    }
    solids.push(whole);
    levels.add(whole);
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
        const look = { color: series.color, width: series.dash ? 1 : 2.5, dash: series.dash };
        if (series.dash && a.y === b.y) marks.push({ box: { x: a.x, y: a.y - 0.5, w: b.x - a.x, h: 1 }, make: (piece) => pen.line([piece.x, a.y], [piece.x + piece.w, a.y], look) });
        else marks.push(pen.line([a.x, a.y], [b.x, b.y], look));
      }
    }
    if (as === "level") {
      // One line across the columns, stepping in the gap between two of them where the value changes. Large steps would
      // draw boxes that outweigh the columns, so then each category has a line of its own and nothing joins them.
      const alt = `${series.name}: ${series.endLabel ?? series.name}`;
      const [start, end] = [x(0) - column / 2, x(count - 1) + column / 2];
      const apart = points.some((p, i) => p && points[i - 1] && Math.abs(p.y - points[i - 1]!.y) > plot.h * STEP);
      const half = Math.min(band * 0.42, column / 2 + 4);
      if (apart) {
        for (const p of points) if (p) level(Math.max(start, p.x - half), Math.min(end, p.x + half), p.y, series.color, 1.25, alt);
        continue;
      }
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
      const spots = [...(lowest ? [below, above] : [above, below]), ...beside];
      pointLabels.push(() => {
        const color = series.wordColor ?? "ink";
        if (!place(words, spots, color, bold)) place(words, spots, color, bold, { through: true });
      });
    }
  }

  // The latest value first of all. Then the names at the ends, spread so none stands on another and past that value
  // where the two would meet; then the other values, which give way to both.
  for (const write of latestLabels) write();
  endLabels.sort((a, b) => a.at - b.at);
  const spread = endLabels.map((e) => {
    const words = measure.fit(e.words, endRoom - lead - 6, { size: VALUE, bold: e.bold }, 2);
    return { ...e, words, h: labelHeight * words.split("\n").length };
  });
  let free = box.y;
  let below = spread.reduce((sum, e) => sum + e.h, 0);
  for (const e of spread) {
    const at = Math.min(Math.max(e.at - e.h / 2, free), plot.y + plot.h - below);
    free = at + e.h;
    below -= e.h;
    const near = { x: plot.x + plot.w + 6, y: at, w: endRoom - lead - 6, h: e.h };
    const spot = taken.some((t) => overlaps(t, near)) ? { ...near, x: near.x + lead } : near;
    taken.push(spot);
    labels.push(pen.text(spot, [e.words], { size: VALUE, line: LINE_HEIGHT, color: e.color, bold: e.bold }));
  }
  for (const write of [...columnLabels, ...pointLabels]) write();
  // The total of each stack by its end, the target line left open where it stands there.
  for (const [i, words] of (spec.totals ?? []).entries()) {
    if (!words) continue;
    const at = around(words, x(i), top[i] === 0 && bottom[i]! < 0 ? y(bottom[i]!) + 2 : y(top[i]!) - labelHeight - 2, true);
    if (!place(words, [at], "ink", true)) place(words, [at], "ink", true, { through: true });
  }

  if (bracket) {
    const wide = around(bracket.words, (x(bracket.from) + x(bracket.to)) / 2, box.y, true);
    const drawn = bracketAt(pen, [x(bracket.from), x(bracket.to)], wide, { box, plot }, { solids: [...solids, ...taken], segments });
    marks.push(...drawn.legs);
    labels.push(pen.text(drawn.words, [bracket.words], { size, line: LINE_HEIGHT, color: "ink", bold: true, align: "center", wrap: false }));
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

  const drawn = marks.flatMap((m) => ("make" in m ? cut(m.box, holes).map(m.make) : [m]));
  return { object: pen.group("Chart", spec.alt, [...drawn, ...labels]), scale: { plot, band, column, x, y }, endRoom };
}
