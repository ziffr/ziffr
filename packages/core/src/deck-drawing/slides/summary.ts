// The summary slide (spec 0069; GLOSSARY: Slide Type, Metric, Target): the newest figure of up to four Metrics side by
// side, each with its change and whether it is on target, over a chart of the first. Visibility: only the slide's
// listed Metrics are read. Pure.
import { targetText } from "../../format";
import type { Obj } from "../objects";
import type { Region, SlideType } from "../slide-type";
import { latestAim } from "./dense";
import { bigNewest, drawTrend, figureOf, onTargetCount, onTargetWords, periodCount, trendOf, type Figure, type Trend } from "./figures";
import { headlineOf, subjectOf } from "./headlines";
import { listedData, NOT_THERE, sourceOf } from "./listed";

/** How many figures a summary holds. */
const FIGURES = 4;
/** How many it holds in a dense design: the strip of figures against their targets. */
const DENSE_FIGURES = 7;

/** One Metric's block: its figures and what its target is. */
export type SummaryFigure = Figure & { target: string };

/** What a summary slide shows. */
export type SummaryContent = { figures: SummaryFigure[]; chart: Trend };

const GAP = 24;
/** The room between four figures. */
const WIDE_GAP = 32;
/** The height of the figures, the chart standing under them. */
const BLOCK = 160;
/** The sizes a figure may be written in, the largest that fits first. */
const SIZES = [40, 26, 22, 18];

/** How a block's standing is set: bold where it is off target. */
const standingSet = (figure: SummaryFigure) => ({ size: 12, bold: figure.onTarget === false });

/**
 * Where the target stands: "On target, target ≥ 90 %", on one line, or broken after the comma where blocks are narrow.
 * The words are the same either way, so two downloads in different fonts say the same. A strip words its two lines itself.
 */
function statusOf(figure: SummaryFigure, strip: boolean, apart: boolean): string[] {
  const standing = onTargetWords(figure.onTarget);
  if (figure.onTarget === null) return [standing];
  if (strip) return [standing, `Target ${figure.target}`];
  const both = [`${standing},`, `target ${figure.target}`];
  return apart ? both : [both.join(" ")];
}

/** One figure under its rule: the Metric, the value, the change and the target. */
function block({ pen, measure }: Region, figure: SummaryFigure, x: number, y: number, w: number, size: number, status: string[], rows: number): Obj[] {
  const name = measure.fit(figure.name, w, { size: 14, bold: true }, 2);
  const when = measure.fit(figure.period ? figure.since : "No value yet", w, { size: 12 }, 2);
  return [
    pen.rect({ x, y, w, h: 2 }, "ink"),
    pen.text({ x, y: y + 8, w, h: 36 }, [name], { size: 14, bold: true, line: 1.25 }),
    pen.text({ x, y: y + 43, w, h: 58 }, [measure.fit(figure.latest, w, { size, face: "head", bold: true }, 1)], { size, face: "head", bold: true, line: 1.2, valign: "middle" }),
    pen.text({ x, y: y + 102, w, h: 32 }, [when], { size: 12, color: "muted", line: 1.25 }),
    pen.text({ x, y: y + 136, w, h: 18 * rows }, status, { ...standingSet(figure), line: 1.25, color: figure.onTarget === false ? "bad" : "muted" }),
  ];
}

/** The summary. */
export const summary: SlideType<SummaryContent> = {
  id: "summary",
  section: "Summary",
  wide: true,
  /** The figures of the listed Metrics and the chart of the first. */
  fill(slide, data, deck) {
    const listed = listedData(slide, data);
    if (!listed) return NOT_THERE;
    const most = deck.dense ? DENSE_FIGURES : FIGURES;
    const metrics = listed.metrics.slice(0, most);
    const first = metrics[0]!;
    const headline = headlineOf(subjectOf(metrics), listed.data, deck.today);
    const source = sourceOf(metrics);
    const figures = metrics.map((m) => ({ ...figureOf(m, listed.data), target: targetText(m, data.numberStyle) }));
    if (figures.every((f) => !f.period)) return { headline, source, cannot: "No value to show yet." };
    // A target that comes from a Target Series is not the Metric's range, so the range's words would not say it.
    for (const [i, m] of metrics.entries()) if (listed.data.targets[m.id]?.length) figures[i]!.target = "as set for the period";
    // A strip has narrow blocks, so it writes the newest period's target short.
    if (metrics.length > FIGURES) for (const [i, m] of metrics.entries()) figures[i]!.target = latestAim(m, listed.data) ?? figures[i]!.target;
    const chart = trendOf(first, listed.data, { count: periodCount(slide), line: slide.options.form === "line", target: slide.options.target !== false });
    const note = listed.metrics.length > most ? `A summary shows ${most} figures; the other Metrics listed are not shown.` : undefined;
    const big = figures.length === 1 ? bigNewest(first, listed.data) : onTargetCount(figures);
    return { headline, source, note, big, content: { figures, chart } };
  },
  /** The figures in a row and the chart under them. */
  draw(content, region) {
    const { x, y, w, h } = region;
    // More than four stand closer.
    const strip = content.figures.length > FIGURES;
    const columns = Math.max(FIGURES, content.figures.length);
    const gap = strip ? GAP : WIDE_GAP;
    const each = (w - gap * (columns - 1)) / columns;
    const fits = content.figures.map((f) => SIZES.find((s) => region.measure.width(f.latest, { size: s, face: "head", bold: true }) <= each * 0.9) ?? 16);
    // The targets take a line of their own in a strip, or in every block once one of them needs it (a design with a
    // narrow body); a target too long for that line runs on to one more.
    const apart = strip || content.figures.some((f) => region.measure.wrap(statusOf(f, false, false)[0]!, each, standingSet(f)).length > 1);
    const statuses = content.figures.map((f) => statusOf(f, strip, apart).map((words) => region.measure.fit(words, each, standingSet(f), 2)));
    const rows = apart ? Math.max(2, ...statuses.map((lines) => lines.join("\n").split("\n").length)) : 1;
    // A strip writes every figure at one size.
    const figures = content.figures.flatMap((f, i) => block(region, f, x + i * (each + gap), y, each, strip ? Math.min(...fits) : fits[i]!, statuses[i]!, rows));
    const top = BLOCK + 16 * rows;
    return [...figures, ...drawTrend(content.chart, { x, y: y + top, w, h: h - top }, region)];
  },
};
