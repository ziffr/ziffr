// The Scale bar (GLOSSARY: Rating, Scale, Step, Polarity; spec 0122): a Rating's Steps as a row of segments, worst to best, in their tones, the current
// Step ringed and the words at both ends beneath. Colour only repeats what the words say: the label names the Step and the ring marks it. Every word is
// drawn as text (Step labels are untrusted). The one drawing the check-in, the Goal tile and the Metric page share.
import type { GoalTone } from "@ziffr/core/goal-tile";
import type { ScaleView } from "@ziffr/core/scale-view";
import { cn } from "@/lib/utils";

/** The Design Token fill of a tone; a middling Step is the warning orange (`--warn`), an unknown one the muted ink. */
export const TONE_FILL: Record<GoalTone, string> = { good: "bg-good", bad: "bg-bad", middling: "bg-warn", neutral: "bg-muted-foreground/40" };

/** The bar for one Scale. `current` is the Step number to ring (none: every segment is faint, "No check-in yet"); `now` names it for a screen reader.
 * `target` is the Rating's Target (spec 0122): the Step number to mark with a small tick above its segment, and its words ("On track or better") for the screen reader. */
export function ScaleBar({ view, current = null, now, ends = true, target = null, className }: { view: ScaleView; current?: number | null; /** The words of the current Step for the screen reader's line; defaults to its label. */ now?: string; ends?: boolean; target?: { step: number; words: string } | null; className?: string }) {
  if (view.steps.length === 0) return null;
  const at = current === null ? undefined : view.steps.find((s) => s.value === current);
  const marked = target !== null && view.steps.some((s) => s.value === target.step);
  const label = `Scale, worst to best: ${view.many ? `${view.steps.length} Steps from ${view.ends.worst} to ${view.ends.best}` : view.steps.map((s) => s.label).join(", ")}. ${at ? `Now: ${now ?? at.label}.` : now ? `Now: ${now}.` : "No check-in yet."}${marked ? ` Target: ${target?.words}.` : ""}`;
  return (
    <div className={cn("min-w-0", className)}>
      {marked && (
        // The Target's tick sits above its segment, in a row of its own so the faded segments never fade it.
        <div aria-hidden="true" className="mb-0.5 flex h-[calc(0.375rem*var(--widget-scale,1))] gap-0.5">
          {view.steps.map((s) => (
            <span key={s.value} className="flex min-w-0 flex-1 justify-center">
              {s.value === target?.step && <span data-testid="scale-target" className="size-0 border-x-[length:calc(4px*var(--widget-scale,1))] border-t-[length:calc(6px*var(--widget-scale,1))] border-x-transparent border-t-foreground" />}
            </span>
          ))}
        </div>
      )}
      <div role="img" aria-label={label} className="flex h-[calc(0.625rem*var(--widget-scale,1))] gap-0.5" data-testid="scale-bar">
        {view.steps.map((s) => (
          <span
            key={s.value}
            data-tone={s.tone}
            data-current={s === at ? "true" : undefined}
            data-target={marked && s.value === target?.step ? "true" : undefined}
            className={cn("min-w-0 flex-1 rounded-[3px]", TONE_FILL[s.tone], !at || s === at ? (at ? "opacity-100" : "opacity-40") : "opacity-40", s === at && "outline-2 outline-offset-1 outline-foreground")}
          />
        ))}
      </div>
      {ends && (
        <div aria-hidden="true" className="mt-1 flex justify-between gap-2 text-[length:calc(11.5px*var(--widget-scale,1))] text-muted-foreground">
          <span className="min-w-0 break-words font-medium text-foreground">{view.ends.worst}</span>
          <span className="min-w-0 break-words text-right font-medium text-foreground">{view.ends.best}</span>
        </div>
      )}
    </div>
  );
}
