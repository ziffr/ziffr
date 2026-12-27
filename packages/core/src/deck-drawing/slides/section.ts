// The slides of a Dashboard's Sections (GLOSSARY: Section, Slide Type): one Section, its line as the headline and its cards as they stand on the Dashboard, on as many slides as they
// need; and the Summary, a row per Section with its line. Visibility: the line is worded here from the viewer's own data, which holds only Metrics they see, and the Summary says only what
// the shown Section slides say. Pure.
import type { SectionSlideCard } from "@ziffr/pack";
import { sectionOptions, sectionWidgets } from "../../deck-sections";
import { attainmentShown, attainmentText, COMPARE_LABEL, gapText, limitText, resolverFrom, summary } from "../../compare";
import { compactValue, formatChange, MINUS, targetLabel } from "../../format";
import { cardStatus, sectionLine, sectionText, type SectionPart } from "../../section-rules";
import { keep, type Box, type Obj, type Para, type Run } from "../objects";
import type { CanvasData, Metric } from "../../types";
import { CARD_GAP, FIGURE_H, sectionPages, type SectionRow } from "../section-pages";
import type { Region, SlideType } from "../slide-type";
import type { Role } from "../theme";
import { plain } from "../../formula-tree";
import { drawChart } from "../chart";
import { standingOf, type Standing } from "./board";
import { drawPlot, figureOf, periodCount, trendOf, type Trend } from "./figures";
import { listedData, nameOf, NOT_THERE, sourceOf } from "./listed";
import { pagesOf } from "./rows";
import { table, type TableContent } from "./table";

/** One footer figure of a card, such as "96 % of target" or "YoY ↗ +24.2 %": it stays together on a line. */
type Foot = Run[];
type Figure = { kind: "figure"; name: string; standing: Standing | null; period: string; chip: { words: string; on: boolean } | null };
type Drawn = Figure | { kind: "charts"; title: string; trends: Trend[]; foots: Foot[][] } | { kind: "table"; title: string; content: TableContent } | { kind: "words"; title: string; words: string };
type DrawnRow = Omit<SectionRow, "cells"> & { cells: { x: number; y: number; w: number; h: number; drawn: Drawn }[] };
/** What a Section slide shows: its rows of cards on this slide, and which of its slides it is. */
export type SectionContent = { name: string; line: SectionPart[]; pages: DrawnRow[][]; part: number; of: number; titled?: boolean };

/** How much of a box a measured word may take: fonts differ a little between screen and file. */
const ROOM = 0.94;
/** The most characters of a line that a headline holds in every Deck Design; a longer one stands whole under the Section's name. */
const HEADLINE_LINE = 100;

/** The colour of a Section's line: bad where any part is, good where a part is and none is bad. */
export const lineTone = (line: readonly SectionPart[]): "good" | "bad" | undefined => (line.some((p) => p.tone === "bad") ? "bad" : line.some((p) => p.tone === "good") ? "good" : undefined);
const arrow = (n: number) => (n > 0 ? "↗ " : n < 0 ? "↘ " : "→ ");

/** The footer of a card as the Dashboard words it under a Widget: how the value stands to its target, then the change on the period before and on the year before. Visibility: only this Metric's
 * own values and targets are read. A comparison with nothing to compare with is left out. */
function footOf(metric: Metric, data: CanvasData): Foot[] {
  const s = summary(metric, resolverFrom([{ ...metric, formula: null }], data.series, data), data.targets[metric.id], { keys: ["prev", "yoy"], yearStart: data.yearStart, attainmentMethod: data.attainmentMethod });
  if (s.value === undefined) return [];
  const style = data.numberStyle;
  const tone: Role = s.onTarget ? "good" : "bad";
  const limit = s.target ? limitText(metric, s.value, s.target, style) : null;
  const goal: Foot | null =
    limit !== null ? [{ t: limit, color: tone, bold: true }]
    : attainmentShown(s.attainment) ? [{ t: attainmentText(s.attainment, style), color: tone, bold: true }, { t: " of target", color: "muted" }]
    : s.gap !== null ? [{ t: gapText(metric, s.gap, style), color: tone, bold: true }]
    : null;
  const changes = s.comparisons.filter((c) => c.available).map((c): Foot => {
    const by = c.pct === null || c.pct === undefined ? `${c.abs! > 0 ? "+" : c.abs! < 0 ? MINUS : "±"}${compactValue(metric, Math.abs(c.abs!), style)}` : formatChange(c.pct, style);
    return [{ t: c.key === "prev" ? "vs prev. " : `${COMPARE_LABEL[c.key]} `, color: "muted" }, { t: `${arrow(c.pct ?? c.abs ?? 0)}${by}`, bold: true }];
  });
  // Runs do not pass `para`, so their numbers are kept with their units here.
  return [...(goal ? [goal] : []), ...changes].map((f) => f.map((r) => ({ ...r, t: keep(r.t) })));
}

