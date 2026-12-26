// The bar of a Section (GLOSSARY: Section): its heading, the arrow that folds its cards away, and one line that says how they are doing. The line comes from the core's rule and the data
// this page was given, so it speaks only of what the reader may see. No menus and no server calls here: a View Link and a Snapshot draw it too.
import type { CSSProperties, ReactNode } from "react";
import { ChevronDown, CircleCheck, TriangleAlert } from "lucide-react";
import { sectionLine, sectionLineOf, sectionText, type SectionPart } from "@ziffr/core/section-rules";
import type { CanvasData, Widget } from "@ziffr/core/types";
import { cn } from "@/lib/utils";

type BarWidget = Pick<Widget, "id" | "template" | "x" | "y" | "w" | "h" | "title" | "metric_ids" | "settings">;

/** The id of a Section's heading, which names its cards for a screen reader. */
export const sectionHeadingId = (id: number | string) => `section-${id}`;

/** What a Section is called where it has no heading yet. */
export const sectionName = (w: Pick<Widget, "title">) => w.title?.trim() || "Section without a heading";

// One part of the line. Good and bad news carry a sign beside the colour, and a word for a screen reader where the text itself does not say it.
function Part({ part, spoken }: { part: SectionPart; spoken: boolean }) {
  const Sign = part.tone === "good" ? CircleCheck : TriangleAlert;
  return (
    <span className={cn(part.tone === "good" && "text-[var(--good)]", part.tone === "bad" && "text-destructive")}>
      {part.tone !== "neutral" && <Sign aria-hidden className="mr-1 inline size-3.5 align-[-0.15em]" />}
      <span className="fig">{part.text}</span>
      {spoken && part.tone !== "neutral" && <span className="sr-only">{part.tone === "good" ? " (good)" : " (needs attention)"}</span>}
    </span>
  );
}

/** A Section's bar. `widgets` are all of the Dashboard's, as the reader has them; `onFold` is left out where nothing folds (Present, a preview). */
export function SectionBar({ section, widgets, data, folded = false, onFold, drag = false, action, className, style }: {
  section: BarWidget;
  widgets: readonly BarWidget[];
  data: CanvasData;
  folded?: boolean;
  onFold?: () => void;
  /** The heading is what the bar is dragged by (Edit on the grid). */
  drag?: boolean;
  /** The menu at the end of the bar, while editing. */
  action?: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  const parts = sectionLine(section, widgets, data);
  const name = sectionName(section);
  return (
    <div data-section-bar style={style} className={cn("flex h-full min-w-0 items-center gap-2 border-b border-[var(--border)] max-sm:items-start", className)}>
      {onFold && (
        // The arrow looks small and is 44 px to touch, also where the bar is lower than that.
        <button type="button" onClick={onFold} onMouseDown={(e) => e.stopPropagation()} aria-expanded={!folded} aria-label={`${folded ? "Show" : "Hide"} the cards of ${name}`}
          className="relative -ml-1.5 flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted-foreground outline-none after:absolute after:-inset-1.5 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 print:hidden">
          <ChevronDown aria-hidden className={cn("size-4 transition-transform motion-reduce:transition-none", folded && "-rotate-90")} />
        </button>
      )}
      <div className={cn("flex min-w-0 flex-1 items-baseline gap-x-3 max-sm:flex-col max-sm:gap-y-0.5", drag && "widget-drag cursor-grab active:cursor-grabbing")}>
        <h2 id={sectionHeadingId(section.id)} title={name} className={cn("min-w-0 max-w-full truncate font-[family-name:var(--font-heading)] text-base leading-8 font-semibold tracking-[-0.01em] sm:max-w-[60%] sm:shrink-0", !section.title && "text-muted-foreground")}>{name}</h2>
        {parts.length > 0 && (
          <p title={sectionText(parts)} className="min-w-0 max-w-full text-sm leading-[1.35] text-muted-foreground max-sm:line-clamp-2 sm:truncate">
            {parts.map((p, i) => <span key={i}>{i > 0 && " · "}<Part part={p} spoken={sectionLineOf(section.settings) === "metrics"} /></span>)}
          </p>
        )}
      </div>
      {action}
    </div>
  );
}
