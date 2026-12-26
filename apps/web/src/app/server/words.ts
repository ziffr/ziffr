// Server Section (GLOSSARY: Server Section): the screen's words. The console answers with keys only.
import type { ServerNotice, ServerView } from "@ziffr/core/server-section";

/** The name of each view, in the order they are offered. */
export const VIEW_NAMES: Record<ServerView, string> = { status: "Status", connect: "Connect", logs: "Logs", backups: "Backups", settings: "Updates and export", access: "Access" };

/** What happened, after an action or a saved login. */
export const NOTICES: Record<ServerNotice, string> = {
  saved: "Saved.",
  saved_ok: "Saved and tested: the system accepts the login.",
  saved_refused: "Saved, but the test was refused. Check the key and its rights, then replace it.",
  saved_untested: "Saved. This system cannot be tested from here; the next run of the automation shows it.",
  code_wrong: "That code is not right, or was already used. Nothing was saved.",
  no_page_account: "Replacing a login needs a code from your account on the server page, and you have none yet. Ask for a set-password link there, then try again.",
  bad_field: "Not accepted. Check what you pasted.",
  expired: "The form was open too long, or was sent twice. Nothing was saved: enter it again.",
  failed: "That did not work. Try again, or ask your consultant.",
  slow_down: "Too many tries. Wait a while, then try again.",
  restarted: "n8n was restarted.",
  requested: "Your request has reached the operator. They will be in touch.",
  backup_started: "The backup has started. It shows up here in a few minutes.",
  window_saved: "Saved.",
};

/** Where an entry of the history was done. */
export const VIA_NAMES = { ziffr: "through Ziffr", page: "on the server page" } as const;

/** The update windows. */
export const WINDOW_NAMES: Record<string, string> = { night: "Every night, around 02:30", early: "Every morning, around 05:00", late: "Every evening, around 22:00", weekend: "Weekends only, around 02:30" };
