"use client";
// The histogram mark of a View Design (GLOSSARY: Histogram, Usual range, View Design): one Metric's values sorted into equal
// bins, one bar per bin with its count. The bins, the counts, the bin of the latest value, the usual range and every word (the
// note, the text alternative, the reason there is no chart) are worked out once by the core in histogram-figures.ts; this
// file only turns them into SVG from Theme tokens, so a widget, a Snapshot, a View Link and a deck's picture show the same
// bars. Only what the figures say is drawn: bars start at 0, an empty bin is an empty slot, nothing is smoothed. Nothing is
// told by colour alone: the latest value has a marker and its words, the usual range a bracket and its words, and every
// count is written. Nothing is only on hover: a list of the bins opens under the chart with a 44 px tap target. It reads only
// the widget's own Metric.
import { compactValue, formatValue } from "@ziffr/core/format";
import { binLimit, histogramModel, type HistogramModel } from "@ziffr/core/histogram-figures";
import type { DesignValues } from "./design-view";
import { ChartFrame, useChartSize, Words } from "./chart-frame";

/** The width of the screen a card of this width sits on: the page's and the card's padding on both sides (a card 340 wide is a 390 screen). */
const SCREEN_MARGIN = 50;

/** A Metric's values as bars by range, or the plain line saying why there is no chart. */
export function HistogramMark({ v }: { v: DesignValues }) {
  const { m, data } = v;
  const points = v.all.map((p) => ({ period: p.period, value: p.value }));
  const write = (x: number) => formatValue(m, x, data.numberStyle);
  // Too few values or a value that is not a number: said in words, here, with what the chart needs (the same text the widget setup shows).
  const probe = histogramModel({ name: m.name, by: m.period, unit: m, points, write });
  if (!probe.ok) {
    return (
      <div className="widget-text-xs mt-0.5 space-y-1 text-muted-foreground">
        <p>{probe.reason}</p>
        <p>What it needs: {probe.restrictions.map((r) => r.replace(/^Needs /, "").replace(/^./, (c) => c.toLowerCase())).join("; ")}.</p>
      </div>
    );
  }
  return <HistogramChart name={m.name} by={m.period} unit={m} points={points} write={write} edge={(x) => compactValue(m, x, data.numberStyle)} />;
}

type Props = { name: string; by: Parameters<typeof histogramModel>[0]["by"]; unit: Parameters<typeof histogramModel>[0]["unit"]; points: Parameters<typeof histogramModel>[0]["points"]; write: (x: number) => string; edge: (x: number) => string };

/** The chart, drawn to the pixels of its card: the number of bins follows the width (12 on a 390 screen, 8 on a 320 one), the type
 * follows the widget scale, and a short card keeps the bars and their counts and drops the axis words, then the bracket, then the notes. */
