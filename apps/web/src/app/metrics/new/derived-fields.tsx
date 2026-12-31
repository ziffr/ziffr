"use client";
// "Calculated from other Metrics" by a formula (GLOSSARY: Derived Metric; ticket #619), inside step 3 of "New metric".
// Name, unit, period, way and targets were typed in step 1 and are not asked again. Only the choices the core listed
// come here (slug, name, period, unit); the core checks the formula and every field again.
import Link from "next/link";
import type { FormulaChoice } from "@ziffr/core/derived-metrics";
import { combineWords, derivedPeriodProblem, splitsInputs } from "@ziffr/pack/derived-period";
import { formulaKeys } from "@ziffr/pack/formula-check";
import { PERIOD_LABEL } from "@ziffr/core/periods";
import type { Period } from "@ziffr/core/types";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormulaField } from "./formula-field";
import { useFormPeriod } from "./period";

/** The formula with its Metrics picked from a list, the decimals, and what the period means for them. */
export function DerivedFields({ choices, formula, onFormula }: { choices: FormulaChoice[]; formula: string; onFormula: (formula: string) => void }) {
  // A period the person did not choose is left to the Metrics of the formula; the wizard posts it empty then.
  const form = useFormPeriod();
  const period = form.chosen ? form.period : "";
  // The Metrics the formula names (formulaKeys is the starter kit check's reader too) and, with the one shared period
  // rule, what the chosen period would mean for them: the same words the core refuses with.
  const used = formulaKeys(formula).flatMap((k) => choices.find((c) => c.slug === k) ?? []);
  const inputsPeriod = used.length && used.every((c) => c.period === used[0].period) ? used[0].period : null;
  const own = period || inputsPeriod || "";
  const problem = own && used.length ? derivedPeriodProblem(own as Period, used, /\b(?:prev|change)\s*\(/.test(formula)) : null;
  const longerPeriod = !!inputsPeriod && !!period && period !== inputsPeriod && !splitsInputs(period as Period, inputsPeriod) && !problem;
  return (
    <div className="space-y-4">
        <section className="stock rounded-[var(--radius-card)] p-5">
          <h3 className="mb-1 font-medium">The formula</h3>
          <p id="derived-help" className="mb-4 text-xs text-muted-foreground">A formula over Metrics you own or edit. Pick a Metric to add it, and type <code>+ - * /</code>, brackets and numbers between them.</p>
          {choices.length === 0 ? (
            <p role="status" className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--muted)] p-4 text-sm">
              You see no Metric to calculate from yet. <Link href="/metrics/new?scratch=1" className="underline">Make one first</Link>.
            </p>
          ) : (
            <FormulaField choices={choices} value={formula} onChange={onFormula} describedBy="derived-help" />
          )}
        </section>

      <div className="stock rounded-[var(--radius-card)] p-5">
        <Label htmlFor="derived-decimals" className="mb-1.5 block">Decimals</Label>
        <Input id="derived-decimals" name="decimals" type="number" min={0} max={6} step={1} placeholder="automatic" />
        <p className="mt-2 text-sm">Period: {period ? `${PERIOD_LABEL[period as Period].toLowerCase()}, as chosen in step 1` : "the same as its Metrics"}.</p>
        <p className="mt-2 text-xs text-muted-foreground">The Target Range applies to every period. Targets for single periods and Projections are not set on a calculated Metric: it reads those of its Metrics. Nobody enters its values, so it has no allowed range, no note to ask for and no Unusual Value check.</p>
        <div id="derived-period-help" aria-live="polite" className="mt-2 space-y-1 text-sm">
          {problem ? <p role="status" className="text-destructive">{problem}</p> : longerPeriod && (
            <>
              <p>Each value is worked out for a whole {period}, from the values of its {inputsPeriod}s. A {period} that is not over yet has no value.</p>
              <ul className="list-disc pl-5 text-muted-foreground">
                {used.map((c) => <li key={c.slug}>{c.name}: {combineWords(c.aggregation)}</li>)}
              </ul>
              <p className="text-xs text-muted-foreground">Each Metric combines its values over a longer period the way it is set to. To change how it combines, change it on the Metric.</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
