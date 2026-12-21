// One cell of the Goals heatmap (GLOSSARY: Goals heatmap, Step): the Step in its tone with its number or letter written in it, so colour is
// never the only signal; dashed for no check-in, grey for Not applicable. Used by the heatmap widget and by Home's Goals by week card.
import type { HeatCell } from "@ziffr/core/goals-heatmap-rollup";
import { TONE_FILL } from "@/components/scale-bar";
import { cn } from "@/lib/utils";

/** The text colour that reads on each tone's fill. */
const TONE_INK = { good: "text-white", bad: "text-white", middling: "text-neutral-950", neutral: "text-foreground" } as const;

const CELL = "flex h-[calc(2rem*var(--widget-scale,1))] w-[calc(2rem*var(--widget-scale,1))] shrink-0 items-center justify-center rounded-md widget-text-xs font-semibold";

/** The cell; `className` sets another size. */
export function HeatCellBox({ cell, column, className }: { cell: HeatCell; column: string; className?: string }) {
  const box = cn(CELL, className);
  if (cell === null) return <span className={cn(box, "border-[1.5px] border-dashed border-muted-foreground/50")} data-cell="empty"><span className="sr-only">{column}: no check-in</span></span>;
  if (cell.na) return <span className={cn(box, "bg-muted text-foreground")} data-cell="na"><span className="sr-only">{column}: </span>n/a</span>;
  return <span className={cn(box, TONE_FILL[cell.tone], TONE_INK[cell.tone])} data-cell="step" data-tone={cell.tone} title={`${column}: ${cell.words}`}><span className="sr-only">{column}: {cell.words} </span><span aria-hidden>{cell.text}</span></span>;
}
