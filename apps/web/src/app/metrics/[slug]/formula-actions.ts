"use server";
// The server action for "Edit formula" on a Derived Metric (GLOSSARY: Derived Metric). A thin call into the core, which
// checks who may change it, every input and what the Demo allows.
import { revalidatePath } from "next/cache";
import { refuseInDemo } from "@ziffr/core/demo";
import { setMetricFormula } from "@ziffr/core/derived-metrics";
import { attempt } from "@/lib/action-result";
import { currentActor } from "@/lib/viewer";

/** Changes the formula of a Derived Metric. */
export async function setMetricFormulaAction(metricId: number, formula: string) {
  return attempt(async () => {
    const actor = await currentActor();
    // The demo refuses first, before the core says what is wrong with this Metric or formula.
    refuseInDemo(actor);
    await setMetricFormula(actor, Number(metricId), String(formula ?? ""));
    revalidatePath("/", "layout");
  });
}
