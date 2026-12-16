"use client";
// The Metric Set of a Dashboard in the side panel (GLOSSARY: Metric Set; issue #2845): the list new widgets of many
// Metrics start from, and "Add to every widget". It shows only what the core sent this editor.
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ListChecks } from "lucide-react";
import type { MenuEntry } from "@/components/object-toolbar";
import type { MetricSet } from "@ziffr/core/dashboard-metric-set";
import { pickable } from "@ziffr/core/metric-row";
import type { CanvasData } from "@ziffr/core/types";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { askReveal } from "@/components/reveal-confirm";
import { SlideOverWindow } from "@/components/slide-over-window";
import type { ActionError } from "@/lib/action-error";
import { addMetricToEveryWidget, countForEveryWidget, loadMetricSet, saveMetricSet } from "./metric-set-actions";

const failed = (r: unknown): r is ActionError => !!r && typeof r === "object" && "error" in r;

/** The dashboard menu's "Metric set" entry and the window it opens: for whoever may change the dashboard, and not in the demo. */
export function useMetricSet(dashboard: { id: number } | null | undefined, mayChange: boolean, demo: unknown, data: CanvasData): { entries: MenuEntry[]; window: React.ReactNode } {
  const [openFor, setOpenFor] = useState<number | null>(null);
  const dashboardId = dashboard?.id;
  if (!mayChange || demo || dashboardId === undefined) return { entries: [], window: null };
  return {
    entries: [{ label: "Metric set", icon: <ListChecks aria-hidden />, onSelect: () => setTimeout(() => setOpenFor(dashboardId), 0) }],
    window: openFor === dashboardId && (
      <SlideOverWindow key={dashboardId} title="Metric set" description="New widgets that show several Metrics start with these. Widgets already here keep their own list." onClose={() => setOpenFor(null)}>
        <MetricSetForm dashboardId={dashboardId} data={data} />
      </SlideOverWindow>
    ),
  };
}

/** The set's list and its two actions. Holds its own state, as the panel reads its content once. */
function MetricSetForm({ dashboardId, data }: { dashboardId: number; data: CanvasData }) {
  const [set, setSet] = useState<MetricSet | null>(null);
  const [asked, setAsked] = useState<{ id: number; widgets: number } | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  useEffect(() => {
    loadMetricSet(dashboardId).then((r) => (failed(r) ? toast.error(r.error) : setSet(r)));
  }, [dashboardId]);
  if (!set) return <p className="text-sm text-muted-foreground">Loading…</p>;

  const ids = set.metrics.map((m) => m.id);
  const save = (next: number[]) => start(async () => {
    const r = await saveMetricSet(dashboardId, next);
    if (failed(r)) toast.error(r.error);
    else setSet(r);
    setAsked(null);
  });
  const count = (id: number) => start(async () => {
    const r = await countForEveryWidget(dashboardId, id);
    if (failed(r)) toast.error(r.error);
    else setAsked({ id, widgets: r });
  });
  const addEverywhere = (id: number) => start(async () => {
    let r = await addMetricToEveryWidget(dashboardId, id);
    if (r && typeof r === "object" && "reveal" in r) {
      if (!(await askReveal(r.reveal))) return;
      r = await addMetricToEveryWidget(dashboardId, id, true, r.reveal.count);
    }
    if (failed(r)) toast.error(r.error);
    else if (typeof r === "number") {
      toast.success(r === 1 ? "Added to 1 widget" : `Added to ${r} widgets`);
      router.refresh();
    } else toast.error("Nothing was added because more people would now see it. Try again.");
    setAsked(null);
  });
  const free = (id: number) => !ids.includes(id);

  return (
    <div className="min-w-0 space-y-3">
      {set.metrics.length === 0 ? (
        <p className="text-sm text-muted-foreground">No Metrics yet. Add the ones this dashboard is about.</p>
      ) : (
        <ul className="divide-y divide-border">
          {set.metrics.map((m) => (
            <li key={m.id} className="space-y-1 py-2">
              <p className="break-words text-sm font-medium">{m.name}</p>
              {m.calculated && <p className="text-xs text-muted-foreground">Looks like a total of others here, so a ranking leaves it out.</p>}
              {asked?.id === m.id ? (
                asked.widgets === 0 ? (
                  <p className="text-sm text-muted-foreground" role="status">No widget on this dashboard can take it, or each has it already.</p>
                ) : (
                  <div className="flex flex-wrap items-center gap-2" role="status">
                    <p className="w-full text-sm">{asked.widgets === 1 ? "1 widget gets this Metric." : `${asked.widgets} widgets get this Metric.`}</p>
                    <Button className="max-md:min-h-11" disabled={busy} onClick={() => addEverywhere(m.id)}>Add it</Button>
                    <Button variant="outline" className="max-md:min-h-11" onClick={() => setAsked(null)}>Cancel</Button>
                  </div>
                )
              ) : null}
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" className="max-md:min-h-11" disabled={busy} onClick={() => count(m.id)}>Add to every widget</Button>
                <Button variant="ghost" size="sm" className="max-md:min-h-11" disabled={busy} aria-label={`Remove ${m.name} from the set`} onClick={() => save(ids.filter((i) => i !== m.id))}>Remove</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <NativeSelect className="w-full max-md:[&_select]:h-11" aria-label="Add a Metric to the set" value="" disabled={busy} onChange={(e) => e.target.value && save([...ids, Number(e.target.value)])}>
        <option value="">Add a Metric…</option>
        {pickable(data.metrics).filter((m) => free(m.id)).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
      </NativeSelect>
    </div>
  );
}
