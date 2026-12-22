// The Where used tab of a Metric's page (GLOSSARY: Where used, spec 0120). Read only when the tab is opened. Everything on it is what
// `metricFlow` cut to this person, so nothing further is read or sent (AGENTS.md rule 3).
import Link from "next/link";
import { Suspense } from "react";
import type { Actor } from "@ziffr/core/actor";
import { Refused } from "@ziffr/core/actor";
import { metricFlow, type MetricFlow } from "@ziffr/core/metric-flow";
import { PageCard } from "@/components/page-templates";
import { WhereUsedChart } from "./where-used-chart";

const TITLE = "Where it comes from and where it goes";
const MORE = [["/metrics", "Metrics"], ["/dashboards", "Dashboards"], ["/decks", "Decks"]] as const;

/** The tabs this role is offered and the one that opens: a Guest gets no Where used tab (spec 0120; the core refuses them too). */
export function tabFor<T extends string, L extends { id: T }>(all: readonly L[], asked: T, role: Actor["role"]): { tabs: readonly L[]; tab: T } {
  const tabs = role === "guest" ? all.filter((t) => t.id !== "where-used") : all;
  return { tabs, tab: tabs.some((t) => t.id === asked) ? asked : all[0].id };
}

/** The tab, only while it is the open one: nothing is read otherwise. */
export function WhereUsedTab({ open, ...props }: { open: string; actor: Actor; metricId: number; slug: string }) {
  if (open !== "where-used") return null;
  return (
    <Suspense fallback={<div className="stock h-80 rounded-[var(--radius-card)]" aria-hidden />}>
      <Chart {...props} />
    </Suspense>
  );
}

/** The card with the chart, or the core's plain words when this person asked too often. */
async function Chart({ actor, metricId, slug }: { actor: Actor; metricId: number; slug: string }) {
  let flow: MetricFlow;
  try {
    flow = await metricFlow(actor, metricId);
  } catch (error) {
    if (!(error instanceof Refused)) throw error;
    return <PageCard title={TITLE}><p role="status" className="text-sm">{error.message}</p></PageCard>;
  }
  return (
    <PageCard title={TITLE}>
      {flow.nodes.length <= 1 && <p className="mb-3 text-sm text-muted-foreground">Nothing feeds this Metric and nothing shows it yet.</p>}
      <WhereUsedChart flow={flow} slug={slug} />
      {flow.more > 0 && (
        <p className="mt-3 text-sm">
          And {flow.more} more. See the lists:{" "}
          {MORE.map(([href, label]) => <Link key={href} href={href} className="mr-1 inline-flex min-h-11 items-center px-1 font-medium underline">{label}</Link>)}
        </p>
      )}
      {flow.truncated && <p className="mt-3 text-sm text-muted-foreground">There is more than is shown here: the search stops after a few steps.</p>}
    </PageCard>
  );
}
