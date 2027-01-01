"use client";
// "Metrics…" in a Widget's menu (GLOSSARY: Widget, Metric): a tick list in the side panel that switches Metrics of this
// one Widget on or off. The core decides what may be listed and saved (`widget-list-edit.ts`).
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { WidgetMetricChoice } from "@ziffr/core/widget-list-edit";
import { makeWidgetMetric } from "@/app/picker-metric-actions";
import { loadWidgetMetrics, saveWidgetMetrics } from "@/app/dashboards/widget-metrics-actions";
import { isActionError as failed } from "@/lib/action-error";
import { askReveal } from "./reveal-confirm";
import { SlideOverWindow } from "./slide-over-window";
import { SlotFills } from "./slot-fills";
import { useMayMakeMetric } from "./use-made-metrics";
import { Button } from "./ui/button";

/** What the limits say beside the question: "one or more", "3 to 12". */
function limitWords(min: number, max: number, offered: number): string {
  if (min <= 1) return max < offered ? `at most ${max}` : "one or more";
  return `${min} to ${max}`;
}

function Choose({ widgetId, onDone }: { widgetId: number; onDone: () => void }) {
  const [choice, setChoice] = useState<WidgetMetricChoice | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [ticked, setTicked] = useState<number[]>([]);
  const [busy, start] = useTransition();
  const router = useRouter();
  const mayMake = useMayMakeMetric();
  const latest = useRef(ticked);
  latest.current = ticked;
  useEffect(() => {
    loadWidgetMetrics(widgetId).then((r) => {
      if (failed(r)) setRefused(r.error);
      else { setChoice(r); setTicked(r.ticked); }
    });
  }, [widgetId]);
  if (refused) return <p className="text-sm text-muted-foreground" role="status">{refused}</p>;
  if (!choice) return <p className="text-sm text-muted-foreground">Loading…</p>;
  const { min, max, metrics } = choice;
  const save = () => start(async () => {
    let r = await saveWidgetMetrics(widgetId, ticked);
    if (r && "reveal" in r) {
      if (!(await askReveal(r.reveal))) return;
      r = await saveWidgetMetrics(widgetId, ticked, true, r.reveal.count);
    }
    if (failed(r)) toast.error(r.error);
    else if (r && "reveal" in r) toast.error("Nothing was changed because more people would now see it. Try again.");
    else { router.refresh(); onDone(); }
  });
  return (
    <div className="min-w-0 space-y-3">
      <SlotFills slots={[{ label: choice.question, multiple: true, note: limitWords(min, max, metrics.length) }]} metrics={metrics} fills={[ticked]} onChange={(f) => setTicked(f[0])}
        newMetric={mayMake && !choice.ratings ? {
          create: (name) => makeWidgetMetric(widgetId, name),
          onCreated: (m) => {
            // The list is asked of the core again: it says whether this widget can take the new Metric.
            const next = (m as unknown as { choice: WidgetMetricChoice }).choice;
            setChoice(next);
            if (next.metrics.some((x) => x.id === m.id) && latest.current.length < next.max) setTicked([...latest.current, m.id]);
            else toast.info(`“${m.name}” is created, but this widget cannot take it now.`);
            return true;
          },
        } : undefined} />
      <p className="text-xs text-muted-foreground">{choice.ratings ? "Changes this widget only." : "Changes this widget only. To offer more Metrics here, add them to the dashboard\u2019s Metric set."}</p>
      <div className="flex justify-end gap-2">
        <Button variant="outline" className="max-md:min-h-11" onClick={onDone}>Cancel</Button>
        <Button className="max-md:min-h-11" disabled={busy || ticked.length < min || ticked.length > max} onClick={save}>Save</Button>
      </div>
    </div>
  );
}

/** The window of "Metrics…" for one Widget. */
export function WidgetMetricsPanel({ widgetId, title, onClose }: { widgetId: number; title: string; onClose: () => void }) {
  return (
    <SlideOverWindow title="Metrics" description={title} onClose={onClose}>
      <Choose widgetId={widgetId} onDone={onClose} />
    </SlideOverWindow>
  );
}
