// What a Metric is and does, in plain words (GLOSSARY: Metric, Calculation Note, In-period Aggregation, Submitter, Workflow,
// Alert): the content of the info panel in a Metric's title. "What you set up" right after making it, "About this Metric"
// afterwards. The lines come from the core's metricSetupFor, which says only what this person may see (who was asked: the
// owner alone); the formula is passed only when the person may read it.
import { cache } from "react";
import Link from "next/link";
import type { Actor } from "@ziffr/core/actor";
import { CALCULATION_NOTE_LABEL } from "@ziffr/core/calculation-note";
import { CalculationWords } from "./calculation-note";
import { MetricInfoSheet } from "./metric-info-sheet";
import { readSetupOrNull } from "./metric-setup-read";

// Read once per request, whatever draws it.
const setupOnce = cache((actor: Actor, metricId: number) => readSetupOrNull(actor, metricId));

/** The info icon of one Metric the person sees, with its read-only panel; nothing where there is nothing to say. */
export async function MetricInfo({ actor, metricId, slug, name, justCreated, note, derived, formula }: { actor: Actor; metricId: number; slug: string; name: string; justCreated: boolean; note?: string | null; derived?: boolean; formula?: string | null }) {
  const setup = await setupOnce(actor, metricId);
  const defined = Boolean(note) || Boolean(derived);
  if (!setup && !defined) return null;
  return (
    <MetricInfoSheet name={name} title={justCreated ? "What you set up" : "About this Metric"} defaultOpen={justCreated}>
      {defined && (
        <div className="border-b border-border py-3">
          <h3 className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{CALCULATION_NOTE_LABEL}</h3>
          <CalculationWords note={note} derived={derived} formula={formula} />
        </div>
      )}
      {setup && (
        <dl className="[overflow-wrap:anywhere]">
          {setup.lines.map((l) => (
            <div key={l.id} className="border-b border-border py-3 last:border-0">
              <dt className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{l.label}</dt>
              <dd className="m-0">{l.text}</dd>
            </div>
          ))}
        </dl>
      )}
      {setup?.next_step && (
        <p className="py-3"><Link href={`/metrics/${slug}?tab=${setup.next_step.tab}`} className="inline-flex min-h-11 items-center font-medium underline sm:min-h-0">{setup.next_step.label}</Link></p>
      )}
    </MetricInfoSheet>
  );
}
