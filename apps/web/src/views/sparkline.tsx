"use client";
import { Line, LineChart, ResponsiveContainer, YAxis } from "recharts";
import type { Point } from "@ziffr/core/types";
import { toneColour, type Tone } from "./chart-colours";

export function Sparkline({ points, height = 48, tone = "neutral" }: { points: Point[]; height?: number | string; tone?: Tone }) {
  const color = toneColour(tone);
  return (
    <div style={{ height }} aria-hidden>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} accessibilityLayer={false}>
          <YAxis hide domain={["dataMin", "dataMax"]} />
          <Line dataKey="value" stroke={color} strokeWidth={1.75} dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
