// What a Metric is set up to do, in plain words (GLOSSARY: Metric, Submission Rule, Submitter, Workflow, Alert):
// "What you set up" right after making it, "How this Metric works" afterwards, closed until opened. The lines come
// from the core's metricSetupFor, which says only what this person may see (who was asked: the owner alone).
import Link from "next/link";
import type { Actor } from "@ziffr/core/actor";
import { Forbidden } from "@ziffr/core/actor";
import { metricSetupFor } from "@ziffr/core/metric-setup";

/** The summary of one Metric the person sees; nothing when the core says they may not read it. */
export async function MetricSetupCard({ actor, metricId, slug, justCreated }: { actor: Actor; metricId: number; slug: string; justCreated: boolean }) {
  const setup = await metricSetupFor(actor, metricId).catch((e) => { if (e instanceof Forbidden) return null; throw e; });
  if (!setup) return null;
  return (
    <details open={justCreated} className="mb-3 rounded-[var(--radius-card)] border border-border bg-card text-sm">
      <summary className="cursor-pointer rounded-[var(--radius-card)] px-4 py-2 font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-11 max-sm:content-center">{justCreated ? "What you set up" : "How this Metric works"}</summary>
      <dl className="grid gap-x-4 gap-y-2 px-4 pb-3 pt-1 [overflow-wrap:anywhere] sm:grid-cols-[9rem_minmax(0,1fr)]">
        {setup.lines.map((l) => (
          <div key={l.id} className="contents">
            <dt className="text-muted-foreground">{l.label}</dt>
            <dd className="m-0">{l.text}</dd>
          </div>
        ))}
      </dl>
      {setup.next_step && (
        <p className="px-4 pb-3"><Link href={`/metrics/${slug}?tab=${setup.next_step.tab}`} className="inline-flex min-h-11 items-center font-medium underline sm:min-h-0">{setup.next_step.label}</Link></p>
      )}
    </details>
  );
}
