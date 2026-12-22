"use client";
// The structure view on the Where used tab (GLOSSARY: Where used, Organisation Admin; spec 0120): every box by kind,
// Workspace and count, no names. Nothing is read until it is asked for, because every ask is logged.
import { useState, useTransition } from "react";
import type { MetricFlow } from "@ziffr/core/metric-flow";
import { signInAgainForStructure } from "@/app/auth-actions";
import { PageCard } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { UNEXPECTED } from "@/lib/action-error";
import { showStructure } from "./where-used-actions";
import { LeftOut, WhereUsedChart } from "./where-used-chart";

/** The card an Organisation Admin gets under the chart. */
export function WhereUsedStructure({ metricId, slug }: { metricId: number; slug: string }) {
  const [flow, setFlow] = useState<MetricFlow | null>(null);
  const [refusal, setRefusal] = useState<{ error: string; signIn?: true } | null>(null);
  const [pending, start] = useTransition();
  const ask = () => start(async () => {
    setRefusal(null);
    try {
      const r = await showStructure(metricId);
      if ("flow" in r) setFlow(r.flow);
      else setRefusal(r);
    } catch {
      setRefusal({ error: UNEXPECTED });
    }
  });
  return (
    <PageCard title="The whole picture, without names">
      <p className="mb-3 max-w-prose text-sm text-muted-foreground">
        As an Organisation Admin you can see every box by kind, Workspace and count, with no names. It needs a sign-in from the last 10 minutes, and every look is written to the Organisation Log.
      </p>
      <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" disabled={pending} aria-expanded={Boolean(flow)} onClick={flow ? () => setFlow(null) : ask}>
        {flow ? "Hide the structure" : pending ? "Looking…" : "Show the structure"}
      </Button>
      {refusal && <p role="alert" className="mt-3 text-sm">{refusal.error}</p>}
      {refusal?.signIn && (
        <Button type="button" className="mt-2 min-h-11 sm:min-h-9" disabled={pending} onClick={() => start(() => signInAgainForStructure(slug))}>Sign in again</Button>
      )}
      {flow && (
        <div className="mt-4">
          <WhereUsedChart flow={flow} slug={slug} />
          <LeftOut flow={flow} slug={slug} />
        </div>
      )}
    </PageCard>
  );
}
