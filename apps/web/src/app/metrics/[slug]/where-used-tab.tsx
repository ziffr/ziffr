// The Where used tab of a Metric's page (GLOSSARY: Where used, spec 0120). Read only when the tab is opened. Everything on it is what
// `metricFlow` cut to this person, so nothing further is read or sent (AGENTS.md rule 3).
import { cookies } from "next/headers";
import { Suspense } from "react";
import type { Actor } from "@ziffr/core/actor";
import { Refused } from "@ziffr/core/actor";
import { mayAskStructure, metricFlow, type MetricFlow } from "@ziffr/core/metric-flow";
import { PageCard } from "@/components/page-templates";
import { getNumberStyle } from "@/lib/data";
import { DEMO_VISIT_COOKIE, visitIdOf } from "@/lib/demo-visit-cookie";
import { LeftOut, WhereUsedChart } from "./where-used-chart";
import { WhereUsedStructure } from "./where-used-structure";

const TITLE = "Where it comes from and where it goes";

/** The tabs this role is offered and the one that opens: a Guest gets no Where used tab (spec 0120; the core refuses them too). */
export function tabFor<T extends string, L extends { id: T }>(all: readonly L[], asked: T, role: Actor["role"]): { tabs: readonly L[]; tab: T } {
  const tabs = role === "guest" ? all.filter((t) => t.id !== "where-used") : all;
  return { tabs, tab: tabs.some((t) => t.id === asked) ? asked : all[0].id };
}

/** The tab, only while it is the open one: nothing is read otherwise. */
export function WhereUsedTab({ open, ...props }: { open: string; actor: Actor; metricId: number; slug: string }) {
  if (open !== "where-used") return null;
  // How often a person may ask is counted in the memory of `app` (metric-flow.ts), so a process that only draws pages
  // (docker/compose.yml, `pages`) does not answer. The proxy sends the tab to `app`; this holds if one ever does not.
  if (process.env.ZIFFR_PAGES_ONLY) return <PageCard title={TITLE}><p role="status" className="text-sm">This cannot be shown right now. Reload the page.</p></PageCard>;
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
    flow = await metricFlow(actor, metricId, visitIdOf((await cookies()).get(DEMO_VISIT_COOKIE)?.value));
  } catch (error) {
    if (!(error instanceof Refused)) throw error;
    return <PageCard title={TITLE}><p role="status" className="text-sm">{error.message}</p></PageCard>;
  }
  const [structure, numberStyle] = await Promise.all([mayAskStructure(actor, metricId), getNumberStyle()]);
  return (
    <>
      <PageCard title={TITLE}>
        {flow.nodes.length <= 1 && <p className="mb-3 text-sm text-muted-foreground">Nothing feeds this Metric and nothing shows it yet.</p>}
        <WhereUsedChart flow={flow} slug={slug} numberStyle={numberStyle} />
        <LeftOut flow={flow} slug={slug} numberStyle={numberStyle} />
      </PageCard>
      {structure && <WhereUsedStructure metricId={metricId} slug={slug} />}
    </>
  );
}
