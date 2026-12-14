"use server";
// The tick list of a Widget's Metrics from the browser (GLOSSARY: Widget, Metric). The core takes the acting person,
// lets only the Dashboard's owner and Editors in and returns only what they may see.

import { revalidatePath } from "next/cache";
import { RevealNeedsConfirm, revealAsk, type RevealAsk } from "@ziffr/core/reveal-consent";
import * as lists from "@ziffr/core/widget-list-edit";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import { attemptAsVisitor } from "@/lib/demo-write";
import type { ActionError } from "@/lib/action-error";

/** What the person may tick for this Widget. */
export async function loadWidgetMetrics(widgetId: number): Promise<lists.WidgetMetricChoice | ActionError> {
  return attempt(async () => lists.widgetMetricChoice(await currentActor(), Number(widgetId)));
}

/** Saves the ticked Metrics; answers `reveal` when someone would newly see one and no yes was given yet. */
export async function saveWidgetMetrics(widgetId: number, metricIds: number[], confirmReveal?: boolean, expectedCount?: number): Promise<void | { reveal: RevealAsk } | ActionError> {
  return attemptAsVisitor("dashboards/widget-metrics-actions:saveWidgetMetrics", async () => {
    const actor = await currentActor();
    try {
      await lists.setWidgetMetrics(actor, Number(widgetId), metricIds, { confirmReveal: confirmReveal === true, ...(confirmReveal === true && Number.isSafeInteger(expectedCount) ? { expectedCount } : {}) });
    } catch (e) {
      if (e instanceof RevealNeedsConfirm) return { reveal: await revealAsk(actor, e) };
      throw e;
    }
    revalidatePath("/", "layout");
  });
}
