"use server";
// "New Metric" inside a picker, from the browser (GLOSSARY: Metric, Slot). The core takes the acting person and checks the
// role, the Workspace Limit and every field; only the new Metric's id and name go back. Not offered in the demo.

import { revalidatePath } from "next/cache";
import { can } from "@ziffr/core/actor";
import { refuseInDemo } from "@ziffr/core/demo";
import * as picker from "@ziffr/core/picker-metric";
import { currentActor } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { attempt } from "@/lib/action-result";
import type { ActionError } from "@/lib/action-error";

/** Whether this person is offered "New Metric" in a picker: not a Guest, and not in the demo. */
export async function mayMakeMetric(): Promise<boolean> {
  return can(await currentActor(), "create") && !(await isDemo());
}

/** Makes a Metric with a name only; nobody is asked for a value. */
export async function makePickerMetric(name: string): Promise<picker.PickerMetric | ActionError> {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "picker-metric-actions:makePickerMetric");
    const made = await picker.createPickerMetric(actor, String(name));
    revalidatePath("/", "layout");
    return made;
  });
}

/** The same from a Widget's "Metrics…": the Metric also joins the Dashboard's Metric Set. */
export async function makeWidgetMetric(widgetId: number, name: string) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor, "picker-metric-actions:makeWidgetMetric");
    const made = await picker.createPickerMetricForWidget(actor, Number(widgetId), String(name));
    revalidatePath("/", "layout");
    return made;
  });
}
