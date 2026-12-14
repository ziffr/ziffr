// The line under analysis results (GLOSSARY: Takeaway, Widget): one quiet line, once per result or page, never on each small Widget.
// The words are the core's. It carries nothing about the person or their Metrics.
import { JUDGEMENT_LINE } from "@ziffr/core/takeaways/judgement-line";
import type { Widget } from "@ziffr/core/types";
import { cn } from "@/lib/utils";
import { templateOf } from "@/views/templates";

/** The line, at 12 px. */
export function JudgementLine({ className }: { className?: string }) {
  return <p className={cn("text-xs text-muted-foreground", className)}>{JUDGEMENT_LINE}</p>;
}

/** The line for a page of Widgets: drawn once when at least one of them shows an analysis result, else nothing. */
export function WidgetsJudgementLine({ widgets, className }: { widgets: readonly Pick<Widget, "template" | "settings">[]; className?: string }) {
  const some = widgets.some((w) => w.template === "analysis" || Boolean(w.settings.showForecast) || templateOf(w).kind === "analysis");
  return some ? <JudgementLine className={className} /> : null;
}