/** A Section's name on one of its slides: "Revenue (1 of 2)". */
export const partName = (name: string, part: number, of: number) => (of > 1 ? `${name} (${part} of ${of})` : name);

const lineRuns = (line: readonly SectionPart[]): Para => ({ runs: line.flatMap((p, i) => [...(i ? [{ t: " · ", color: "muted" as Role }] : []), { t: keep(p.text), color: (p.tone === "neutral" ? "ink" : p.tone) as Role }]) });

/** One Section of a Dashboard. */
export const section: SlideType<SectionContent> = {
  id: "section",
  section: "Sections",
  agenda: false,
  wide: true,
  /** The Section's name, its line and its cards, from the numbers this reader is sent. */
  fill(slide, data, deck) {
    const listed = listedData(slide, data);
    if (!listed) return NOT_THERE;
    const options = sectionOptions(slide);
    const name = plain(options.name ?? "");
    const byId = new Map(listed.metrics.map((m) => [m.id, m]));
    const count = periodCount({ ...slide, options: {} });
    const drawn = (c: SectionSlideCard, ids: number[], from: number): Drawn => {
      const metrics = ids.map((id) => byId.get(id)!);
      const title = c.title ? plain(c.title) : "";
      if (c.form === "number") {
        const metric = metrics[0]!;
        const { period } = figureOf(metric, listed.data);
        // The same judgement and words as the chip on the Dashboard card, and as the Section's line.
        const status = cardStatus(metric.id, listed.data);
        const chip = status ? { words: targetLabel(metric.polarity, status), on: status === "on" } : null;
        return { kind: "figure", name: title || nameOf(metric), standing: standingOf(metric, listed.data), period, chip };
      }
      if (c.form === "chart") {
        const units = [...new Set(metrics.map((m) => m.unit))];
        const unit = units.length === 1 ? units[0]! : "";
        // A short unit ("€", "%") is written with the values; only a longer one is added to the title.
        const short = unit.length <= 2;
        const trends = metrics.map((m) => trendOf(m, listed.data, { count, form: c.line ? "line" : undefined, target: true, unit: m.unit.length <= 2 }));
        // The card is named once, by its own title.
        const named = title || metrics.map(nameOf).join(" and ");
        return { kind: "charts", title: !short && !named.toLowerCase().includes(unit.toLowerCase()) ? `${named}, ${unit}` : named, trends, foots: metrics.map((m) => footOf(m, listed.data)) };
      }
      const filled = table.fill({ ...slide, type: "table", metrics: ids, options: {}, headline: null, answers: [] }, listed.data, { ...deck, dense: false });
      return "cannot" in filled ? { kind: "words", title, words: filled.cannot } : { kind: "table", title, content: { ...filled.content, from: from + 1, of: c.metrics.length } };
    };
    const pages = sectionPages(options.cards ?? []).map((rows) => rows.map(({ cells, ...row }) => ({ ...row, cells: cells.map(({ card: c, metrics, from, ...at }) => ({ ...at, drawn: drawn(c, metrics, from) })) })));
    const { bar, widgets } = sectionWidgets(options);
    const line = sectionLine(bar, widgets, listed.data).map((p) => ({ ...p, text: plain(p.text) }));
    const said = sectionText(line);
    const long = said.length > HEADLINE_LINE;
    const full = options.appendix ? `Appendix · ${name}` : name;
    // Where the headline is the Section's name (no line, or one too long), the name stands there only.
    const headline = long || !said ? full : said;
    const titled = slide.headline ? plain(slide.headline) === full : headline === full;
    return { name: full, line, tone: lineTone(line), headline, source: sourceOf(listed.metrics), content: { name, line: long ? line : [], pages, part: 1, of: pages.length, titled } };
  },
  /** One slide per page; each names the Section and says its line again. */
  pages: (content) => content.pages.map((page, i) => ({ ...content, pages: [page], part: i + 1 })),
  /** The line as the headline is drawn by the frame; here the cards stand in the rows of the Dashboard. */
  draw(content, region) {
    const { pen, measure, design } = region;
    const objects: Obj[] = [];
    let top = region.y;
    // A kicker design has the name over the headline.
    // Under a headline that already is the name, only which of its slides this is.
    const over = !content.titled ? partName(content.name, content.part, content.of) : content.of > 1 ? `${content.part} of ${content.of}` : "";
    if (design.id !== "kicker" && over) {
      objects.push(pen.text({ x: region.x, y: top, w: region.w, h: 20 }, [measure.fit(over, region.w, { size: 14, bold: true }, 1)], { size: 14, bold: true, color: "accent", wrap: false }));
      top += 28;
    }
    if (content.line.length) {
      const lines = measure.wrap(sectionText(content.line), region.w, { size: 16 }).length;
      objects.push(pen.text({ x: region.x, y: top, w: region.w, h: lines * 23 }, [lineRuns(content.line)], { size: 16, line: 1.35 }));
      top += lines * 23 + 12;
    }
    return [...objects, ...drawRows(content.pages[0] ?? [], { ...region, y: top, h: region.y + region.h - top })];
  },
};

