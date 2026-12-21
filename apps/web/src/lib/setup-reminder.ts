// The Setup Reminder for the layout (GLOSSARY: Setup Reminder): the core's answer, or none where the page is already busy
// with something else (the demo, a Practice Workspace, an ended trial, a feedback ask, First Steps). A failure shows nothing.
import { setupReminderFor, type SetupReminder } from "@ziffr/core/onboarding-reminders";
import type { Actor } from "@ziffr/core/actor";

/** The reminder to show on this page, or null when `quiet` or when there is none. */
export async function reminderUnlessBusy(actor: Actor, o: { quiet: boolean }): Promise<SetupReminder | null> {
  return o.quiet ? null : setupReminderFor(actor).catch(() => null);
}
