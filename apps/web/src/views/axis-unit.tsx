// A chart's long unit written once beside its axis instead of on every tick (GLOSSARY: Widget, Metric Description;
// #2196). HTML around the drawing, not SVG inside it, so it is the same on a dashboard, a slide, a View Link and in print.
import type { ReactNode } from "react";

/** The drawing with its axis units: the left and right axis' above it, an across axis' below. Without any, the drawing as it is. */
export function WithAxisUnit({ left, right, below, children }: { left?: string; right?: string; below?: string; children: ReactNode }) {
  if (!left && !right && !below) return children;
  const words = "widget-text-xs flex shrink-0 gap-2 text-muted-foreground";
  return (
    <div className="flex h-full min-h-0 flex-col">
      {(left || right) && (
        <p className={`${words} justify-between`} data-axis-unit>
          <span className="truncate">{left}</span>
          <span className="truncate">{right}</span>
        </p>
      )}
      <div className="min-h-0 flex-1">{children}</div>
      {below && <p className={`${words} justify-end`} data-axis-unit>{below}</p>}
    </div>
  );
}
