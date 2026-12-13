// What a Metric is set up to do, in plain words (GLOSSARY: Metric, In-period Aggregation, Submitter, Workflow, Alert):
// "What you set up" right after making it, "How this Metric works" afterwards, closed until opened. The lines come
// from the core's metricSetupFor, which says only what this person may see (who was asked: the owner alone).
import { cache } from "react";
import Link from "next/link";
import type { Actor } from "@ziffr/core/actor";
import { Forbidden } from "@ziffr/core/actor";
import { metricSetupFor } from "@ziffr/core/metric-setup";

// Drawn twice (below the figures on a phone, in the aside from 768 px), read once.
const setupOnce = cache((actor: Actor, metricId: number) => metricSetupFor(actor, metricId).catch((e) => { if (e instanceof Forbidden) return null; throw e; }));

/** The summary of one Metric the person sees; nothing when the core says they may not read it. */
export async function MetricSetupCard({ actor, metricId, slug, justCreated, className }: { actor: Actor; metricId: number; slug: string; justCreated: boolean; className?: string }) {
  const setup = await setupOnce(actor, metricId);
  if (!setup) return null;
  return (
    <details open={justCreated} className={`@container rounded-[var(--radius-card)] border border-border bg-card text-sm ${className ?? ""}`}>
      <summary className="cursor-pointer rounded-[var(--radius-card)] px-4 py-2 font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-11 max-sm:content-center">{justCreated ? "What you set up" : "How this Metric works"}</summary>
      <dl className="grid gap-x-4 gap-y-0.5 @md:gap-y-2 px-4 pb-3 pt-1 [overflow-wrap:anywhere] @md:grid-cols-[9rem_minmax(0,1fr)]">
        {setup.lines.map((l) => (
          <div key={l.id} className="contents">
            <dt className="text-muted-foreground max-@md:text-xs">{l.label}</dt>
            <dd className="m-0 max-@md:mb-2">{l.text}</dd>
          </div>
        ))}
      </dl>
      {setup.next_step && (
        <p className="px-4 pb-3"><Link href={`/metrics/${slug}?tab=${setup.next_step.tab}`} className="inline-flex min-h-11 items-center font-medium underline sm:min-h-0">{setup.next_step.label}</Link></p>
      )}
    </details>
  );
}
