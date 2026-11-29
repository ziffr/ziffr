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
export const stepPath = (id: string, step: DraftStep) => `/settings/packs/drafts/${id}${STEPS[step - 1].at}`;
/** What a step is called. */
export const stepName = (step: DraftStep) => STEPS[step - 1].name;

/** The five steps, the one open marked. */
export function DraftSteps({ id, step }: { id: string; step: DraftStep }) {
  return (
    <nav aria-label="Steps" className="mb-5">
      <ol className="flex flex-wrap gap-2 text-sm">
        {STEPS.map((s) => (
          <li key={s.step}>
            <Link href={stepPath(id, s.step)} aria-current={s.step === step ? "step" : undefined}
              className={cn("inline-flex min-h-11 items-center rounded-[var(--radius-input)] border px-3 md:min-h-9", s.step === step ? "border-foreground font-medium" : "border-border text-muted-foreground")}>
              {s.step}. {s.name}
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}
