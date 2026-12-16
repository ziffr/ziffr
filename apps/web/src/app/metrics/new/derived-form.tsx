"use client";
// "Calculated from other Metrics" (GLOSSARY: Derived Metric; ticket #619): the form for a Metric worked out by a
// formula from Metrics the person sees. Only the choices the core listed come here (slug, name, period, unit); the
// core checks the formula, the period and every field again, and its refusal is shown under the form in its own words.
import { NativeSelect } from "@/components/ui/native-select";
import Link from "next/link";
import { useActionState, useState } from "react";
import { createDerivedMetric } from "@/app/actions";
import type { ActionError } from "@/lib/action-error";
import type { FormulaChoice } from "@ziffr/core/derived-metrics";
import { combineWords, derivedPeriodProblem, splitsInputs } from "@ziffr/pack/derived-period";
import { formulaKeys } from "@ziffr/pack/formula-check";
import { POLARITY_LABEL } from "@ziffr/core/format";
import { PERIOD_LABEL } from "@ziffr/core/periods";
import type { Period, Polarity } from "@ziffr/core/types";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CalculationNoteField } from "../calculation-note-field";
import { OtherNamesField } from "../other-names-field";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { Textarea } from "@/components/ui/textarea";
import { FormulaField } from "./formula-field";

