"use client";
// The Offered Metrics of a picker (GLOSSARY: Offered Metric, Offer, Slot; spec 0100 decision 5): a group "From <source Workspace>" beside the
// Workspace's own Metrics, each with a small "Offered" label. The list is asked of the core once, when a picker opens, and is only what
// the core serves to this person as a member who may place it: names, units, periods and ids, no value. A Guest and a person who may not
// edit the Dashboard get nothing (the core answers null), so no heading, no hint and no empty group is drawn for them.
import { useEffect, useState } from "react";
import { offeredPick } from "@/app/canvas-actions";
import { OFFERED_PICK_WORDS, offeredFitRefusal, offeredViewRefusal } from "@ziffr/core/offered-limits";
import { MAX_OFFERED_PER_WIDGET } from "@ziffr/core/offered-limits";
import type { OfferedChoice, OfferedPick } from "@ziffr/core/offered-picker";
import { cn } from "@/lib/utils";

/** The Offered Metrics this person may place, asked once when `on`; null while it is not known or when there are none to offer.
 * `dashboardId` names the Dashboard being edited, so the core also checks edit rights and counts what it holds. */
export function useOfferedPick(dashboardId: number | undefined, on = true): OfferedPick | null {
  const [pick, setPick] = useState<OfferedPick | null>(null);
  useEffect(() => {
    if (!on) return;
    let live = true;
    offeredPick(dashboardId).then((p) => { if (live) setPick(p && p.groups.length ? p : null); }, () => { if (live) setPick(null); });
    return () => { live = false; };
  }, [dashboardId, on]);
  return pick;
}

/** The small "Offered" label beside a name. */
export function OfferedBadge({ className }: { className?: string }) {
  return <span className={cn("shrink-0 rounded-[var(--radius-control)] border border-border px-1.5 py-0.5 text-xs leading-none text-muted-foreground", className)}>Offered</span>;
}

/** Why an Offered Metric cannot be ticked now, or null: the limits first (they are the same for every Metric), then the fit. `taken` is
 * how many offered Metrics this widget already holds, `already` whether this one is among them (then it can always be taken out). */
export function whyNotOffered(o: { pick: OfferedPick; view: string | null; chosen: OfferedChoice[]; taken: number; already: boolean; candidate: OfferedChoice; full?: string }): string | null {
  if (o.already) return null;
  if (o.pick.used + o.taken >= o.pick.limit) return o.full ?? OFFERED_PICK_WORDS.dashboardFull;
  if (o.taken >= MAX_OFFERED_PER_WIDGET) return OFFERED_PICK_WORDS.widgetFull;
  return o.view ? offeredFitRefusal(o.view, o.chosen, o.candidate) : null;
}

/** The words that say a View takes no Offered Metric, or null when it does (or when the View is not known yet). */
export const viewRefusal = (view: string | null): string | null => (view ? offeredViewRefusal(view) : null);
