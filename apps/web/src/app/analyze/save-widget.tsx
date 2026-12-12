"use client";
// Save as widget (GLOSSARY: Widget, Pool; ticket #988): keeps an analysis that already has a widget of its own in the person's My Widgets,
// the existing way, so it can be placed on any dashboard. Only offered where a widget exists (the forecast and the correlation).
import { useTransition } from "react";
import { toast } from "sonner";
import { BookmarkPlus } from "lucide-react";
import { saveToPool } from "@/app/canvas-actions";
import { told } from "@/lib/action-toast";
import type { PinnableWidget } from "@ziffr/core/analysis-picker";
import { TEMPLATES } from "@/views/templates";
import { Button } from "@/components/ui/button";

/** A button that saves the widget for these Metrics under a name the person confirms. */
export function SaveWidget({ template, metricIds, showTarget, name }: { template: "forecast" | "correlation"; metricIds: number[]; showTarget: boolean; name: string }) {
  const [pending, start] = useTransition();
  const save = () => {
    const chosen = window.prompt("Save to your widgets as:", name);
    if (!chosen) return;
    start(async () => {
      const settings = { ...TEMPLATES[template].settings, ...(showTarget ? { showTarget: true } : {}) };
      if (!told(await saveToPool({ type: "spec", template, metricIds, settings }, chosen), "Not saved")) toast.success("Saved to My Widgets", { description: "Add it to any dashboard with Add widget." });
    });
  };
  return <Button type="button" variant="outline" disabled={pending} onClick={save}><BookmarkPlus aria-hidden /> Save as widget</Button>;
}

/** Keeps a result's widget (its picks and settings, never the result) in the person's My Widgets under a name, and says so. */
export async function keepAsWidget(widget: PinnableWidget, name: string): Promise<void> {
  const settings = { ...TEMPLATES[widget.template].settings, ...(widget.showTarget ? { showTarget: true } : {}), ...(widget.analysis ? { analysis: widget.analysis } : {}) };
  const res = await saveToPool({ type: "spec", template: widget.template, metricIds: widget.metricIds, settings }, name);
  if (!told(res, "Not saved")) toast.success("Saved to My Widgets", { description: "Add it to any dashboard with Add widget." });
}