/** The form: a name, the formula written with the Metrics' names picked from a list, and what is optional. */
export function DerivedForm({ choices }: { choices: FormulaChoice[] }) {
  const [result, action, pending] = useActionState<ActionError | null, FormData>(createDerivedMetric, null);
  const [formula, setFormula] = useState("");
  const [period, setPeriod] = useState("");
  // The Metrics the formula names (formulaKeys is the starter kit check's reader too) and, with the one shared period
  // rule, what the chosen period would mean for them: the same words the core refuses with.
  const used = formulaKeys(formula).flatMap((k) => choices.find((c) => c.slug === k) ?? []);
  const inputsPeriod = used.length && used.every((c) => c.period === used[0].period) ? used[0].period : null;
  const own = period || inputsPeriod || "";
  const problem = own && used.length ? derivedPeriodProblem(own, used, /\b(?:prev|change)\s*\(/.test(formula)) : null;
  const longerPeriod = !!inputsPeriod && !!period && period !== inputsPeriod && !problem;
  return (
    <form action={action} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:has-[[data-enlarged]]:grid-cols-1">
      <div className="space-y-6">
        <section className="stock rounded-[var(--radius-card)] p-5">
          <h2 className="mb-4 font-medium">What is it?</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label htmlFor="derived-name" className="mb-1.5 block">Name</Label>
              <Input id="derived-name" name="name" required maxLength={120} placeholder="e.g. Gross margin" />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="derived-description" className="mb-1.5 block">Description</Label>
              <Textarea id="derived-description" name="description" rows={2} placeholder="What is it, and why does it matter?" />
            </div>
          </div>
        </section>

        <section className="stock rounded-[var(--radius-card)] p-5">
          <h2 className="mb-1 font-medium">How is it calculated?</h2>
          <p id="derived-help" className="mb-4 text-xs text-muted-foreground">A formula over Metrics you own or edit. Pick a Metric to add it, and type <code>+ - * /</code>, brackets and numbers between them.</p>
          {choices.length === 0 ? (
            <p role="status" className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--muted)] p-4 text-sm">
              You see no Metric to calculate from yet. <Link href="/metrics/new?scratch=1" className="underline">Make one first</Link>.
            </p>
          ) : (
            <FormulaField choices={choices} value={formula} onChange={setFormula} describedBy={result ? "derived-error" : "derived-help"} />
          )}
          <CalculationNoteField id="derived-calc" label="In words (optional)" className="mt-4" />
          <OtherNamesField id="derived-other-names" className="mt-4" />
        </section>

        <section className="stock rounded-[var(--radius-card)] p-5">
          <h2 className="mb-1 font-medium">How is it shown?</h2>
          <p className="mb-4 text-xs text-muted-foreground">Everything here is optional: left empty, Ziffr takes the period and, where it fits, the unit of the Metrics it is calculated from. You can change it afterwards.</p>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="derived-unit" className="mb-1.5 block">Unit</Label>
              <Input id="derived-unit" name="unit" maxLength={20} placeholder="e.g. km per day" />
            </div>
            <div>
              <Label htmlFor="derived-decimals" className="mb-1.5 block">Decimals</Label>
              <Input id="derived-decimals" name="decimals" type="number" min={0} max={6} step={1} placeholder="automatic" />
            </div>
            <div>
              <Label htmlFor="derived-period" className="mb-1.5 block">Period</Label>
              <NativeSelect id="derived-period" name="period" value={period} onChange={(e) => setPeriod(e.target.value)} className="w-full" aria-describedby="derived-period-help">
                <option value="">Same as its Metrics</option>
                {/* Only the period of its Metrics or a longer one: a shorter one is refused. */}
                {(Object.keys(PERIOD_LABEL) as Period[]).filter((p) => !inputsPeriod || !splitsInputs(p, inputsPeriod)).map((p) => <option key={p} value={p}>{PERIOD_LABEL[p]}</option>)}
              </NativeSelect>
            </div>
            <div>
              <Label htmlFor="derived-polarity" className="mb-1.5 block">Which way is good</Label>
              <NativeSelect id="derived-polarity" name="polarity" defaultValue="higher" className="w-full">
                {(Object.keys(POLARITY_LABEL) as Polarity[]).map((p) => <option key={p} value={p}>{POLARITY_LABEL[p]}</option>)}
              </NativeSelect>
            </div>
            {/* The Target Range, as the Metric's own page sets it (Edit details): the core checks both numbers again. */}
            <div>
              <Label htmlFor="derived-target-min" className="mb-1.5 block">Target from</Label>
              <Input id="derived-target-min" name="target_min" type="number" step="any" inputMode="decimal" placeholder="no lower target" aria-describedby="derived-targets-help" className="h-11 text-base md:h-9 md:text-sm" />
            </div>
            <div>
              <Label htmlFor="derived-target-max" className="mb-1.5 block">Target up to</Label>
              <Input id="derived-target-max" name="target_max" type="number" step="any" inputMode="decimal" placeholder="no upper target" aria-describedby="derived-targets-help" className="h-11 text-base md:h-9 md:text-sm" />
            </div>
          </div>
          <p id="derived-targets-help" className="mt-4 text-xs text-muted-foreground">The Target Range applies to every period. Targets for single periods and Projections are not set on a calculated Metric: it reads those of its Metrics. Nobody enters its values, so it has no allowed range, no note to ask for and no Unusual Value check.</p>
          <div id="derived-period-help" aria-live="polite" className="mt-4 space-y-1 text-sm">
            {problem ? <p role="status" className="text-destructive">{problem}</p> : longerPeriod && (
              <>
                <p>Each value is worked out for a whole {own}, from the values of its {inputsPeriod}s. A {own} that is not over yet has no value.</p>
                <ul className="list-disc pl-5 text-muted-foreground">
                  {used.map((c) => <li key={c.slug}>{c.name}: {combineWords(c.aggregation)}</li>)}
                </ul>
                <p className="text-xs text-muted-foreground">Each Metric combines its values over a longer period the way it is set to. To change how it combines, change it on the Metric.</p>
              </>
            )}
          </div>
        </section>
        <section className="stock rounded-[var(--radius-card)] p-5">
          <h2 className="mb-1 font-medium">In lists</h2>
          <label className="flex min-h-11 items-center gap-3 sm:min-h-0">
            <NativeCheckbox name="hidden" value="1" className="size-5 sm:size-4" aria-describedby="derived-hidden-help" />
            <span>Hide from lists</span>
          </label>
          <p id="derived-hidden-help" className="mt-1 max-w-prose text-xs text-muted-foreground">It stays out of lists and pickers and can still be used in calculated Metrics. You can change it on its page.</p>
        </section>
      </div>
      <aside className="space-y-3 lg:sticky lg:top-20 lg:self-start">
        <div className="stock rounded-[var(--radius-card)] p-4 text-sm">
          <div className="font-medium">Owner</div>
          <p className="mt-1 text-muted-foreground">You. Nobody is asked for its values: it has a value in each period its Metrics have.</p>
        </div>
        {result && <p id="derived-error" role="alert" className="rounded-[var(--radius-card)] border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{result.error}</p>}
        <Button type="submit" size="lg" className="w-full" disabled={pending || choices.length === 0}>Create metric</Button>
        <Link href="/metrics/new" className={buttonVariants({ variant: "ghost", className: "w-full" })}>Cancel</Link>
      </aside>
    </form>
  );
}
