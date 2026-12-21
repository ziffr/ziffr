// The words that say what is where on a chart of two Metrics against each other (GLOSSARY: Widget, Takeaway; spec 0019): a name on each
// axis and one line on what a dot is. HTML around the drawing, so it is the same on a dashboard, a slide, a View Link and in print.
import type { ReactNode } from "react";
import { longUnit } from "@ziffr/core/format";
import type { Span } from "@ziffr/core/periods";

/** An axis' name: the Metric's alone, and its long unit (the ticks leave that out). */
export function axisName(m: { name: string; unit: string | null }): string {
  const unit = longUnit({ unit: m.unit ?? "" });
  return `${m.name}${unit ? ` (${unit})` : ""}`;
}

/** The drawing with the vertical axis named at its left, the horizontal one below, and what one dot is. Long names wrap, they are never cut. */
export function PairAxes({ across, up, span, changes, children }: { across: string; up: string; span: Span; changes: boolean; children: ReactNode }) {
  const words = "widget-text-xs min-w-0 text-center text-muted-foreground [overflow-wrap:anywhere]";
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex min-h-0 flex-1 gap-1">
        {/* Read from bottom to top, beside the axis it names. */}
        <p className={`${words} shrink-0 rotate-180 [writing-mode:vertical-rl]`} data-axis-name="up">{up}</p>
        <div className="min-h-0 min-w-0 flex-1">{children}</div>
      </div>
      <p className={`${words} shrink-0`} data-axis-name="across">{across}</p>
      <p className={`${words} shrink-0`} data-dot-note>{changes ? `Each dot is the change in one ${span}.` : `Each dot is a ${span}.`}</p>
    </div>
  );
}
