"use client";
// Ways to start under the wizard's first step inside First Steps (spec 0151; GLOSSARY: Metric Catalog, Business Function,
// Pack): a few suggested numbers that fill the wizard in, and the ready-made sets.
import Link from "next/link";
import { FIRST_STEPS_PATH } from "@ziffr/core/first-steps-screens";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { readSets } from "./actions";
import { useShown } from "./closing-parts";
import { SetWords, FIRST } from "./screens/sets";
import type { FirstStepsClean } from "./screens/types";

// Merged, or the button's own one-line rule wins and the sentences are cut off on a phone.
const ROW = cn(buttonVariants({ variant: "outline" }), "h-auto min-h-11 w-full min-w-0 flex-col items-start gap-0.5 whitespace-normal py-2 text-left");

/** The suggestions and sets, both ordered by what About you saved; what was skipped there leaves them general. */
export function FirstSuggestions({ workspaceId, clean }: { workspaceId: string; clean: FirstStepsClean }) {
  // The sets are extra: where they cannot be read, the numbers still stand.
  const { data: sets } = useShown(() => readSets(workspaceId));
  return (
    <div className="space-y-3">
      <h3 className="text-sm font-medium">Or start from a suggestion</h3>
      <div className="grid gap-2">
        {clean.offers.map((o) => (
          <Link key={o.id} href={`${FIRST_STEPS_PATH}?step=first&catalog=${o.id}`} className={ROW}>
            <span className="font-medium">{o.name}</span><span className="text-sm font-normal text-muted-foreground">{o.line}</span>
          </Link>
        ))}
      </div>
      {sets && sets.sets.length > 0 && (
        <>
          <h3 className="text-sm font-medium">Ready-made sets of several numbers</h3>
          <div className="grid gap-2">
            {sets.sets.slice(0, FIRST).map((s) => (
              <Link key={s.id} href={`${FIRST_STEPS_PATH}?step=set&set=${s.id}`} className={ROW}>
                <span className="font-medium">{s.name}</span><span className="text-sm font-normal text-muted-foreground"><SetWords set={s} /></span>
              </Link>
            ))}
          </div>
          <Link href={`${FIRST_STEPS_PATH}?step=sets&all=1`} className={buttonVariants({ variant: "ghost", className: "min-h-11 w-full" })}>Show all sets</Link>
        </>
      )}
    </div>
  );
}
