// The small line beside a number (GLOSSARY: Metric): its last values, no axis and no words. Drawn as one path and not
// with the chart library: a list has a hundred of them, and each would send its values to the browser and start a chart.
import type { Point } from "@ziffr/core/types";
import { toneColour, type Tone } from "./chart-colours";

/** The path of the line in a box of 100 by 100: evenly spaced, the lowest value at the bottom; a flat line runs in the middle. */
export function sparklinePath(values: number[], scale: number[] = values): string {
  const min = Math.min(...scale);
  const span = Math.max(...scale) - min;
  const at = (n: number) => String(Math.round(n * 10) / 10);
  return values.map((v, i) => `${i ? "L" : "M"}${at((i / Math.max(1, scale.length - 1)) * 100)} ${at(span ? 100 - ((v - min) / span) * 100 : 50)}`).join("");
}

/** The small line of a Metric's values, as wide as its place and `height` tall. Decoration: the value beside it says it in words. */
export function Sparkline({ points, height = 48, tone = "neutral", provisional }: { points: Point[]; height?: number | string; tone?: Tone; /** A Provisional value after the last point (spec 0149): a hollow point on a dashed line. */ provisional?: number }) {
  const values = points.map((p) => p.value);
  const all = provisional === undefined ? values : [...values, provisional];
  const [x, y] = provisional === undefined ? [] : sparklinePath(all).split("L").at(-1)!.split(" ");
  return (
    <div style={{ height, padding: 5 }} aria-hidden>
      {/* The box is stretched to its place; the stroke keeps its width. */}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" width="100%" height="100%" className="block overflow-visible">
        <path d={sparklinePath(values, all)} fill="none" stroke={toneColour(tone)} strokeWidth={1.75} vectorEffect="non-scaling-stroke" />
        {provisional !== undefined && values.length > 0 && (
          <g data-provisional>
            <path d={`M${sparklinePath(values, all).split(/[ML]/).at(-1)}L${x} ${y}`} fill="none" stroke={toneColour(tone)} strokeWidth={1.75} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
            {/* A point drawn as two round strokes, so the stretched box cannot squash it into an oval. */}
            <path d={`M${x} ${y}h0.001`} stroke={toneColour(tone)} strokeWidth={8} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            <path d={`M${x} ${y}h0.001`} stroke="var(--card)" strokeWidth={5} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </g>
        )}
      </svg>
    </div>
  );
}
