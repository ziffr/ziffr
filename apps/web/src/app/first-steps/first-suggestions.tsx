"use client";
// Ways to start under the wizard's first step inside First Steps (spec 0151; GLOSSARY: Metric Catalog, Business Function,
// Pack): two optional picks, a few suggested numbers that fill the wizard in, and the ready-made sets.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FIRST_STEPS_PATH } from "@ziffr/core/first-steps-screens";
import { INDUSTRY_LABEL } from "@ziffr/core/workspace-profile";
import { INDUSTRIES } from "@ziffr/pack/audience";
import { BUSINESS_FUNCTION_LABELS, BUSINESS_FUNCTIONS } from "@ziffr/pack/business-functions";
import { NativeSelect } from "@/components/ui/native-select";
import { buttonVariants } from "@/components/ui/button";
import { isActionError, UNEXPECTED } from "@/lib/action-error";
import { readSets, savePicks } from "./actions";
import { useShown } from "./closing-parts";
import { SetWords, FIRST } from "./screens/sets";
import type { FirstStepsClean } from "./screens/types";

function Pick({ id, label, value, options, labels, onPick }: { id: string; label: string; value: string | null; options: readonly string[]; labels: Record<string, string>; onPick: (v: string | null) => void }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium">{label}</label>
      <NativeSelect id={id} value={value ?? ""} onChange={(e) => onPick(e.target.value || null)} className="h-11 w-full md:h-9">
        <option value="">Not picked</option>
        {options.map((o) => <option key={o} value={o}>{labels[o]}</option>)}
      </NativeSelect>
    </div>
  );
}

const ROW = buttonVariants({ variant: "outline", className: "h-auto min-h-11 w-full min-w-0 flex-col items-start gap-0.5 whitespace-normal py-2 text-left" });

/** The suggestions and sets. */
export function FirstSuggestions({ workspaceId, clean }: { workspaceId: string; clean: FirstStepsClean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  // The sets are extra: where they cannot be read, the numbers still stand.
  const { data: sets, reload } = useShown(() => readSets(workspaceId));
  // Saved at once; the page is then read again, which reorders the numbers, and so are the sets.
  async function pick(patch: { area: string | null } | { industry: string | null }) {
    setError(null);
    try {
      const r = await savePicks(workspaceId, patch);
      if (isActionError(r)) return setError(r.error);
      router.refresh();
      await reload();
    } catch {
      setError(UNEXPECTED);
    }
  }
  return (
    <div className="space-y-3">
      <h3 className="text-sm font-medium">Or start from a suggestion</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <Pick id="fs-area" label="Your area" value={clean.area} options={BUSINESS_FUNCTIONS} labels={BUSINESS_FUNCTION_LABELS} onPick={(area) => void pick({ area })} />
        <Pick id="fs-industry" label="Your industry" value={clean.industry} options={INDUSTRIES} labels={INDUSTRY_LABEL} onPick={(industry) => void pick({ industry })} />
      </div>
      <p role="alert" className="text-sm text-destructive empty:hidden">{error}</p>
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
