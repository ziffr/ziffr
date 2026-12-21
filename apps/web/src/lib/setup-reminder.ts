// The Setup Reminder for the layout (GLOSSARY: Setup Reminder): the core's answer, or none where the page is already busy
// with something else (the demo, a Practice Workspace, an ended trial, a feedback ask, First Steps). A failure shows nothing.
import { setupReminderFor, type SetupReminder } from "@ziffr/core/onboarding-reminders";
import type { Actor } from "@ziffr/core/actor";

/** The reminder to show on this page: none while `busy` (demo, practice, trial, feedback ask, First Steps, Use this pack) says so. */
export async function reminderUnlessBusy(actor: Actor, busy: [unknown, unknown, { ended?: boolean } | null | undefined, unknown, unknown, unknown]): Promise<SetupReminder | null> {
  const [demo, practice, trial, ...others] = busy;
  return demo || practice || trial?.ended || others.some(Boolean) ? null : setupReminderFor(actor).catch(() => null);
}
