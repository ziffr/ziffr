"use client";
// The control chart mark of a View Design (GLOSSARY: Control chart, Usual range, Change point; spec 0117, chart 1): one Metric's values as a line
// with its usual range as a band. Every figure comes from the core (controlFigures) and every word from control-words.ts; this file only
// places them, from Theme tokens, so light and dark both work. A value outside the usual range is a larger ring with a triangle (up above
// the range, down below it) and its period and value written beside it, so it never rests on colour alone; the stretch since a change is
// shaded and named in words. Nothing is drawn that the figures do not say, nothing is written only in a tooltip, and a Metric with too
// few values gets the Method's own words and what the chart needs, not a picture. It reaches no Metric but the widget's own.
// In a narrow box (a phone, a Home card) the labels beside the rings, the list of them and what the chart needs are left out:
// they would overlap or squeeze the picture, and the picture's name still says them. A compact card (Home) writes one short line only.
import { controlWords } from "@ziffr/core/control-words";
import { formatValue } from "@ziffr/core/format";
import { controlFigures } from "@ziffr/core/methods/control-chart";
import type { DesignValues } from "./design-view";
import { ChartFrame, useChartSize } from "./chart-frame";

/** One Metric's values against its usual range, or the words that say why there is nothing to draw. */
export function ControlMark({ v }: { v: DesignValues }) {
  const { m, data, by } = v;
  // The latest period is left out while it is still running: its value is to date and would read as a drop.
  const rows = v.last?.toDate ? v.all.slice(0, -1) : v.all;
  const figures = controlFigures(m.name, rows.map((p) => ({ period: p.period, value: p.value })), by, { style: data.numberStyle, yearStart: data.yearStart });
  const byPeriod = new Map(v.all.map((p) => [p.period, p]));
  const label = (period: string) => { const p = byPeriod.get(period); return p ? v.name(p, true) : period; };
  // The short line drops the decimals of figures large enough to be read without them.
  const round = (x: number) => formatValue(Math.abs(x) >= 10 ? { ...m, decimals: 0 } : m, x, data.numberStyle);
  const words = controlWords(m.name, by, figures, (x) => formatValue(m, x, data.numberStyle), label, round);
  if (!words.ok || !figures.ok) {
    return (
      <div className="widget-text-xs mt-0.5 flex flex-col gap-0.5 text-muted-foreground">
        {(words.ok ? [] : words.lines).map((l) => <p key={l}>{l}</p>)}
        <p className="in-data-compact:hidden">{words.needs}</p>
      </div>
    );
  }
  return <ControlPicture words={words} figures={figures} />;
}

type Drawn = Extract<ReturnType<typeof controlWords>, { ok: true }>;
type Figs = Extract<ReturnType<typeof controlFigures>, { ok: true }>;

