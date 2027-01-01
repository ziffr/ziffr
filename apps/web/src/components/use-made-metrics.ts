"use client";
// The Metrics a picker lists, together with those made from it (GLOSSARY: Metric). A side panel reads the page's Metrics
// once, so what "New Metric" makes is held here. Whether it is offered at all is the server's answer.
import { useEffect, useState } from "react";
import { makePickerMetric, mayMakeMetric } from "@/app/picker-metric-actions";
import type { NewMetricOffer } from "./new-metric-here";

/** Whether this person is offered "New Metric"; false while it is not known. */
export function useMayMakeMetric(): boolean {
  const [may, setMay] = useState(false);
  useEffect(() => {
    let live = true;
    mayMakeMetric().then((yes) => { if (live) setMay(yes === true); }, () => {});
    return () => { live = false; };
  }, []);
  return may;
}

/** `metrics` with those made here added, their ids, and the offer to hand to `SlotFills` (none where not allowed). */
export function useMadeMetrics<M extends { id: number; name: string }>(listed: M[]) {
  const may = useMayMakeMetric();
  const [made, setMade] = useState<{ id: number; name: string }[]>([]);
  const newMetric: NewMetricOffer | undefined = may
    ? { create: makePickerMetric, onCreated: (m) => setMade((all) => [...all, { id: m.id, name: m.name }]) }
    : undefined;
  const added = made.filter((m) => !listed.some((x) => x.id === m.id));
  return { metrics: [...listed, ...added], madeIds: made.map((m) => m.id), newMetric };
}
