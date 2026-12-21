"use client";
import { CartesianGrid, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from "recharts";
import { compactValue, formatValue, tickUnit } from "@ziffr/core/format";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { MetricDescription } from "@ziffr/core/types";
import { periodLabel, type YearStart } from "@ziffr/core/periods";
import { commonPeriod } from "@ziffr/core/correlation";
import { axisName, PairAxes } from "./pair-axes";

/** Two Metrics against each other, one dot per common period: the longer of their periods (spec 0019). */
export function ScatterView({
  x,
  y,
  pairs,
  changes,
  height = 260,
  yearStart,
  numberStyle,
}: {
  /** The workspace's year start, for naming periods. */
  yearStart: YearStart;
  /** How the workspace writes numbers. */
  numberStyle: NumberStyle;
  x: MetricDescription;
  y: MetricDescription;
  pairs: { period: string; x: number; y: number }[];
  height?: number | string;
  /** The pairs are each period's change, not the values themselves. */
  changes: boolean;
}) {
  return (
    <div style={{ height }} role="img" aria-label={`${axisName(y, changes)} against ${axisName(x, changes)}, ${pairs.length} points`}>
      <PairAxes across={axisName(x, changes)} up={axisName(y, changes)} span={commonPeriod(x.period, y.period)}>
      <ResponsiveContainer width="100%" height="100%">
        {/* Room on the right for half of the last x label, which is centred on the edge ("150k €" was cut off, #16). */}
        <ScatterChart accessibilityLayer={false} margin={{ top: 8, right: 28, bottom: 8, left: 8 }}>
          <CartesianGrid stroke="var(--border)" />
          <XAxis type="number" dataKey="x" name={x.name} domain={["auto", "auto"]} tickFormatter={(v) => compactValue(tickUnit(x), v, numberStyle)} tick={{ fontSize: 12, fill: "var(--muted-foreground)", fontFamily: "var(--font-mono)" }} stroke="var(--border)" />
          <YAxis type="number" dataKey="y" name={y.name} domain={["auto", "auto"]} tickFormatter={(v) => compactValue(tickUnit(y), v, numberStyle)} tick={{ fontSize: 12, fill: "var(--muted-foreground)", fontFamily: "var(--font-mono)" }} width={68} stroke="var(--border)" />
          <Tooltip
            content={({ payload }) => {
              const p = payload?.[0]?.payload as { period: string; x: number; y: number } | undefined;
              if (!p) return null;
              return (
                <div className="stock rounded-[var(--radius-control)] px-2.5 py-1.5 text-xs">
                  <div className="font-medium">{periodLabel(p.period, commonPeriod(x.period, y.period), yearStart)}</div>
                  <div>{x.name}: <span className="fig">{formatValue(x, p.x, numberStyle)}</span></div>
                  <div>{y.name}: <span className="fig">{formatValue(y, p.y, numberStyle)}</span></div>
                </div>
              );
            }}
          />
          <Scatter data={pairs} fill="var(--chart-1)" isAnimationActive={false} />
        </ScatterChart>
      </ResponsiveContainer>
      </PairAxes>
    </div>
  );
}
