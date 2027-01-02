// A Metric's Retention box on its Settings tab (GLOSSARY: Retention; spec 0033, ticket #381): what is in force, what waits
// for its first day, and the form for those who may set it. The core says who may and what the setting is.
import { currentActor } from "@/lib/viewer";
import { MetricRetention } from "@/components/retention-form";
import { retentionFor } from "@ziffr/core/retention-setting";
import { retentionFromParam, retentionWords } from "@ziffr/core/retention-words";
import type { Metric } from "@ziffr/core/types";

/** The Retention box: Owners, Admins and the Metric Owner see the form, everyone else the setting; never in the demo. */
export async function RetentionBox({ metric, demo, suggest }: { metric: Metric; demo: boolean; suggest?: string }) {
  const actor = await currentActor();
  const kept = await retentionFor(actor, metric.id);
  // A setting Usage suggested (a link): it only fills the form in and shows its counts, and only for a Metric with none.
  const suggested = kept.canSet && !demo && !kept.retention && !kept.pending ? retentionFromParam(suggest) : null;
  const words = kept.retention ? retentionWords(kept.retention) : "For ever";
  return (
    <details open={Boolean(suggested)}>
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3">
        <span><span className="block font-semibold">How long values are kept</span><span className="block text-muted-foreground">{words.charAt(0).toUpperCase() + words.slice(1)}{kept.pending ? " · a change is waiting" : ""}</span></span>
        <span className="inline-flex min-h-11 items-center underline">Change</span>
      </summary>
      <div className="flat-cards pt-3">
        <MetricRetention metricId={metric.id} name={metric.name} period={metric.period} aggregation={metric.aggregation} kind={metric.kind} retention={kept.retention} pending={kept.pending} canSet={kept.canSet && !demo} status={kept.status} suggested={suggested} />
      </div>
    </details>
  );
}
