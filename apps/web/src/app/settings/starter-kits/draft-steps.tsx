// The steps of a Pack Draft (spec 0073, "The steps"; GLOSSARY: Pack Draft) as links, so a person goes to any of them.
// The ids in the addresses are the draft's own; nothing else is carried.
import Link from "next/link";
import { cn } from "@/lib/utils";

/** The number of a step. */
export type DraftStep = 1 | 2 | 3 | 4 | 5;

const STEPS: { step: DraftStep; name: string; at: string }[] = [
  { step: 1, name: "What’s in it", at: "" },
  { step: 2, name: "Tell people", at: "/about" },
  { step: 3, name: "Set-up questions", at: "/questions" },
  { step: 4, name: "Preview", at: "/preview" },
  { step: 5, name: "Publish", at: "/publish" },
];

/** Where a step of a draft is. */
export const stepPath = (id: string, step: DraftStep) => `/settings/starter-kits/drafts/${id}${STEPS[step - 1].at}`;
/** What a step is called. */
export const stepName = (step: DraftStep) => STEPS[step - 1].name;

/** What a step's page says to do now, and what comes after it. */
export type StepSays = { todo: string; next: string };

/** The heading and the "what comes next" line of each step. */
export const STEP_SAYS: Record<DraftStep, StepSays> = {
  1: { todo: "Check what is in your Starter Kit", next: "Next: step 2, where you say what it is for." },
  2: { todo: "Say what your Starter Kit is, for the people who find it", next: "Next: step 3, the questions asked when someone sets it up." },
  3: { todo: "Choose what is asked when someone sets your Starter Kit up", next: "Next: step 4, a look at your Starter Kit as others will see it." },
  4: { todo: "Look at your Starter Kit, then say what it is made for", next: "Next: step 5, publishing it." },
  5: { todo: "Publish your Starter Kit", next: "Next: a new tab with one button, which opens the Marketplace window." },
};

/** A button with a whole sentence on it: it wraps on a narrow screen. */
export const LONG_BUTTON = "h-auto min-h-11 max-w-full py-2 text-center whitespace-normal";

/** The five steps, the one open marked. With `stay` they are names only, for a tab that must not be left. */
export function DraftSteps({ id, step, stay }: { id: string; step: DraftStep; stay?: boolean }) {
  return (
    <nav aria-label="Steps" className="mb-5">
      <ol className="flex flex-wrap gap-2 text-sm">
        {STEPS.map((s) => {
          const current = s.step === step ? ("step" as const) : undefined;
          const look = cn("inline-flex min-h-11 items-center rounded-[var(--radius-control)] border px-3 md:min-h-9", current ? "border-foreground font-medium" : "border-border text-muted-foreground");
          const words = `${s.step}. ${s.name}`;
          return (
            <li key={s.step}>
              {stay ? <span aria-current={current} className={look}>{words}</span> : <Link href={stepPath(id, s.step)} aria-current={current} className={look}>{words}</Link>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