/** The line, the band and the rings, drawn to the pixels of the box, with the words under them. */
function ControlPicture({ words, figures }: { words: Drawn; figures: Figs }) {
  const { scale, whole, box, W, H } = useChartSize({ w: 320, h: 160 });
  const fs = 10 * scale;
  const n = figures.points.length;
  const padX = 12 * scale;
  // The inline labels sit beside a ring; more than three would run into each other, so they move to the list under the chart.
  const r = Math.max(5, 6 * scale);
  const inline = words.outside.length <= 3;
  // Room above and below for the inline labels is reserved only when they are drawn.
  const padY = inline && words.outside.length > 0 ? fs * 2 + 8 : r + 6;
  const values = figures.points.map((p) => p.value);
  const lo = Math.min(figures.range.low, ...values);
  const hi = Math.max(figures.range.high, ...values);
  // The end labels sit in their own strip under the plot, so a ring at the plot floor never covers one.
  const padBottom = padY + fs;
  const y = (x: number) => padY + (1 - (x - lo) / (hi - lo || 1)) * Math.max(1, H - padY - padBottom);
  const x = (i: number) => padX + (n === 1 ? 0.5 : i / (n - 1)) * Math.max(1, W - 2 * padX);
  const at = figures.points.map((p, i) => ({ ...p, cx: x(i), cy: y(p.value) }));
  const stretchFrom = figures.stretch ? at.findIndex((p) => p.period >= figures.stretch!.from) : -1;
  const line = at.map((p, i) => `${i === 0 ? "M" : "L"}${p.cx.toFixed(1)} ${p.cy.toFixed(1)}`).join(" ");
  const shade = stretchFrom >= 0 ? Math.max(0, at[stretchFrom].cx - (W - 2 * padX) / Math.max(1, n - 1) / 2) : 0;
  return (
    <ChartFrame
      whole={whole}
      box={box}
      below={
        <>
        <p className="widget-text-xs mt-1 hidden truncate in-data-compact:block">{words.short}</p>
        <div className="widget-text-xs mt-1 flex flex-col gap-0.5 in-data-compact:hidden">
          <p>{words.range}</p>
          {!inline && (
            <ul className="m-0 list-none p-0 @max-[24rem]:hidden" aria-label="Values outside the usual range">
              {words.outside.map((o) => <li key={o.period}>{o.side === "above" ? "▲" : "▼"} {o.line}</li>)}
            </ul>
          )}
          {words.outside.length === 0 && <p>No value is outside the usual range.</p>}
          {words.stretch && <p>{words.stretch}</p>}
          {words.unmarked && <p className="text-muted-foreground">{words.unmarked}</p>}
          {words.earlier && <p className="text-muted-foreground @max-[24rem]:hidden">{words.earlier}</p>}
          {words.cautions.map((c) => <p key={c} className="text-muted-foreground">{c}</p>)}
          <p className="text-muted-foreground">▲ above the usual range, ▼ below it.<span className="@max-[24rem]:hidden"> {words.needs}</span></p>
        </div>
        </>
      }
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 size-full" role="img" aria-label={words.alt}>
        {stretchFrom >= 0 && <rect x={shade} y={0} width={Math.max(0, W - shade)} height={H} fill="var(--chart-1)" opacity={0.1} data-stretch="" />}
        <rect x={0} y={y(figures.range.high)} width={W} height={Math.max(1, y(figures.range.low) - y(figures.range.high))} fill="var(--chart-1)" opacity={0.18} data-band="" />
        <line x1={0} x2={W} y1={y(figures.range.median)} y2={y(figures.range.median)} stroke="var(--muted-foreground)" strokeDasharray="3 3" strokeWidth={1} />
        <path d={line} fill="none" stroke="var(--chart-1)" strokeWidth={1.8} strokeLinejoin="round" />
        {at.map((p, i) => (p.outside === null ? <circle key={i} cx={p.cx} cy={p.cy} r={2.2} fill="var(--chart-1)" /> : null))}
        {at.map((p, i) => {
          if (p.outside === null) return null;
          const up = p.outside === "above";
          const o = words.outside.find((w) => w.period === p.period)!;
          const left = p.cx > W / 2;
          return (
            <g key={i} data-outside={p.outside}>
              <circle cx={p.cx} cy={p.cy} r={r} fill="var(--card)" stroke="var(--foreground)" strokeWidth={2} />
              <path d={up ? `M${p.cx - 3} ${p.cy + 2} L${p.cx + 3} ${p.cy + 2} L${p.cx} ${p.cy - 3} Z` : `M${p.cx - 3} ${p.cy - 2} L${p.cx + 3} ${p.cy - 2} L${p.cx} ${p.cy + 3} Z`} fill="var(--foreground)" />
              {inline && (
                <text className="@max-[24rem]:hidden" x={left ? p.cx - r - 3 : p.cx + r + 3} y={p.cy + fs * 0.35} fontSize={fs} fill="var(--foreground)" textAnchor={left ? "end" : "start"}>{`${o.label}: ${o.text}`}</text>
              )}
            </g>
          );
        })}
        <g fontSize={fs * 0.9} fill="var(--muted-foreground)">
          <text x={padX} y={H - 2} textAnchor="start">{words.ends.first}</text>
          {n > 1 && <text x={W - padX} y={H - 2} textAnchor="end">{words.ends.last}</text>}
        </g>
      </svg>
    </ChartFrame>
  );
}
