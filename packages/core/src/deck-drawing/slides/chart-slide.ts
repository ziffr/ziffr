// The chart slide (spec 0069; GLOSSARY: Slide Type, Metric, Target, Period): one chart or two side by side, as columns
// or a line, with a target where asked; or one chart whose columns another Metric fills in part, or that a further
// Metric's line is read against. Visibility: only the slide's listed Metrics are read. Pure.
import type { CanvasData, Metric } from "../../types";
import type { SlideSource, SlideType } from "../slide-type";
import { chartDetail, DETAIL_GAP, detailFacts, detailHeight, detailTable, FACTS_W, type ChartDetail } from "./dense";
import { boardChart, card, questionBox, standingOf, type Standing } from "./board";
import { bigNewest, drawTrend, drawTrends, periodCount, trendOf, type Trend } from "./figures";
import { cannotHeadline, headlineOf, subjectOf } from "./headlines";
import { listedData, nameOf, NOT_THERE, sourceOf } from "./listed";

/** What a chart slide shows: one chart or two. */
export type ChartContent = { charts: Trend[]; detail?: ChartDetail; board?: Board };

/** A large chart beside figure cards and a question; `side` is how many cards there are. */
type Board = { slide: SlideSource; data: CanvasData; metric: Metric; part?: Metric; cards: { name: string; standing: Standing | null }[]; over?: boolean };

const SIDE = 344;

const GAP = 40;

/** The listed Metrics by what the options say each is: the charted ones, the one filling part, the reference. */
function rolesOf(slide: SlideSource, metrics: Metric[]) {
  const withPart = slide.options.part === true;
  const withReference = slide.options.reference === true;
  if (!withPart && !withReference) return { charted: metrics, part: undefined, reference: undefined, expected: Math.min(2, metrics.length) };
  return {
    charted: metrics.slice(0, 1),
    part: withPart ? metrics[1] : undefined,
    reference: withReference ? metrics[withPart ? 2 : 1] : undefined,
    expected: 1 + Number(withPart) + Number(withReference),
  };
}

/** Why the slide's Metrics cannot make the chart it asks for; null where they can. */
function refusal(slide: SlideSource, metrics: Metric[]): string | null {
  const { part, reference, expected } = rolesOf(slide, metrics);
  if (metrics.length !== expected) return "A chart slide shows one or two Metrics, or one with a part, a reference or both.";
  if (slide.options.part === true && slide.options.form !== undefined && slide.options.form !== "columns") return "A line has no part to fill: this chart needs columns.";
  const main = metrics[0]!;
  for (const other of [part, reference]) {
    if (!other) continue;
    if (other.unit !== main.unit) return `${nameOf(other)} has another unit than ${nameOf(main)}, so one chart cannot hold both.`;
    if (other.period !== main.period) return `${nameOf(other)} has another period than ${nameOf(main)}, so one chart cannot hold both.`;
  }
  return null;
}

/** The roles of a chart slide's Metrics, and why they make no chart where they do not. */
export function chartRoles(slide: SlideSource, metrics: Metric[]) {
  return { ...rolesOf(slide, metrics), why: refusal(slide, metrics) };
}

