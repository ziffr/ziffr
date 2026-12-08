// What stands around a First Steps screen inside the app frame (spec 0093; GLOSSARY: First Steps): the four steps, one
// of them open around its screen, a welcome above them and the trial's facts below while the first two are open, and the
// way out. The sidebar and tab bar are the app's own (app-shell.tsx, and start-frame.tsx before a Workspace exists). The
// finished state has no list.
import { ArrowLeft, Check } from "lucide-react";
import type { FirstStepsDone } from "@ziffr/core/first-steps-providers";
import { FIRST_STEPS_STEPS, stepOf, type FirstStepsResume, type FirstStepsScreen } from "@ziffr/core/first-steps-screens";
import { FRAME_TAP as TAP, FullLoadLink } from "@/components/guided-frame";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** The column a screen of First Steps stands in; `wide` for one that shows a drawing. */
export function Column({ wide, children }: { wide?: boolean; children: React.ReactNode }) {
  return <div className={cn("mx-auto w-full min-w-0 md:py-8", wide ? "max-w-3xl" : "max-w-[40rem]")}>{children}</div>;
}

/** What each step's line says once it is finished, null while it is not: from what the Workspace holds, or until that is
 * read from where the Owner resumes. A step skipped with "Do this later" stays unfinished. */
export function stepLines(made: { resume: FirstStepsResume; answers: { name: string } } | null, held: FirstStepsDone | null): (string | null)[] {
  if (!made) return [null, null, null, null];
  if (!held) {
    const { resume } = made;
    return [made.answers.name, resume === "start" ? null : "Added", resume === "sender" || resume === "finished" ? "Sent" : null, resume === "finished" ? "Chosen" : null];
  }
  const names = held.metrics.slice(0, 2).join(", ") + (held.metrics.length > 2 ? ` and ${held.metrics.length - 2} more` : "");
  return [
    held.workspace,
    held.metrics.length ? held.set ?? names : null,
    held.open ? null : held.value ? `${held.value.value} for ${held.value.period}` : "Sent",
    held.asked === "Nobody yet" ? null : held.asked,
  ];
}

/** The steps whose answer can be changed once finished, and the screen that changes it. Changing the second or third
 * would delete nothing and could make a second Metric (spec 0093). */
const CHANGE: Partial<Record<number, FirstStepsScreen>> = { 0: "workspace", 3: "sender" };

type ShellProps = {
  screen: FirstStepsScreen;
  /** Whether the Workspace exists. */
  made: boolean;
  /** Whether this person has a Workspace already and starts one more: then Home is the way out. */
  home?: boolean;
  /** One line per step, null while the step is not finished. */
  lines: (string | null)[];
  /** Null where there is nowhere to go back to. */
  onBack: (() => void) | null;
  onChange: (screen: FirstStepsScreen) => void;
  /** Leaves First Steps on purpose for a page of the app. */
  onLeave: (url: string) => void;
  /** The trial's facts, drawn under the list on the first two steps. */
  facts?: React.ReactNode;
  children: React.ReactNode;
};

/** The four steps around the open screen, with "Not now" or "Finish later" or "Back to Home" under them. */
export function Shell({ screen, made, home = false, lines, onBack, onChange, onLeave, facts, children }: ShellProps) {
  const open = stepOf(screen);
  // The finished state: the screen alone.
  if (open === null) return <Column>{children}</Column>;
  const start = open < 2;
  // Without a Metric there is nothing to finish later: "Not now" opens Metrics, where one can be added any day.
  const out = made && lines[1] === null ? { words: "Not now", url: "/metrics" } : { words: "Finish later", url: "/" };
  return (
    <Column wide={screen === "set"}>
      {start && (
        <div className="mb-5">
          <p className="text-lg font-semibold">Welcome to Ziffr</p>
          <p className="mt-1 text-sm text-muted-foreground">Ziffr keeps the record of your numbers. It asks the right people for them, and shows you how they move over time.</p>
        </div>
      )}
      <ol aria-label="First steps" className="grid grid-cols-1 gap-2">
        {FIRST_STEPS_STEPS.map((title, i) => {
          if (i === open) {
            return (
              <li key={title} aria-current="step" className="min-w-0 rounded-[var(--radius-card)] border border-border bg-card p-4 text-card-foreground shadow-[var(--shadow-card)] sm:p-6">
                <div className="mb-2 flex min-h-11 flex-wrap items-center justify-between gap-x-3">
                  <p className="text-sm text-muted-foreground">Step {i + 1} of {FIRST_STEPS_STEPS.length}: {title}</p>
                  {onBack && (
                    <Button type="button" variant="ghost" className={cn("-mr-3", TAP)} onClick={onBack}>
                      <ArrowLeft aria-hidden /> Back
                    </Button>
                  )}
                </div>
                {children}
              </li>
            );
          }
          const line = lines[i];
          const change = line === null ? undefined : CHANGE[i];
          return line === null ? (
            <li key={title} className="flex min-h-12 items-center gap-3 rounded-[var(--radius-card)] border border-dashed border-border px-4 text-sm text-muted-foreground">
              <span className="w-5 shrink-0 text-center tabular-nums">{i + 1}</span>
              <span className="min-w-0 break-words">{title}</span>
            </li>
          ) : (
            <li key={title} className="flex min-h-12 items-center gap-3 rounded-[var(--radius-card)] border border-border px-4 py-2 text-sm">
              <Check aria-hidden className="size-5 shrink-0" />
              <span className="min-w-0 flex-1 break-words">
                <span className="sr-only">Done: </span>
                <span className="font-medium">{title}</span>
                <span className="text-muted-foreground">: {line}</span>
              </span>
              {change && <Button type="button" variant="ghost" className={cn("-mr-3 shrink-0", TAP)} aria-label={`Change: ${title}`} onClick={() => onChange(change)}>Change</Button>}
            </li>
          );
        })}
      </ol>
      {(made || home) && (
        <div className="mt-3 flex justify-center">
          {made ? (
            <a href={out.url} className={cn(buttonVariants({ variant: "ghost" }), TAP)} onClick={(e) => { e.preventDefault(); onLeave(out.url); }}>{out.words}</a>
          ) : (
            // A plain link: this frame shows nothing of a Workspace, so Home's is loaded anew.
            <FullLoadLink href="/" className={cn(buttonVariants({ variant: "ghost" }), TAP)}>Back to Home</FullLoadLink>
          )}
        </div>
      )}
      {start && facts && <div className="mt-6">{facts}</div>}
    </Column>
  );
}
