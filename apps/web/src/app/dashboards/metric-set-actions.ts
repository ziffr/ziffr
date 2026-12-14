"use server";
// The Metric Set of a Dashboard from the browser (GLOSSARY: Metric Set; issue #2845). Everything goes through the core,
// which takes the acting person, lets only the Dashboard's owner and Editors in and returns only what they may see.

import { revalidatePath } from "next/cache";
import { refuseInDemo } from "@ziffr/core/demo";
import * as sets from "@ziffr/core/dashboard-metric-set";
import { RevealNeedsConfirm, revealAsk, type RevealAsk } from "@ziffr/core/reveal-consent";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import type { ActionError } from "@/lib/action-error";

/** The Dashboard's Metric Set as this editor may see it. */
export async function loadMetricSet(dashboardId: number): Promise<sets.MetricSet | ActionError> {
  return attempt(async () => sets.metricSet(await currentActor(), Number(dashboardId)));
}

/** Writes the Metric Set and answers it as it is now. */
export async function saveMetricSet(dashboardId: number, metricIds: number[]): Promise<sets.MetricSet | ActionError> {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "dashboards/metric-set-actions:saveMetricSet");
    await sets.saveMetricSet(actor, Number(dashboardId), metricIds);
    return sets.metricSet(actor, Number(dashboardId));
  });
}

/** How many widgets "Add to every widget" would change. */
export async function countForEveryWidget(dashboardId: number, metricId: number): Promise<number | ActionError> {
  return attempt(async () => sets.previewAddToEvery(await currentActor(), Number(dashboardId), Number(metricId)));
}

/** Adds the Metric to every widget of many Metrics; asks first (`reveal`) when someone would newly see it. */
export async function addMetricToEveryWidget(dashboardId: number, metricId: number, confirmReveal?: boolean, expectedCount?: number): Promise<number | { reveal: RevealAsk } | ActionError> {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "dashboards/metric-set-actions:addMetricToEveryWidget");
    try {
      const changed = await sets.addToEveryWidget(actor, Number(dashboardId), Number(metricId), { confirmReveal: confirmReveal === true, ...(confirmReveal === true && Number.isSafeInteger(expectedCount) ? { expectedCount } : {}) });
      revalidatePath("/", "layout");
      return changed;
    } catch (e) {
      if (e instanceof RevealNeedsConfirm) return { reveal: await revealAsk(actor, e) };
      throw e;
    }
  });
}
