// How the Upload Reminder's next date is said (GLOSSARY: Upload Reminder).
import type { UploadReminderNext } from "@ziffr/core/upload-reminders";

/** The earliest of several, which is what one shared line is about. */
export const firstReminder = (all: UploadReminderNext[]) => [...all].sort((a, b) => a.day.localeCompare(b.day))[0];

/** "Every month, next on 1 February at 8:00 by email". */
export function reminderWords(r: UploadReminderNext): string {
  const date = new Date(`${r.day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
  const way = r.way === null ? null : r.way === "email" ? "email" : r.way === "slack" ? "Slack" : r.way === "teams" ? "Teams" : r.way === "telegram" ? "Telegram" : "WhatsApp";
  return `Every ${r.length}, next on ${date} at ${r.hour}:00 ${way ? `by ${way}` : "(nothing reaches you yet)"}`;
}
