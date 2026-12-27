// The small line beside a number (GLOSSARY: Metric): its last values, no axis and no words. Drawn as one path and not
// with the chart library: a list has a hundred of them, and each would send its values to the browser and start a chart.
import type { Point } from "@ziffr/core/types";
import { toneColour, type Tone } from "./chart-colours";

/** The path of the line in a box of 100 by 100: evenly spaced, the lowest value at the bottom; a flat line runs in the middle. */
export function sparklinePath(values: number[]): string {
  const min = Math.min(...values);
  const span = Math.max(...values) - min;
  const at = (n: number) => String(Math.round(n * 10) / 10);
  return values.map((v, i) => `${i ? "L" : "M"}${at((i / Math.max(1, values.length - 1)) * 100)} ${at(span ? 100 - ((v - min) / span) * 100 : 50)}`).join("");
}

/** The small line of a Metric's values, as wide as its place and `height` tall. Decoration: the value beside it says it in words. */
export function Sparkline({ points, height = 48, tone = "neutral" }: { points: Point[]; height?: number | string; tone?: Tone }) {
  return (
    <div style={{ height, padding: 5 }} aria-hidden>
      {/* The box is stretched to its place; the stroke keeps its width. */}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" width="100%" height="100%" className="block overflow-visible">
        <path d={sparklinePath(points.map((p) => p.value))} fill="none" stroke={toneColour(tone)} strokeWidth={1.75} vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}
