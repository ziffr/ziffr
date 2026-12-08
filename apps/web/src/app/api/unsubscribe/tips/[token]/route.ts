// /api/unsubscribe/tips/{token} (spec 0091, ticket #2191; GLOSSARY: Tip): the stop link of a Tip (RFC 8058). A mail
// client's one-click POST, or the button on the page a GET shows, switches Tips off for the person the signed token
// names, and nothing else. A GET alone changes nothing, so a link scanner opening it stops nothing. The page names no
// person, Workspace or Metric. Every failure looks the same.
import { stopTipsByToken, tipsStopTokenValid } from "@ziffr/core/tips-stop";
import { unsubscribePage as page } from "@/lib/unsubscribe-page";

type Ctx = { params: Promise<{ token: string }> };

const unknown = () => page("Link not known", "<p>This link does not work. You can switch tips off under Emails in your Ziffr settings.</p>", 404);

/** The page that asks before stopping. */
export async function GET(_req: Request, ctx: Ctx) {
  const { token } = await ctx.params;
  if (!tipsStopTokenValid(token)) return unknown();
  return page("Stop the tips?", `<p>You will get no more tips from Ziffr. You are still asked for your numbers as before.</p><form method="post"><button type="submit">Stop the tips</button></form>`, 200, { preferences: true });
}

/** Stops them: from the page's button, or a mail client's one-click unsubscribe. */
export async function POST(_req: Request, ctx: Ctx) {
  const { token } = await ctx.params;
  if (!(await stopTipsByToken(token))) return unknown();
  return page("Tips stopped", "<p>You will get no more tips. You are still asked for your numbers as before. If you change your mind, switch them on again under Emails in your Ziffr settings.</p>", 200, { preferences: true });
}
