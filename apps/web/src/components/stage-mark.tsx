// The calm mark of a Workspace's Stage (spec 0136; GLOSSARY: Stage), in the Workspace switcher and at the top of a page.
import { STAGE_LABELS, type Stage } from "@ziffr/core/stage";
import { cn } from "@/lib/utils";

/** A small outlined label with the Stage's name; nothing where the Workspace has no Stage. */
export function StageMark({ stage, className }: { stage?: Stage | null; className?: string }) {
  if (!stage) return null;
  return (
    <span className={cn("inline-flex shrink-0 items-center rounded-full border border-border px-1.5 text-[11px] leading-4 font-medium text-muted-foreground", className)}>
      <span className="sr-only">Stage: </span>{STAGE_LABELS[stage]}
    </span>
  );
}
