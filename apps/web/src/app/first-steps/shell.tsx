// What stands around a First Steps screen inside the app frame (spec 0093; GLOSSARY: First Steps): Back above the
// question, and under it the ways over and out. The sidebar and tab bar are the app's own (app-shell.tsx, and
// start-frame.tsx before a Workspace exists). No "Step n of m" is drawn: the set-up after a set counts its own steps.
import { ArrowLeft } from "lucide-react";
import type { FirstStepsScreen } from "@ziffr/core/first-steps-screens";
import { FRAME_TAP as TAP, FullLoadLink } from "@/components/guided-frame";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** The column a screen of First Steps stands in; `wide` for one that shows a drawing. */
export function Column({ wide, children }: { wide?: boolean; children: React.ReactNode }) {
  return <div className={cn("mx-auto w-full min-w-0 md:py-8", wide ? "max-w-3xl" : "max-w-xl")}>{children}</div>;
}

type ShellProps = {
  /** The question on screen, or the welcome before the first. */
  screen: FirstStepsScreen | "welcome";
  /** Whether the Workspace exists: then it can be finished later. */
  made: boolean;
  /** Whether this person has a Workspace already and starts one more: then Home is the way out. */
  home?: boolean;
  /** Null on the first screen. */
  onBack: (() => void) | null;
  onStartOver: () => void;
  /** Finish later: leaves for Home. */
  onLater: () => void;
  children: React.ReactNode;
};

/** A screen with Back, Start over, and Finish later or Back to Home. */
export function Shell({ screen, made, home = false, onBack, onStartOver, onLater, children }: ShellProps) {
  const startOver = screen !== "who" && screen !== "welcome";
  return (
    <Column wide={screen === "set" || screen === "welcome"}>
      {onBack && (
        <Button type="button" variant="ghost" className={cn("-ml-3 mb-2", TAP)} onClick={onBack}>
          <ArrowLeft aria-hidden /> Back
        </Button>
      )}
      {children}
      {(startOver || made || home) && (
        <div className="mt-8 flex flex-wrap items-center gap-x-2 border-t border-border pt-3">
          {startOver && <Button type="button" variant="ghost" className={cn("-ml-3", TAP)} onClick={onStartOver}>Start over</Button>}
          {made ? (
            // eslint-disable-next-line @next/next/no-html-link-for-pages
            <a href="/" className={cn(buttonVariants({ variant: "ghost" }), TAP)} onClick={(e) => { e.preventDefault(); onLater(); }}>Finish later</a>
          ) : home && (
            // A plain link: this frame shows nothing of a Workspace, so Home's is loaded anew.
            <FullLoadLink href="/" className={cn(buttonVariants({ variant: "ghost" }), TAP)}>Back to Home</FullLoadLink>
          )}
        </div>
      )}
    </Column>
  );
}