function HistogramChart({ name, by, unit, points, write, edge }: Props) {
  const { scale, whole, all, box, W, H } = useChartSize({ w: 340, h: 200 });
  const model = histogramModel({ name, by, unit, points, write, maxBins: binLimit(W + SCREEN_MARGIN) });
  if (!model.ok) return <p className="widget-text-xs mt-0.5 text-muted-foreground">{model.reason}</p>;
  const { bins, latest, usual, maxCount } = model;
  const n = bins.length;
  const fs = 10 * scale;
  const min = bins[0].from;
  const max = bins[n - 1].to;
  const edges = [min, ...bins.map((b) => b.to)];
  const edgeText = edges.map(edge);
  const axisWords = H >= 100 * scale && n > 1;
  const bracket = H >= 140 * scale && !model.constant;
  const widest = Math.max(...edgeText.map((t) => t.length)) * 0.6 * fs * 0.9;
  const left = Math.max(8, widest / 2 + 2);
  const right = left;
  const slot = (W - left - right) / n;
  // Every k-th edge is written, so no two names touch; the last is always written.
  const every = Math.max(1, Math.ceil((widest + 4) / slot));
  const shownEdge = (i: number) => (i % every === 0 && (i === n || n - i >= every * 0.7)) || i === n;
  const bottom = (axisWords ? fs + 8 : 4) + (bracket ? 2 * fs + 10 : 0);
  const top = fs * 3.4;
  const base = Math.max(top + 24, H - bottom);
  const plotH = base - top;
  const gap = Math.max(1, slot * 0.1);
  const bw = slot - gap;
  const x0 = (i: number) => left + slot * i + gap / 2;
  const cx = (i: number) => left + slot * (i + 0.5);
  const barTop = (count: number) => base - (count / maxCount) * plotH;
  const countsShown = slot >= (String(maxCount).length * 0.6 + 0.9) * fs * 0.9;
  // The usual range sits at its true place between the lowest and the highest value, not at the edges of the bins.
  const xAt = (val: number) => (max > min ? left + ((val - min) / (max - min)) * (W - left - right) : left);
  const usualFrom = xAt(usual.low);
  const usualTo = xAt(usual.high);
  const clamp = (x: number, half: number) => Math.min(W - half, Math.max(half, x));
  const latestX = cx(latest.bin);
  const latestTip = barTop(bins[latest.bin].count) - (countsShown ? fs + 4 : 3);
  const labelHalf = (latest.text.length * 0.6 * fs * 0.95) / 2;
  // The words stay clear of a taller neighbour: they rise above every bar (and its count) under their width, so in a card with few wide bars they never sit on one.
  const labelX = clamp(latestX, labelHalf);
  const labelTop = Math.min(latestTip - 7, ...bins.map((b, i) => (Math.abs(cx(i) - labelX) < labelHalf + bw / 2 ? barTop(b.count) - (countsShown ? fs + 4 : 3) : Infinity)));
  const showNotes = all.h === 0 || all.h / scale >= 170;
  const showList = all.h === 0 || all.h / scale >= 230;
  return (
    <ChartFrame
      whole={whole}
      box={box}
      below={
        <>
          {showNotes && <Words>{model.note}</Words>}
          {showList && <BinList model={model} />}
        </>
      }
    >
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={model.alt} className="absolute inset-0 size-full">
        <line x1={left} x2={W - right} y1={base} y2={base} stroke="var(--border)" />
        {bins.map((b, i) =>
          b.count === 0 ? (
            // An empty bin is an empty slot, so the shape is true: a dashed outline on the baseline and its 0.
            <g key={i}>
              <rect x={x0(i)} y={base - 5} width={bw} height={5} fill="none" stroke="var(--muted-foreground)" strokeWidth={1} strokeDasharray="2 2" />
              {countsShown && <text x={cx(i)} y={base - 8} fontSize={fs * 0.9} textAnchor="middle" fill="var(--muted-foreground)" className="fig">0</text>}
            </g>
          ) : (
            <g key={i}>
              <rect x={x0(i)} y={barTop(b.count)} width={bw} height={base - barTop(b.count)} fill="var(--chart-1)" stroke={b.latest ? "var(--foreground)" : "none"} strokeWidth={b.latest ? 2 : 0} rx={1.5} />
              {countsShown && <text x={cx(i)} y={barTop(b.count) - 3} fontSize={fs * 0.9} textAnchor="middle" fill="var(--foreground)" className="fig">{b.count}</text>}
            </g>
          ),
        )}
        {/* The latest value: a marker over its bin and its words, so it never rests on colour alone. */}
        <polygon points={`${latestX - 4.5},${latestTip - 7} ${latestX + 4.5},${latestTip - 7} ${latestX},${latestTip}`} fill="var(--foreground)" />
        <text x={labelX} y={labelTop - 4} fontSize={fs * 0.95} fontWeight={600} textAnchor="middle" fill="var(--foreground)" className="fig">{latest.text}</text>
        {axisWords &&
          edgeText.map((t, i) =>
            shownEdge(i) ? (
              <text key={`e${i}`} x={left + slot * i} y={base + fs + 2} fontSize={fs * 0.9} textAnchor="middle" fill="var(--muted-foreground)" className="fig">{t}</text>
            ) : null,
          )}
        {bracket && (
          <g stroke="var(--foreground)" strokeWidth={1.4} fill="none">
            <path d={`M${usualFrom},${base + fs + 9} v4 H${Math.max(usualFrom + 1, usualTo)} v-4`} />
          </g>
        )}
        {bracket && (
          <text x={clamp((usualFrom + usualTo) / 2, (usual.text.length * 0.6 * fs * 0.9) / 2)} y={base + fs + 13 + fs + 1} fontSize={fs * 0.9} textAnchor="middle" fill="var(--foreground)" className="fig">{usual.text}</text>
        )}
      </svg>
    </ChartFrame>
  );
}

/** Every bin in words, opened by a tap (44 px high): for a person who cannot read the small type or the colours, and nothing needs a hover. */
function BinList({ model }: { model: Extract<HistogramModel, { ok: true }> }) {
  return (
    <details className="widget-text-xs mt-1">
      <summary className="flex min-h-11 cursor-pointer items-center font-medium">Every range in words</summary>
      <ul className="space-y-0.5 pb-2">
        {model.bins.map((b, i) => (
          <li key={i}>
            {b.label}: {b.count === 0 ? "none" : b.count} {b.count === 1 ? "period" : "periods"}
            {b.latest ? ` (${model.latest.text})` : ""}
          </li>
        ))}
        <li>{model.usual.text}</li>
      </ul>
    </details>
  );
}
