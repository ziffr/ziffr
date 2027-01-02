"use server";
// The Upload Reminder's server actions (GLOSSARY: Upload Reminder). Thin calls into the core, which checks the person,
// that the Places are their own and the shape of what the browser sends, and refuses the change in the Demo.
import { revalidatePath } from "next/cache";
import { setUploadReminder, uploadReminderNext } from "@ziffr/core/upload-reminders";
import { attempt } from "@/lib/action-result";
import { currentActor } from "@/lib/viewer";

/** When the reminder for these Metrics would go next. Changes nothing. */
export async function reminderNextAction(metricIds: number[]) {
  return attempt(async () => uploadReminderNext(await currentActor(), metricIds));
}

/** Switches the reminder on or off and answers with what stands now. */
export async function setReminderAction(metricIds: number[], on: boolean) {
  return attempt(async () => {
    const actor = await currentActor();
    await setUploadReminder(actor, metricIds, on);
    revalidatePath("/metrics", "layout");
    return uploadReminderNext(actor, metricIds);
  });
}