/** The chart slide. */
export const chartSlide: SlideType<ChartContent> = {
  id: "chart",
  section: "Performance",
  wide: true,
  /** The charts of the listed Metrics over their last periods. */
  fill(slide, data, deck) {
    const listed = listedData(slide, data);
    if (!listed) return NOT_THERE;
    const metrics = listed.metrics;
    const source = sourceOf(metrics);
    // The last `side` Metrics are cards beside the chart; with `lead` the charted one has the first card.
    const side = typeof slide.options.side === "number" ? slide.options.side : 0;
    if (side || typeof slide.options.rest === "string") {
      // The very last `reads` Metrics are not shown: a card's formula needs them for its change.
      const reads = typeof slide.options.reads === "number" ? slide.options.reads : 0;
      const beside = metrics.slice(0, metrics.length - reads);
      const charted = beside.slice(0, beside.length - side);
      const why = charted.length === 1 || (charted.length === 2 && slide.options.part === true) ? refusal({ ...slide, options: { ...slide.options } }, charted) : "A chart beside figure cards shows one Metric, or one with a part.";
      if (why) return { headline: cannotHeadline("chart", nameOf(metrics[0]!)), source, cannot: why };
      const [metric, part] = charted as [Metric, Metric?];
      const own = slide.options.lead === true ? [metric] : [];
      const others = beside.slice(beside.length - side);
      const shown = (slide.options.leadLast === true ? [...others, ...own] : [...own, ...others]).slice(0, 2);
      const headline = headlineOf(subjectOf(charted.slice(0, 1)), listed.data, deck.today);
      if (!trendOf(metric, listed.data, { count: 2, target: false }).spec) return { headline, source, cannot: `No value of ${nameOf(metric)} to chart yet.` };
      const cards = shown.map((m) => ({ name: nameOf(m), standing: standingOf(m, listed.data) }));
      return { headline, source, content: { charts: [], board: { slide, data: listed.data, metric, part, cards } } };
    }
    // A bridge: what is added to the first Metric and, last, what is taken from it, as cards over its chart.
    if (slide.options.bridge === true && metrics.length > 2) {
      const [metric, ...moves] = metrics as [Metric, ...Metric[]];
      const headline = headlineOf(subjectOf([metric]), listed.data, deck.today);
      if (!trendOf(metric, listed.data, { count: 2, target: false }).spec) return { headline, source, cannot: `No value of ${nameOf(metric)} to chart yet.` };
      const cards = [
        ...moves.map((m, i) => ({ name: `${i === moves.length - 1 ? "Minus" : "Plus"}: ${nameOf(m)}`, standing: standingOf(m, listed.data) })),
        { name: nameOf(metric), standing: standingOf(metric, listed.data) },
      ];
      return { headline, source, content: { charts: [], board: { slide, data: listed.data, metric, cards, over: true } } };
    }
    const why = refusal(slide, metrics);
    if (why) return { headline: cannotHeadline("chart", nameOf(metrics[0]!)), source, cannot: why };
    const { charted, part, reference } = rolesOf(slide, metrics);
    const headline = headlineOf(subjectOf(charted), listed.data, deck.today);
    const options = { count: periodCount(slide), form: slide.options.form, target: slide.options.target !== false, change: charted.length === 1, part, reference };
    const charts = charted.map((m) => trendOf(m, listed.data, options));
    if (charts.every((c) => !c.spec && !c.parts)) return { headline, source, cannot: charts.map((c) => c.empty).join(" ") };
    // Two charts have no one main figure.
    const big = charted.length === 1 ? bigNewest(charted[0]!, listed.data) : undefined;
    // A dense design writes one chart's periods out under it and what changed beside it.
    const detail = deck.dense && charted.length === 1 && charts[0]!.spec ? chartDetail(charted[0]!, listed.data, options.count, options.target) : undefined;
    return { headline, source, big, content: { charts, detail } };
  },
  /** The charts side by side. */
  draw({ charts, detail, board }, region) {
    const { x, y, w, h } = region;
    if (board?.over) {
      const each = (w - 16 * (board.cards.length - 1)) / board.cards.length;
      return [
        ...board.cards.flatMap((c, i) => card(region, { x: x + i * (each + 16), y, w: each, h: 112 }, c.standing, c.name, i === board.cards.length - 1)),
        ...(boardChart(region, { x, y: y + 136, w, h: h - 148 }, board.slide, board.data, board.metric, board.part) ?? []),
      ];
    }
    if (board) {
      const question = board.slide.answers?.[0];
      const beside = board.cards.length || question ? SIDE + 48 : 0;
      const left = x + w - SIDE;
      // The column beside the chart runs from the chart's title to its foot: the cards share it, or the question takes
      // what the cards leave.
      const [top, tall] = [y + 12, h - 24];
      const each = question || !board.cards.length ? 112 : Math.min(224, (tall - 16 * (board.cards.length - 1)) / board.cards.length);
      const under = top + board.cards.length * (each + 16);
      const heading = typeof board.slide.options.ask === "string" ? board.slide.options.ask : "Why";
      return [
        ...(boardChart(region, { x, y: y + 12, w: w - beside, h: h - 24 }, board.slide, board.data, board.metric, board.part) ?? []),
        ...board.cards.flatMap((c, i) => card(region, { x: left, y: top + i * (each + 16), w: SIDE, h: each }, c.standing, c.name)),
        ...(question ? questionBox(region, { x: left, y: under, w: SIDE, h: top + tall - under }, heading, question.question, question.text) : []),
      ];
    }
    if (detail) {
      const beside = detail.facts.length ? FACTS_W + DETAIL_GAP : 0;
      const under = detailHeight(detail);
      return [
        ...drawTrend(charts[0]!, { x, y, w: w - beside, h: h - under - 12 }, region),
        detailTable(detail, { x, y: y + h - under, w: w - beside }, region),
        ...(beside ? detailFacts(detail, { x: x + w - FACTS_W, y, w: FACTS_W, h }, region) : []),
      ];
    }
    const each = (w - GAP * (charts.length - 1)) / charts.length;
    return drawTrends(charts, charts.map((_, i) => ({ x: x + i * (each + GAP), y, w: each, h })), region);
  },
};
