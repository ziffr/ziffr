"use client";
// PROTOTYPE: Views are hardcoded. This folder is where the View plugin seam would go.
import { useState } from "react";
import { NotePopup, noteDots, useNotePopup } from "@/components/chart-notes";
import type { ChartNotes } from "@ziffr/core/chart-notes";
import { Area, CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { axisLabels, compactValue, formatValue, longUnit, targetAxis, tickUnit } from "@ziffr/core/format";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { MetricDescription, Point } from "@ziffr/core/types";
import type { ForecastPoint } from "@ziffr/core/forecast";
import { provisionalMark, type ShownProvisional } from "@ziffr/core/provisional-words";
import { addProvisionalRow, provisionalDot } from "./provisional-point";
import { periodLabel, shiftPeriod, type Span, type YearStart } from "@ziffr/core/periods";
import { NoValuesNote } from "./no-values-note";
import { WithAxisUnit } from "./axis-unit";

type Row = { period: string; value?: number; fc?: number; band?: [number, number]; partial?: number; target?: number; plan?: number; given?: number; prov?: number };

export function MetricChart({
  metric,
  points,
  forecast,
  markers = [],
  selected,
  onSelect,
  onPointContext,
  height = 300,
  yearStart,
  numberStyle,
  by,
  toDate = false,
  partial,
  name,
  targetLine,
  planned,
  given,
  gaps = false,
  provisional,
  notes,
  noteSlug = "",
}: {
  metric: MetricDescription;
  points: Point[];
  /** The workspace's year start, for naming periods. */
  yearStart: YearStart;
  /** How the workspace writes numbers. */
  numberStyle: NumberStyle;
  forecast?: ForecastPoint[] | null;
  markers?: string[];
  selected?: string | null;
  onSelect?: (period: string) => void;
  onPointContext?: (period: string) => void;
  height?: number | string;
  /** The span each point stands for (GLOSSARY: Display Period); the Metric's own period by default. */
  by?: Span;
  /** The latest point is a span not over yet: drawn dotted, so it is not read as a drop. */
  toDate?: boolean;
  /** Whether a point is a span that is over but has values for only some of its periods: drawn as an open, dashed
   * point, and named so in the tooltip ("only 2 of 3 months"). */
  partial?: (period: string) => boolean;
  /** A point's name in the tooltip, such as "Q4 2026 to date, 2 of 3 months". */
  name?: (period: string) => string;
  /** Targets per point (a Target Series combined by a Display Period), drawn as a thin line. */
  targetLine?: Point[];
  /** Planned values (GLOSSARY: Projection) for periods after the last actual value: a dashed line, never judged. */
  planned?: Point[];
  /** Forecasts given ahead that no actual has replaced (GLOSSARY: Forecast): a dotted line, never judged. */
  given?: Point[];
  /** Draw a period that has no value as a gap in the line. */
  gaps?: boolean;
  /** The running period's Provisional value (spec 0149): a hollow point on a dashed line, never part of `points`. */
  provisional?: ShownProvisional;
  /** Value Notes of the drawn periods (GLOSSARY: Value Note): each marks its point. Only for points that are the Metric's own periods. */
  notes?: ChartNotes;
  /** The Metric's slug, for the link from a note to its period. */
  noteSlug?: string;
}) {
  const popup = useNotePopup();
  const [width, setWidth] = useState(0);
  const rows: Row[] = points.map((p) => ({ period: p.period, value: p.value }));
  if (gaps) {
    // A period with no value is a row without one, so the line breaks there (never a 0, never a line across).
    const step = by ?? metric.period;
    for (let i = rows.length - 1; i > 0; i--) {
      const missing: Row[] = [];
      for (let p = shiftPeriod(rows[i - 1].period, step, 1); p < rows[i].period && missing.length < 400; p = shiftPeriod(p, step, 1)) missing.push({ period: p });
      rows.splice(i, 0, ...missing);
    }
  }
  if (toDate && rows.length > 1) {
    // The last stretch, to the span still running, is its own dotted line; the solid one ends before it.
    const cur = rows[rows.length - 1];
    rows[rows.length - 2].partial = rows[rows.length - 2].value;
    cur.partial = cur.value;
    cur.value = undefined;
  }
  // Only where each point is one of the Metric's own periods: a coarser span is not what the number is for.
  const early = (by ?? metric.period) === metric.period && addProvisionalRow(rows, provisional);
  for (const t of targetLine ?? []) {
    const r = rows.find((x) => x.period === t.period);
    if (r) r.target = t.value;
  }
  if (planned?.length && rows.length) {
    // Only periods after the last actual value; the line starts at that value so it joins the history.
    const last = [...rows].reverse().find((r) => r.value !== undefined);
    const after = planned.filter((p) => !last || p.period > last.period).sort((a, b) => a.period.localeCompare(b.period));
    if (last && after.length) {
      last.plan = last.value;
      for (const p of after) {
        const same = rows.find((r) => r.period === p.period);
        if (same) same.plan = p.value;
        else rows.push({ period: p.period, plan: p.value });
      }
      rows.sort((a, b) => a.period.localeCompare(b.period));
    }
  }
  if (given?.length) {
    // Starts at the last actual value, so it joins the history; a period that has both keeps both.
    const last = [...rows].reverse().find((r) => r.value !== undefined);
    if (last && given.some((p) => p.period > last.period)) last.given = last.value;
    for (const p of given) {
      const same = rows.find((r) => r.period === p.period);
      if (same) same.given = p.value;
      else rows.push({ period: p.period, given: p.value });
    }
    rows.sort((a, b) => a.period.localeCompare(b.period));
  }
  if (forecast?.length && rows.length) {
    // The forecast starts from the last complete point; a running span's own row takes the first forecast step.
    const anchor = [...rows].reverse().find((r) => r.value !== undefined);
    if (anchor) {
      anchor.fc = anchor.value;
      anchor.band = [anchor.value!, anchor.value!];
    }
    for (const f of forecast) {
      const same = rows.find((r) => r.period === f.period);
      if (same) Object.assign(same, { fc: f.value, band: [f.lo, f.hi] });
      else rows.push({ period: f.period, fc: f.value, band: [f.lo, f.hi] });
    }
    // A period before a given forecast may only now have its row.
    rows.sort((a, b) => a.period.localeCompare(b.period));
  }
  // The axis follows what was recorded, the forecast line and the Target Range, never the forecast's range: that fans out wide from few points and
  // would squash the real values into a line. The range is clipped to the axis below.
  const values = rows.flatMap((r) => [r.value, r.partial, r.target, r.fc, r.plan, r.given, r.prov]).filter((v): v is number => v !== undefined);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  // Nice steps in one notation (ticket #184): never 92.35, 3,592.35, 10.6k on one axis.
  const axis = targetAxis(values.length ? lo : (metric.target_min ?? metric.target_max ?? 0), values.length ? hi : (metric.target_max ?? metric.target_min ?? 1), metric.target_min, metric.target_max);
  const domain = axis.domain;
  for (const r of rows) if (r.band) r.band = [Math.min(Math.max(r.band[0], domain[0]), domain[1]), Math.min(Math.max(r.band[1], domain[0]), domain[1])];
  const axisText = new Map(axis.ticks.map((t, i) => [t, axisLabels(tickUnit(metric), axis.ticks, axis.step, numberStyle)[i]]));
  const byPeriod = new Map(rows.map((r) => [r.period, r]));
  const mp = by ?? metric.period;
  const label = (p: string) => name?.(p) ?? periodLabel(p, mp, yearStart);

  // No axis without a value on it.
  if (!points.length) return <div style={{ height }}><NoValuesNote metrics={[metric]} template="line" /></div>;

  return (
    <div style={{ height }} role={notes ? "group" : "img"} aria-label={`${metric.name}, ${points.length} ${metric.period}s${points.length ? `, latest ${formatValue(metric, points[points.length - 1].value, numberStyle)}` : ""}${early ? `, ${formatValue(metric, provisional!.value, numberStyle)}, ${provisionalMark(provisional!.asOf)}` : ""}`}>
      <WithAxisUnit left={longUnit(metric)}>
      <ResponsiveContainer width="100%" height="100%" onResize={setWidth}>
        <ComposedChart
          accessibilityLayer={false}
          data={rows}
          margin={{ top: 12, right: 12, bottom: 0, left: 8 }}
        >
          <CartesianGrid vertical={false} stroke="var(--border)" />
          {(metric.target_min !== null || metric.target_max !== null) && (
            <ReferenceArea
              y1={metric.target_min ?? domain[0]}
              y2={metric.target_max ?? domain[1]}
              fill="var(--target-band)"
              fillOpacity={0.6}
              stroke="none"
              ifOverflow="extendDomain"
            />
          )}
          <XAxis dataKey="period" tickFormatter={(p) => periodLabel(p, mp, yearStart, true)} tick={{ fontSize: 12, fill: "var(--muted-foreground)" }} minTickGap={24} stroke="var(--border)" />
          <YAxis domain={domain} ticks={axis.ticks.length ? axis.ticks : undefined} interval={axis.ticks.length ? "preserveStartEnd" : undefined} tickFormatter={(v) => axisText.get(v) ?? compactValue(tickUnit(metric), v, numberStyle)} tick={{ fontSize: 12, fill: "var(--muted-foreground)", fontFamily: "var(--font-mono)" }} width={68} stroke="var(--border)" />
          <Tooltip
            active={popup.open ? false : undefined}
            content={({ active, payload }) => {
              const r = payload?.[0]?.payload as Row | undefined;
              if (!active || !r) return null;
              return (
                <div className="stock rounded-[var(--radius-control)] px-2.5 py-1.5 text-xs">
                  <div className="font-medium">{label(r.period)}</div>
                  {early && r.value === undefined && r.partial === undefined && r.prov !== undefined ? (
                    <div>{metric.name}: <span className="fig">{formatValue(metric, r.prov, numberStyle)}</span> <span className="text-muted-foreground">{provisionalMark(provisional!.asOf)}</span></div>
                  ) : r.value !== undefined || r.partial !== undefined ? (
                    <>
                      <div>{metric.name}: <span className="fig">{formatValue(metric, r.value ?? r.partial!, numberStyle)}</span></div>
                      {r.target !== undefined && <div className="text-muted-foreground">Target: <span className="fig">{formatValue(metric, r.target, numberStyle)}</span></div>}
                    </>
                  ) : r.given !== undefined ? (
                    <div>Forecast (given): <span className="fig">{formatValue(metric, r.given, numberStyle)}</span></div>
                  ) : r.plan !== undefined && r.fc === undefined ? (
                    <div>Planned: <span className="fig">{formatValue(metric, r.plan, numberStyle)}</span></div>
                  ) : (
                    <>
                      <div>Forecast: <span className="fig">{formatValue(metric, r.fc!, numberStyle)}</span></div>
                      {r.band && <div className="text-muted-foreground">Likely {formatValue(metric, r.band[0], numberStyle)} – {formatValue(metric, r.band[1], numberStyle)}</div>}
                    </>
                  )}
                </div>
              );
            }}
          />
          <Area dataKey="band" stroke="none" fill="var(--chart-1)" fillOpacity={0.07} isAnimationActive={false} />
          <Line dataKey="fc" stroke="var(--muted-foreground)" strokeDasharray="5 4" dot={false} isAnimationActive={false} />
          {planned?.length ? <Line dataKey="plan" stroke="var(--chart-3)" strokeWidth={1.75} strokeDasharray="6 4" dot={false} isAnimationActive={false} connectNulls /> : null}
          {given?.length ? <Line dataKey="given" stroke="var(--chart-2)" strokeWidth={1.75} strokeDasharray="2 3" dot={{ r: 3, fill: "var(--card)", stroke: "var(--chart-2)" }} isAnimationActive={false} connectNulls /> : null}
          {targetLine?.length ? <Line dataKey="target" stroke="var(--muted-foreground)" strokeWidth={1} strokeOpacity={0.8} dot={false} isAnimationActive={false} connectNulls /> : null}
          {toDate && <Line dataKey="partial" stroke="var(--chart-1)" strokeWidth={1.75} strokeDasharray="2 3" isAnimationActive={false} activeDot={false} dot={(p: { cx?: number; cy?: number; index?: number; payload?: Row }) => (p.cx === undefined || p.cy === undefined || p.payload?.value !== undefined || p.payload?.partial === undefined ? <g key={p.index} /> : <circle key={p.index} data-to-date cx={p.cx} cy={p.cy} r={3} fill="var(--card)" stroke="var(--chart-1)" strokeWidth={1.5} strokeDasharray="2 1.5" />)} />}
          {early && <Line dataKey="prov" stroke="var(--chart-1)" strokeWidth={1.75} strokeDasharray="5 4" isAnimationActive={false} activeDot={false} dot={provisionalDot("var(--chart-1)")} />}
          <Line
            dataKey="value"
            stroke="var(--chart-1)"
            strokeWidth={1.75}
            isAnimationActive={false}
            activeDot={false}
            dot={(p: { cx?: number; cy?: number; index?: number; payload?: Row }) => {
              if (p.cx === undefined || p.cy === undefined || p.payload?.value === undefined) return <g key={p.index} />;
              const period = p.payload.period;
              return (
                <g key={p.index} data-period={period} onClick={onSelect ? () => onSelect(period) : undefined} onContextMenu={onPointContext ? () => onPointContext(period) : undefined} className={onSelect ? "cursor-pointer" : undefined}>
                  {(onSelect || onPointContext) && <circle cx={p.cx} cy={p.cy} r={12} fill="transparent" />}
                  {partial?.(period) ? (
                    <circle data-partial cx={p.cx} cy={p.cy} r={4} fill="var(--card)" stroke="var(--chart-1)" strokeWidth={1.5} strokeDasharray="2 2" />
                  ) : points.length < 40 && <circle cx={p.cx} cy={p.cy} r={3} fill="var(--card)" stroke="var(--chart-1)" strokeWidth={1.5} />}
                </g>
              );
            }}
          />
          {markers.map((p) =>
            byPeriod.get(p)?.value !== undefined ? (
              <ReferenceDot key={p} x={p} y={byPeriod.get(p)!.value!} r={9} fill="none" stroke="var(--foreground)" strokeWidth={1.5} strokeDasharray="3 2" />
            ) : null,
          )}
          {noteDots({ notes, points, mode: "hover", width, popup, name: label })}
          {selected && byPeriod.get(selected)?.value !== undefined && (
            <ReferenceDot x={selected} y={byPeriod.get(selected)!.value!} r={7} fill="var(--foreground)" stroke="var(--card)" strokeWidth={2} />
          )}
        </ComposedChart>
      </ResponsiveContainer>
      </WithAxisUnit>
      <NotePopup popup={popup} notes={notes} metric={{ ...metric, slug: noteSlug }} numberStyle={numberStyle} name={label} />
    </div>
  );
}
