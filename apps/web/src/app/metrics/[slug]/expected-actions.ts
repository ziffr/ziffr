"use server";
// The server actions for Expected By and the Late Notice (GLOSSARY: Expected By, Late Notice). Thin calls into the core,
// which checks the person and the shape of what the browser sends, and refuses the change in the Demo.
import { revalidatePath } from "next/cache";
import { setExpectedDays, setLateTell } from "@ziffr/core/expected-feeds";
import { attempt } from "@/lib/action-result";
import { currentActor } from "@/lib/viewer";

/** Saves how many days after a period ends the Metric's number is expected. */
export async function setExpectedDaysAction(metricId: number, days: number) {
  return attempt(async () => {
    await setExpectedDays(await currentActor(), metricId, days);
    revalidatePath("/metrics", "layout");
  });
}

/** Switches "Tell me if it is late" on or off for the person. */
export async function setLateTellAction(metricId: number, on: boolean) {
  return attempt(async () => {
    await setLateTell(await currentActor(), metricId, on);
    revalidatePath("/metrics", "layout");
  });
}
