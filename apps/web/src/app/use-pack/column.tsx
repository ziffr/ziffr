// What stands around a screen of the guided Pack set-up inside the app frame (specs 0068 and 0093; GLOSSARY: Pack):
// the set-up's own step count and Back above the question, and the ways over and out under it. It draws words it is
// given and nothing else.
import { ArrowLeft } from "lucide-react";
import { FRAME_TAP } from "@/components/guided-frame";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type ColumnProps = {
  /** The names of the questions, in order; none for a screen that is not one of several. */
  steps?: string[];
  /** The question on screen, from 0; -1 before the first, the number of questions after the last. */
  current?: number;
  /** The ways over and out, such as "Finish later". */
  ways: React.ReactNode;
  /** Null or none where there is no way back. */
  onBack?: (() => void) | null;
  /** For a screen that shows a drawing: more room across. */
  wide?: boolean;
  /** Words above every screen, such as that this is a try. A try stands over the whole window, not in the app's main
   * area, so it brings its own space around and keeps its ways out at the top, where they are always found. */
  notice?: React.ReactNode;
  children: React.ReactNode;
};

/** The column a screen of the set-up stands in. It adds no main landmark: the app frame has one. */
export function PackColumn({ steps = [], current = -1, ways, onBack, wide, notice, children }: ColumnProps) {
  const within = current >= 0 && current < steps.length;
  return (
    <div className={cn("mx-auto w-full min-w-0", wide ? "max-w-3xl" : "max-w-xl", notice ? "px-4 py-6 md:py-12" : "md:py-8")}>
      {notice && <p className="mb-4 rounded-[var(--radius-control)] border border-input bg-muted p-2.5 text-sm break-words">{notice}</p>}
      {notice && ways && <div className="mb-2 -ml-3 flex flex-wrap items-center gap-x-2">{ways}</div>}
      {onBack && (
        <Button type="button" variant="ghost" className={cn("-ml-3 mb-2", FRAME_TAP)} onClick={onBack}>
          <ArrowLeft aria-hidden /> Back
        </Button>
      )}
      {within && <p className="mb-2 text-sm break-words text-muted-foreground">Step {current + 1} of {steps.length}: {steps[current]}</p>}
      {children}
      {!notice && ways && <div className="mt-8 border-t border-border pt-3"><div className="-ml-3 flex flex-wrap items-center gap-x-2">{ways}</div></div>}
    </div>
  );
}
