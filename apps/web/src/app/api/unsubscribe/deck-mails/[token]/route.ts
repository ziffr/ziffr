// /api/unsubscribe/deck-mails/{token} (ticket #2934): the "Do not send me decks from Ziffr" link of a Deck Mail (RFC 8058).
// A mail client's one-click POST, or the button on the page a GET shows, stops Deck Mails to that address from everybody on
// this Ziffr. A GET alone changes nothing, so a link scanner stops nothing. The page names no address, person or Workspace.
import { deckMailStopTokenValid, stopDeckMailsByToken } from "@ziffr/core/deck-mails";
import { unsubscribePage as page } from "@/lib/unsubscribe-page";

type Ctx = { params: Promise<{ token: string }> };

const unknown = () => page("Link not known", "<p>This link does not work. It may have been sent by an older version of Ziffr.</p>", 404);

/** The page that asks before stopping. */
export async function GET(_req: Request, ctx: Ctx) {
  const { token } = await ctx.params;
  if (!deckMailStopTokenValid(token)) return unknown();
  return page("Stop decks to this address?", `<p>Nobody will be able to mail a deck to this email address from this Ziffr any more.</p><form method="post"><button type="submit">Do not send me decks</button></form>`);
}

/** Stops it: from the page's button, or a mail client's one-click unsubscribe. */
export async function POST(_req: Request, ctx: Ctx) {
  const { token } = await ctx.params;
  if (!(await stopDeckMailsByToken(token))) return unknown();
  return page("Stopped", "<p>This address gets no more decks from this Ziffr. If you want one later, ask the person to send it from their own mail.</p>");
}