/** Rows from top to bottom: single figures as low as they read well, the others sharing the rest. */
function drawRows(rows: DrawnRow[], region: Region): Obj[] {
  const only = rows.every((r) => r.figures);
  const figureH = only ? Math.min(168, (region.h - CARD_GAP * (rows.length - 1)) / rows.length) : FIGURE_H;
  const shares = rows.reduce((n, r) => n + (r.figures ? 0 : r.units), 0);
  const free = region.h - CARD_GAP * (rows.length - 1) - rows.filter((r) => r.figures).length * figureH;
  let y = region.y;
  return rows.flatMap((row) => {
    const h = row.figures ? figureH : (free * row.units) / shares;
    const at = y;
    y += h + CARD_GAP;
    return row.cells.flatMap((c) => drawCell(c.drawn, { ...region, x: region.x + c.x * (region.w + CARD_GAP), y: at + c.y * (h + CARD_GAP), w: c.w * (region.w + CARD_GAP) - CARD_GAP, h: c.h * (h + CARD_GAP) - CARD_GAP }));
  });
}

/** The space between a card's border and what is in it. */
const PAD = 16;
/** What a card's title takes above its content. */
const TITLE_H = 28;
const FOOT_LINE = 17, FOOT_GAP = 14;
/** What a chart card must keep for its plot under the title once it has a footer. */
const PLOT_MIN = 100;

/** A card and its title: a number card is a tinted box; a detail widget (chart, table) is framed as the Dashboard prints it, the slide's own surface inside a thin, slightly rounded border.
 * Answers with the room left in it. */
function framed({ pen, measure }: Region, box: Box, title: string, tinted = false): { objects: Obj[]; inner: Box } {
  const inner = { x: box.x + PAD, y: box.y + 12, w: box.w - 2 * PAD, h: box.h - 24 };
  const stroke = { color: "rule" as const, width: 1 };
  const objects: Obj[] = [tinted ? pen.rect(box, "canvas", { stroke }) : pen.shape("roundRect", box, { fill: "surface", stroke })];
  if (!title) return { objects, inner };
  objects.push(pen.text({ x: inner.x, y: inner.y, w: inner.w, h: 22 }, [measure.fit(title, inner.w, { size: 16, bold: true }, 1)], { size: 16, bold: true, wrap: false }));
  return { objects, inner: { ...inner, y: inner.y + TITLE_H, h: inner.h - TITLE_H } };
}

