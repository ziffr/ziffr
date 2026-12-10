"use client";
// Several Offered Metrics on one chart (GLOSSARY: Offered Metric, Offer; spec 0100, issue #2427): one line or one group of bars for each
// source, a legend that names every one, and a tooltip that says which is which. The labels come from the tiles the server already
// served (core/offered-labels.ts), never from a new read; a series that is not served is not in `series`, so nothing of it is named.
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { compactValue, formatValue, tickUnit } from "@ziffr/core/format";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { SeriesLabel } from "@ziffr/core/offered-labels";
import { periodLabel, type YearStart } from "@ziffr/core/periods";
import type { Metric, Point } from "@ziffr/core/types";

/** One series: its Metric-shaped record (for units and formats), its label and its served points. */
export type ChartSeries = { metric: Metric; label: SeriesLabel; points: Point[] };

/** The most periods grouped bars show: more bars side by side cannot be read. */
const BAR_PERIODS = 8;

const colourOf = (l: SeriesLabel) => `var(--chart-${l.colour + 1})`;
const key = (s: ChartSeries) => `s${s.metric.id}`;

/** The legend: a swatch and the label of every series. It wraps, so it never scrolls a phone sideways; a dashed swatch is a repeated colour. */
export function SeriesLegend({ series }: { series: ChartSeries[] }) {
  return (
    <ul aria-label="Series" className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 px-3 pb-1">
      {series.map((s) => (
        <li key={key(s)} title={`${s.label.label}: ${s.label.detail}`} className="widget-text-xs flex min-w-0 items-center gap-1.5 text-muted-foreground">
          <span aria-hidden className="inline-block h-0 w-4 shrink-0 border-t-2" style={{ borderColor: colourOf(s.label), borderTopStyle: s.label.dashed ? "dashed" : "solid" }} />
          <span className="break-words">{s.label.label}</span>
        </li>
      ))}
    </ul>
  );
}

type Row = { period: string } & Record<string, number | string | undefined>;

/** One line or bar for each series over the periods any of them has, with the legend above. */
export function OfferedSeriesChart({ series, kind, numberStyle, yearStart }: { series: ChartSeries[]; kind: "line" | "bars"; numberStyle: NumberStyle; yearStart: YearStart }) {
  const first = series[0].metric;
  const periods = [...new Set(series.flatMap((s) => s.points.map((p) => p.period)))].sort();
  const shown = kind === "bars" ? periods.slice(-BAR_PERIODS) : periods;
  const rows: Row[] = shown.map((period) => ({ period, ...Object.fromEntries(series.map((s) => [key(s), s.points.find((p) => p.period === period)?.value])) }));
  const axisText = (v: number) => compactValue(tickUnit(first), v, numberStyle);
  const tick = { fontSize: 12, fill: "var(--muted-foreground)" };
  const common = { data: rows, accessibilityLayer: false, margin: { top: 8, right: 12, bottom: 0, left: 8 } } as const;
  const axes = [
    <CartesianGrid key="g" vertical={false} stroke="var(--border)" />,
    <XAxis key="x" dataKey="period" tickFormatter={(p) => periodLabel(p, first.period, yearStart, true)} tick={tick} minTickGap={24} stroke="var(--border)" />,
    <YAxis key="y" tickFormatter={axisText} tick={{ ...tick, fontFamily: "var(--font-mono)" }} width={56} stroke="var(--border)" />,
    <Tooltip
      key="t"
      content={({ active, payload }) => {
        const r = payload?.[0]?.payload as Row | undefined;
        if (!active || !r) return null;
        return (
          <div className="stock max-w-64 rounded-[var(--radius-control)] px-2.5 py-1.5 text-xs">
            <div className="font-medium">{periodLabel(r.period, first.period, yearStart)}</div>
            {series.map((s) => {
              const v = r[key(s)];
              return typeof v === "number" ? <div key={key(s)} className="break-words"><span style={{ color: colourOf(s.label) }} aria-hidden>●</span> {s.label.label}: <span className="fig">{formatValue(s.metric, v, numberStyle)}</span><span className="block text-muted-foreground">{s.label.detail}</span></div> : null;
            })}
          </div>
        );
      }}
    />,
  ];
  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col" role="img" aria-label={`${series.map((s) => s.label.label).join(", ")}`}>
      <SeriesLegend series={series} />
      <div className="min-h-0 flex-1">
        <ResponsiveContainer width="100%" height="100%">
          {kind === "line" ? (
            <LineChart {...common}>
              {axes}
              {series.map((s) => <Line key={key(s)} dataKey={key(s)} name={s.label.label} stroke={colourOf(s.label)} strokeWidth={2} strokeDasharray={s.label.dashed ? "5 3" : undefined} dot={false} connectNulls isAnimationActive={false} />)}
            </LineChart>
          ) : (
            <BarChart {...common}>
              {axes}
              {series.map((s) => <Bar key={key(s)} dataKey={key(s)} name={s.label.label} fill={colourOf(s.label)} fillOpacity={s.label.dashed ? 0.55 : 1} isAnimationActive={false} />)}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** One row for each series with its newest value, for a View that shows one Metric alone (a number, a gauge, a table) when the Widget holds several. */
export function OfferedSeriesList({ series, numberStyle }: { series: ChartSeries[]; numberStyle: NumberStyle }) {
  return (
    <ul aria-label="Series" className="flex h-full min-w-0 flex-col justify-center gap-1.5 px-4 py-2">
      {series.map((s) => {
        const last = s.points.at(-1);
        return (
          <li key={key(s)} title={s.label.detail} className="flex min-w-0 items-baseline justify-between gap-3">
            <span className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
              <span aria-hidden className="inline-block h-0 w-4 shrink-0 border-t-2" style={{ borderColor: colourOf(s.label), borderTopStyle: s.label.dashed ? "dashed" : "solid" }} />
              <span className="break-words">{s.label.label}</span>
            </span>
            <span className="fig shrink-0 text-lg font-semibold tabular-nums">{last ? formatValue(s.metric, last.value, numberStyle) : "No values yet"}</span>
          </li>
        );
      })}
    </ul>
  );
}
