// /api/unsubscribe/setup-reminders/{token} (GLOSSARY: Setup Reminder): the stop link of a reminder email (RFC 8058). A mail
// client's one-click POST, or the button on the page a GET shows, stops the reminders for the person the signed token
// names, and nothing else. A GET alone changes nothing, so a link scanner opening it stops nothing. The page names no
// person or Workspace. Every failure looks the same.
import { setupReminderStopTokenValid, stopSetupRemindersByToken } from "@ziffr/core/onboarding-reminders";
import { unsubscribePage as page } from "@/lib/unsubscribe-page";

type Ctx = { params: Promise<{ token: string }> };

const unknown = () => page("Link not known", "<p>This link does not work. You can stop the reminders with Don't remind me on your Home page.</p>", 404);

/** The page that asks before stopping. */
export async function GET(_req: Request, ctx: Ctx) {
  const { token } = await ctx.params;
  if (!setupReminderStopTokenValid(token)) return unknown();
  return page("Stop the reminders?", `<p>You will get no more reminders to finish setting up Ziffr, by email or in the app.</p><form method="post"><button type="submit">Stop the reminders</button></form>`, 200, { preferences: true });
}

/** Stops them: from the page's button, or a mail client's one-click unsubscribe. */
export async function POST(_req: Request, ctx: Ctx) {
  const { token } = await ctx.params;
  // Any trouble looks like a link that does not work: never a server error page.
  const stopped = await stopSetupRemindersByToken(token).catch(() => false);
  if (!stopped) return unknown();
  return page("Reminders stopped", "<p>You will get no more reminders to finish setting up Ziffr. You can still finish the steps whenever you like.</p>", 200, { preferences: true });
}