/** The footer figures on up to two lines: the largest size that holds them all, else the last ones are left out; none is cut. */
function footLines({ measure }: Region, foot: Foot[], width: number): { size: 13 | 12 | 11; lines: Foot[][] } {
  const wide = (items: Foot[], size: number) => items.reduce((n, f) => n + f.reduce((m, r) => m + measure.width(r.t, { size, bold: r.bold }), 0), 0) + (items.length - 1) * FOOT_GAP;
  let found: { size: 13 | 12 | 11; lines: Foot[][] } = { size: 11, lines: [] };
  for (const size of [13, 12, 11] as const) {
    const lines: Foot[][] = [];
    for (const item of foot) {
      const last = lines.at(-1);
      if (last && wide([...last, item], size) <= width * ROOM) last.push(item);
      else if (wide([item], size) <= width * ROOM) lines.push([item]);
    }
    found = { size, lines: lines.slice(0, 2) };
    if (found.lines.flat().length === foot.length) break;
  }
  return found;
}

/** The height the hairline and the footer figures take at the foot of a card. */
const footHeight = (lines: Foot[][]) => (lines.length ? lines.length * FOOT_LINE + 9 : 0);

/** A hairline and under it the footer figures, at the bottom of the box. */
function footer(region: Region, box: Box, { size, lines }: ReturnType<typeof footLines>): Obj[] {
  if (!lines.length) return [];
  const { pen } = region;
  const top = box.y + box.h - footHeight(lines);
  const gap: Run = { t: "\u2003", color: "muted" };
  return [
    pen.rect({ x: box.x, y: top, w: box.w, h: 1 }, "rule"),
    ...lines.map((line, i) => pen.text({ x: box.x, y: top + 7 + i * FOOT_LINE, w: box.w, h: FOOT_LINE }, [{ runs: line.flatMap((f, j) => [...(j ? [gap] : []), ...f]) }], { size, wrap: false })),
  ];
}

/** A number card: the newest value large, then its period with whether it is on target, then the change on the period before. */
function figureCard(card: Figure, region: Region): Obj[] {
  const { pen, measure, x, y, w, h } = region;
  const { objects, inner } = framed(region, { x, y, w, h }, card.name, true);
  const value = card.standing?.value ?? "–";
  const roomy = h >= 160;
  const fits = (size: 56 | 40 | 32 | 26 | 22 | 18) => measure.width(value, { size, bold: true, face: "head" }) <= inner.w * ROOM;
  const size = ([...(roomy ? [56 as const] : []), 40, 32, 26, 22, 18] as const).find(fits);
  const valueH = roomy ? 70 : 50;
  // A value too long for one line even then (a long unit word) takes two, whole: a figure is never cut.
  objects.push(pen.text({ x: inner.x, y: inner.y - 4, w: inner.w, h: valueH }, [size ? value : measure.fit(value, inner.w * ROOM, { size: 16, bold: true, face: "head" }, 2)], { size: size ?? 16, bold: true, face: "head", wrap: !size, line: 1.2 }));
  const under = inner.y + valueH - 2;
  let taken = 0;
  if (card.chip) {
    const { words } = card.chip;
    const tone = card.chip.on ? "good" : "bad";
    const width = Math.ceil(measure.width(words, { size: 12, bold: true })) + 20;
    const chip = { x: inner.x + inner.w - width, y: under - 1, w: width, h: 20 };
    objects.push(pen.rect(chip, "surface", { stroke: { color: tone, width: 1 } }), pen.text(chip, [words], { size: 12, bold: true, color: tone, align: "center", valign: "middle", wrap: false }));
    taken = width + 8;
  }
  if (card.period) objects.push(pen.text({ x: inner.x, y: under, w: inner.w - taken, h: 18 }, [measure.fit(card.period, inner.w - taken, { size: 13 }, 1)], { size: 13, color: "muted", wrap: false }));
  const change = card.standing?.delta ? `${card.standing.delta} ${card.standing.since}` : "";
  if (change) {
    const small = ([13, 12] as const).find((s) => measure.width(change, { size: s, bold: true }) <= inner.w * ROOM) ?? 11;
    objects.push(pen.text({ x: inner.x, y: y + h - 30, w: inner.w, h: 20 }, [measure.fit(change, inner.w, { size: small, bold: true }, 1)], { size: small, bold: true, color: card.standing!.tone, wrap: false }));
  }
  return objects;
}

