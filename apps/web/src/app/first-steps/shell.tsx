// The frame around every First Steps screen (spec 0067; GLOSSARY: First Steps): the two chapters and the answers so
// far beside the screen, a bar above it on a phone, and the ways back, over and out. It shows only what this person
// answered. No "Step n of m" is drawn: the set-up after a set counts its own steps, and two counters would disagree.
import { chapterOf, FIRST_STEPS_CHAPTERS, USED_BY_LABEL, type FirstStepsAnswers, type FirstStepsScreen } from "@ziffr/core/first-steps-screens";
import { signOut } from "@/app/auth-actions";
import { FRAME_TAP as TAP, FullLoadLink, GuidedFrame } from "@/components/guided-frame";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function answered(a: FirstStepsAnswers): [string, string][] {
  const rows: [string, string | null][] = [
    ["For", a.who && USED_BY_LABEL[a.who]],
    ["Workspace", a.name.trim() || null],
  ];
  return rows.filter((row): row is [string, string] => Boolean(row[1]));
}

type ShellProps = {
  /** The question on screen, or the welcome before the first. */
  screen: FirstStepsScreen | "welcome";
  /** Whether this person was welcomed first: the list beside the screen then starts with Welcome. */
  welcomed?: boolean;
  answers: FirstStepsAnswers;
  /** Whether the Workspace exists: then there is somewhere to go instead of signing out. */
  made: boolean;
  /** Whether this person has a Workspace already and starts one more: then Home is the way out. */
  home?: boolean;
  /** Null on the first screen. */
  onBack: (() => void) | null;
  onStartOver: () => void;
  onSignOut: () => void;
  /** Finish later: leaves for Home. */
  onLater: () => void;
  children: React.ReactNode;
};

/** The chapters and answers beside a screen, and Back, Start over, and Finish later, Back to Home or Sign out. */
export function Shell({ screen, welcomed = false, answers, made, home = false, onBack, onStartOver, onSignOut, onLater, children }: ShellProps) {
  const ways = (
    <>
      {screen !== "who" && screen !== "welcome" && <Button type="button" variant="ghost" className={TAP} onClick={onStartOver}>Start over</Button>}
      {made ? (
        // A plain link: the app around Home is not drawn here, so it is loaded anew.
        // eslint-disable-next-line @next/next/no-html-link-for-pages
        <a href="/" className={cn(buttonVariants({ variant: "ghost" }), TAP)} onClick={(e) => { e.preventDefault(); onLater(); }}>Finish later</a>
      ) : home ? (
        <FullLoadLink href="/" className={cn(buttonVariants({ variant: "ghost" }), TAP)}>Back to Home</FullLoadLink>
      ) : (
        <>
          {/* Someone without a Workspace has no profile page to download their data from. */}
          <FullLoadLink href="/my-data" className={cn(buttonVariants({ variant: "ghost" }), TAP)}>Download my data</FullLoadLink>
          <form action={signOut} onSubmit={onSignOut}><Button type="submit" variant="ghost" className={TAP}>Sign out</Button></form>
        </>
      )}
    </>
  );
  return (
    <GuidedFrame steps={[...FIRST_STEPS_CHAPTERS]} lead={welcomed ? "Welcome" : undefined} current={screen === "welcome" ? -1 : chapterOf(screen)} answers={answered(answers)} ways={ways} onBack={onBack} wide={screen === "set" || screen === "welcome"} counter={false}>
      {children}
    </GuidedFrame>
  );
}
