"use server";
// Consolidating a period's readings by hand (GLOSSARY: Raw Record, Period Figure; spec 0110, ticket 5): the page asks the core, which
// checks who may, that the readings are the ones previewed, and writes the Audit Log. Nothing is sent to anyone.
import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import { consolidatePeriod } from "@ziffr/core/consolidate-period";
import { Refused } from "@ziffr/core/actor";

/** The person confirms the preview they were shown; a refusal comes back in words, never a thrown error. */
export async function consolidateReadings(metricId: number, period: string, token: string): Promise<{ readings: number } | { error: string }> {
  return attempt(async () => {
    const r = await consolidatePeriod(await currentActor(), Number(metricId), String(period), String(token));
    if (!r.ok) throw new Refused(r.why);
    revalidatePath("/", "layout");
    return { readings: r.readings };
  });
}
