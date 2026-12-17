// The Scale bar (GLOSSARY: Rating, Scale, Step, Polarity; spec 0122): a Rating's Steps as a row of segments, worst to best, in their tones, the current
// Step ringed and the words at both ends beneath. Colour only repeats what the words say: the label names the Step and the ring marks it. Every word is
// drawn as text (Step labels are untrusted). The one drawing the check-in, the Goal tile and the Metric page share.
import type { GoalTone } from "@ziffr/core/goal-tile";
import type { ScaleView } from "@ziffr/core/scale-view";
import { cn } from "@/lib/utils";

/** The Design Token fill of a tone; a middling or unknown Step is the muted ink (there is no token for it). */
export const TONE_FILL: Record<GoalTone, string> = { good: "bg-good", bad: "bg-bad", middling: "bg-muted-foreground/60", neutral: "bg-muted-foreground/40" };

/** The bar for one Scale. `current` is the Step number to ring (none: every segment is faint, "No check-in yet"); `now` names it for a screen reader. */
export function ScaleBar({ view, current = null, now, ends = true, className }: { view: ScaleView; current?: number | null; /** The words of the current Step for the screen reader's line; defaults to its label. */ now?: string; ends?: boolean; className?: string }) {
  if (view.steps.length === 0) return null;
  const at = current === null ? undefined : view.steps.find((s) => s.value === current);
  const label = `Scale, worst to best: ${view.many ? `${view.steps.length} Steps from ${view.ends.worst} to ${view.ends.best}` : view.steps.map((s) => s.label).join(", ")}. ${at ? `Now: ${now ?? at.label}.` : "No check-in yet."}`;
  return (
    <div className={cn("min-w-0", className)}>
      <div role="img" aria-label={label} className="flex h-2.5 gap-0.5" data-testid="scale-bar">
        {view.steps.map((s) => (
          <span
            key={s.value}
            data-tone={s.tone}
            data-current={s === at ? "true" : undefined}
            className={cn("min-w-0 flex-1 rounded-[3px]", TONE_FILL[s.tone], !at || s === at ? (at ? "opacity-100" : "opacity-40") : "opacity-40", s === at && "outline-2 outline-offset-1 outline-foreground")}
          />
        ))}
      </div>
      {ends && (
        <div aria-hidden="true" className="mt-1 flex justify-between gap-2 text-[11.5px] text-muted-foreground">
          <span className="min-w-0 break-words font-medium text-foreground">{view.ends.worst}</span>
          <span className="min-w-0 break-words text-right font-medium text-foreground">{view.ends.best}</span>
        </div>
      )}
    </div>
  );
}
