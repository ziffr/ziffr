// The trend line of a Key number's card (GLOSSARY: Home, Target Range): the last values as one line over a shaded band
// where the target is met, with a dot on the newest value. It draws only the numbers it is handed.
import type { Point } from "@ziffr/core/types";
import { toneColour, type Tone } from "@/views/chart-colours";

/** Where the line's parts stand, in percent of the box from its top left. */
function trendShape(values: number[], min: number | null, max: number | null) {
  const all = [...values, ...[min, max].filter((v): v is number => v !== null)];
  let lo = Math.min(...all);
  let hi = Math.max(...all);
  const pad = (hi - lo) * 0.14 || Math.abs(hi) * 0.14 || 1;
  lo -= pad;
  hi += pad;
  const y = (v: number) => ((hi - v) / (hi - lo)) * 100;
  const points = values.map((v, i) => ({ x: values.length > 1 ? 2 + (i / (values.length - 1)) * 95 : 97, y: y(v) }));
  // A target open to one side reaches the edge of the box on that side.
  const band = min === null && max === null ? null : { top: max === null ? 0 : y(max), bottom: min === null ? 100 : y(min) };
  return { points, band };
}

/** The line, the target band and the end dot; nothing to draw without a value. */
export function KeyTrend({ points, min, max, tone, className }: { points: Point[]; min: number | null; max: number | null; tone: Tone; className?: string }) {
  if (!points.length) return <div className={className} aria-hidden />;
  const shape = trendShape(points.map((p) => p.value), min, max);
  const colour = toneColour(tone);
  const end = shape.points[shape.points.length - 1];
  return (
    <div className={className} aria-hidden>
      <div className="relative h-full w-full">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
          {shape.band && <rect x="0" width="100" y={shape.band.top} height={Math.max(0, shape.band.bottom - shape.band.top)} fill="var(--target-band)" />}
          {points.length > 1 && <polyline points={shape.points.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke={colour} strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
        </svg>
        <span className="absolute size-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ left: `${end.x}%`, top: `${end.y}%`, background: colour }} />
      </div>
    </div>
  );
}
