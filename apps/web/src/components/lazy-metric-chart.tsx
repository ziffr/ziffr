"use client";
// A Metric's chart that loads when it comes near the screen (GLOSSARY: Metric): a box of the chart's height stands in, so the page
// paints at once and nothing moves when the chart arrives; the chart code (recharts) is a separate chunk fetched only then. Nothing here
// decides what may be seen; the page gives it only points the person may see.
import dynamic from "next/dynamic";
import type { ComponentProps } from "react";
import { WhenSeen } from "./when-seen";

const MetricChart = dynamic(() => import("@/views/metric-chart").then((m) => m.MetricChart));

/** `MetricChart` drawn when seen, with a placeholder of the same height (default 300 px). */
export function LazyMetricChart(props: ComponentProps<typeof MetricChart>) {
  const height = props.height ?? 300;
  return (
    <div style={{ minHeight: height }}>
      <WhenSeen fallback={<div aria-busy="true" aria-label="Loading chart" style={{ height }} className="w-full animate-pulse rounded-[var(--radius-control)] bg-muted/40" />}>
        <MetricChart {...props} />
      </WhenSeen>
    </div>
  );
}
