"use server";
// The Setup Reminder (GLOSSARY: Setup Reminder): thin calls into the core (@ziffr/core/onboarding-reminders). Each answer
// is about the signed-in person alone; there is no person to pass.
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import { refuseInDemo } from "@ziffr/core/demo";
import * as reminders from "@ziffr/core/onboarding-reminders";

/** The reminder was shown in the app: counts it (at most three in all). */
export async function setupReminderShown() {
  return attempt(async () => { await reminders.noteReminderShown(await currentActor()); });
}

/** "Don't remind me": no more reminders, in the app or by email. */
export async function stopSetupReminders() {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor);
    await reminders.stopSetupReminders(actor);
  });
}
