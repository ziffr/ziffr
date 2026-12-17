"use client";
// Keep as widget (GLOSSARY: Widget, Pool; ticket #988): keeps an analysis that already has a widget of its own in the person's My Widgets,
// the existing way, so it can be placed on any dashboard. Only offered where a widget exists (the forecast and the correlation).
import { toast } from "sonner";
import { saveToPool } from "@/app/canvas-actions";
import { told } from "@/lib/action-toast";
import type { PinnableWidget } from "@ziffr/core/analysis-picker";
import { TEMPLATES } from "@/views/templates";

/** Keeps a result's widget (its picks and settings, never the result) in the person's My Widgets under a name, and says so. */
export async function keepAsWidget(widget: PinnableWidget, name: string): Promise<void> {
  const settings = { ...TEMPLATES[widget.template].settings, ...(widget.showTarget ? { showTarget: true } : {}), ...(widget.analysis ? { analysis: widget.analysis } : {}) };
  const res = await saveToPool({ type: "spec", template: widget.template, metricIds: widget.metricIds, settings }, name);
  if (!told(res, "Not saved")) toast.success("Saved to My Widgets", { description: "Add it to any dashboard with Add widget." });
}
