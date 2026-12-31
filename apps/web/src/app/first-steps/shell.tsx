// What stands around a First Steps screen inside the app frame (specs 0093 and 0151; GLOSSARY: First Steps): the four
// chapters as a bar, the open screen under it, the trial's facts while the first two chapters are open, and the way out.
// The sidebar and tab bar are the app's own (app-shell.tsx, and start-frame.tsx before a Workspace exists). The plan
// screen has no bar and no way out of its own.
import { ArrowLeft } from "lucide-react";
import { chapterOf, FIRST_STEPS_CHAPTERS, type FirstStepsScreen } from "@ziffr/core/first-steps-screens";
import { FRAME_TAP as TAP, FullLoadLink } from "@/components/guided-frame";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Progress } from "./progress";

/** The column a screen of First Steps stands in; `wide` for one that shows a drawing. */
export function Column({ wide, children }: { wide?: boolean; children: React.ReactNode }) {
  return <div className={cn("mx-auto w-full min-w-0 md:py-8", wide ? "max-w-3xl" : "max-w-[40rem]")}>{children}</div>;
}

const SHORT = ["You", "Workspace", "Metric", "Dashboard"];
/** The screen each of the first two chapters opens on when gone back to. Changing a later chapter would delete nothing
 * and could make a second Metric (spec 0093). */
const OPENS: (FirstStepsScreen | undefined)[] = ["about", "workspace"];

type ShellProps = {
  screen: FirstStepsScreen;
  /** Whether the Workspace exists. */
  made: boolean;
  /** Whether this person has a Workspace already and starts one more: then Home is the way out, and About you is not asked. */
  home?: boolean;
  /** Whether the Workspace has a Metric: without one there is nothing to finish later. */
  hasMetric?: boolean;
  /** Null where there is nowhere to go back to. */
  onBack: (() => void) | null;
  onChange: (screen: FirstStepsScreen) => void;
  /** Leaves First Steps on purpose for a page of the app. */
  onLeave: (url: string) => void;
  /** The trial's facts, drawn under the screen in the first two chapters. */
  facts?: React.ReactNode;
  children: React.ReactNode;
};

/** The chapters around the open screen, with "Not now" or "Finish later" or "Back to Home" under them. */
export function Shell({ screen, made, home = false, hasMetric = false, onBack, onChange, onLeave, facts, children }: ShellProps) {
  const open = chapterOf(screen);
  if (open === null) return <Column>{children}{facts && <div className="mt-6">{facts}</div>}</Column>;
  // "Not now" opens Metrics, where one can be added any day.
  const out = made && !hasMetric ? { words: "Not now", url: "/metrics" } : { words: "Finish later", url: "/" };
  const skipsAbout = home && !made;
  return (
    <Column wide={screen === "set"}>
      <Progress
        current={open}
        chapters={FIRST_STEPS_CHAPTERS.map((title, i) => ({
          title, short: SHORT[i]!,
          onOpen: OPENS[i] && !(i === 0 && skipsAbout) ? () => onChange(OPENS[i]!) : undefined,
        }))}
      />
      {onBack && (
        <Button type="button" variant="ghost" className={cn("-ml-3", TAP)} onClick={onBack}>
          <ArrowLeft aria-hidden /> Back
        </Button>
      )}
      <div className="mt-2 rounded-[var(--radius-card)] border border-border bg-card p-4 text-card-foreground shadow-[var(--shadow-card)] sm:p-6">{children}</div>
      {(made || home) && screen !== "done" && (
        <div className="mt-3 flex justify-center">
          {made ? (
            <a href={out.url} className={cn(buttonVariants({ variant: "ghost" }), TAP)} onClick={(e) => { e.preventDefault(); onLeave(out.url); }}>{out.words}</a>
          ) : (
            // A plain link: this frame shows nothing of a Workspace, so Home's is loaded anew.
            <FullLoadLink href="/" className={cn(buttonVariants({ variant: "ghost" }), TAP)}>Back to Home</FullLoadLink>
          )}
        </div>
      )}
      {open < 2 && facts && <div className="mt-6">{facts}</div>}
    </Column>
  );
}