function drawCell(drawn: Drawn, region: Region): Obj[] {
  if (drawn.kind === "figure") return figureCard(drawn, region);
  const { pen, measure, x, y, w, h } = region;
  const { objects, inner } = framed(region, { x, y, w, h }, drawn.title);
  if (drawn.kind === "words") return [...objects, pen.text({ ...inner, h: 24 }, [drawn.words], { size: 14, color: "muted" })];
  if (drawn.kind === "table") return [...objects, ...table.draw(drawn.content, { ...region, ...inner })];
  // Two Metrics of one widget stand side by side in its card, each named, with the same room for their names.
  const n = drawn.trends.length;
  const each = (inner.w - CARD_GAP * (n - 1)) / n;
  const head = n > 1 ? 20 : 0;
  const feet = drawn.foots.map((f) => footLines(region, f, each));
  const tallest = Math.max(0, ...feet.map((f) => footHeight(f.lines)));
  // A flat card keeps its plot and goes without the footer.
  const footH = inner.h - head - tallest >= PLOT_MIN ? tallest : 0;
  const boxes = drawn.trends.map((_, i) => ({ x: inner.x + i * (each + CARD_GAP), y: inner.y + head, w: each, h: inner.h - head - (footH ? footH + 4 : 0) }));
  const endRoom = Math.max(0, ...drawn.trends.map((t, i) => (t.spec ? drawChart(pen, measure, boxes[i]!, t.spec).endRoom : 0)));
  return [
    ...objects,
    ...drawn.trends.flatMap((t, i) => [
      ...(head ? [pen.text({ x: boxes[i]!.x, y: inner.y, w: each, h: 18 }, [measure.fit(t.title, each, { size: 13 }, 1)], { size: 13, color: "muted", wrap: false })] : []),
      ...drawPlot(t, boxes[i]!, region, { endRoom }),
      ...(footH ? footer(region, { x: boxes[i]!.x, y, w: each, h: h - 10 }, feet[i]!) : []),
    ]),
  ];
}

type SummaryRow = { name: string; line: SectionPart[] };

/** The Sections of the deck, a row for each with its line. */
export const sectionSummary: SlideType<SummaryRow[]> = {
  id: "section-summary",
  section: "Summary",
  agenda: false,
  wide: true,
  /** Each Section's name with its line, both worded for this reader. */
  fill: (_slide, _data, deck) => ({ name: deck.name, headline: "Summary", source: "Ziffr", content: (deck.parts ?? []).map(({ name, line }) => ({ name, line })) }),
  /** As many rows as fit one slide, the rest on the next. */
  pages: (rows, region) => pagesOf(rows, (r) => summaryHeight(r, region), () => region.h),
  /** A Section to a row: its name on the left, its line beside it. */
  draw(rows, region) {
    const { pen, x, w } = region;
    const { nameW, lineX, lineW } = summaryColumns(region);
    const heights = rows.map((r) => summaryHeight(r, region));
    const spare = Math.min(16, Math.max(0, (region.h - heights.reduce((a, b) => a + b, 0)) / Math.max(1, rows.length)));
    let y = region.y;
    return rows.flatMap((row, i) => {
      const h = heights[i]! + spare, at = y;
      y += h;
      return [
        ...(i ? [pen.rect({ x, y: at, w, h: 1 }, "rule")] : []),
        pen.text({ x, y: at + 6, w: nameW, h: h - 12 }, [region.measure.fit(row.name, nameW, { size: 16, bold: true }, Infinity)], { size: 16, bold: true, valign: "middle", line: 1.35 }),
        ...(row.line.length ? [pen.text({ x: x + lineX, y: at + 6, w: lineW, h: h - 12 }, [lineRuns(row.line)], { size: 16, valign: "middle", line: 1.35 })] : []),
      ];
    });
  },
};

const summaryColumns = ({ w }: Region) => ({ nameW: w * 0.4 - 24, lineX: w * 0.4, lineW: w * 0.6 });
/** As tall as its words: a long heading or line is never cut. */
function summaryHeight(row: SummaryRow, region: Region): number {
  const { nameW, lineW } = summaryColumns(region);
  const lines = Math.max(region.measure.wrap(row.name, nameW, { size: 16, bold: true }).length, region.measure.wrap(sectionText(row.line), lineW, { size: 16 }).length, 1);
  return lines * 23 + 26;
}
