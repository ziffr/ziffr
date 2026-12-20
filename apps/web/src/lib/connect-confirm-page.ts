// The page of the link a Contact confirms a Teams or Telegram connection with (specs 0076 and 0016; GLOSSARY: Contact,
// Connection), shared by /api/confirm-teams/{token} and /api/confirm-telegram/{token}. A GET only says what confirming
// would do, so a mail scanner opening the link connects nothing; the page asks for the four digits the chat was sent,
// and the Confirm button POSTs them. A link that is unknown, expired, used or out of tries answers the same 404 page.
// The page names the Workspace and the chat account (as the core cleaned it), all of it escaped: what the email that
// holds the link already says, and never the digits.
import { readLimited } from "@/lib/limited-body";
import { escapeHtml, unsubscribePage as page } from "@/lib/unsubscribe-page";

type Ctx = { params: Promise<{ token: string }> };

/** Far more than the form's one short field needs. */
const MAX_FORM_BYTES = 1024;

/** One chat Connection's own words and its two core operations. The words go into the page as they are. */
type ConfirmedConnector = {
  /** The Connection's name. */
  name: "Teams" | "Telegram" | "WhatsApp";
  /** What the account is called where the page says what it connects. */
  account: string;
  /** What in the chat sent the number: "app" or "bot". */
  sender: "app" | "bot" | "number";
  /** How the person stops it again. */
  stop: string;
  /** What confirming would do, or null for a link that does not work. */
  view: (token: string) => Promise<{ workspace: string; account: string } | null>;
  /** Connects with the right number, or null for a link that does not work. */
  confirm: (token: string, number: unknown) => Promise<{ connected: true; workspace: string } | { connected: false; triesLeft: number } | null>;
};

/** The GET and POST of a Connection's confirmation link. */
export function connectConfirmPage({ name, account, sender, stop, view, confirm }: ConfirmedConnector) {
  const unknown = () => page("Link not known", `<p>This link does not work. It may have expired or been used already. To connect ${name}, start again on your personal form.</p>`, 404);

  /** The page that asks for the number, with a line first about the try before when there was one. */
  async function ask(token: string, wrong?: string): Promise<Response> {
    const shown = await view(token);
    if (!shown) return unknown();
    return page(`Connect ${name}?`, [
      wrong ? `<p role="alert"><strong>${escapeHtml(wrong)}</strong></p>` : "",
      `<p>This connects a ${account} to you in the workspace <strong>${escapeHtml(shown.workspace)}</strong> on Ziffr.</p>`,
      `<p>${name} account: <strong>${escapeHtml(shown.account)}</strong></p>`,
      `<p>If you confirm, Ziffr sends that account your messages from this workspace, about every number you are asked for: requests, reminders, questions and replies, which can quote values. Answers from it count as yours. To stop it, ${stop}.</p>`,
      "<p>Confirm only if you started this yourself. If not, close this page: nothing is connected.</p>",
      `<form method="post"><p><label for="number">The four-digit number the Ziffr ${sender === "number" ? "WhatsApp number" : sender} sent to your own ${name} chat</label></p>`,
      `<p><input id="number" name="number" inputmode="numeric" autocomplete="off" maxlength="9" required></p>`,
      "<p>Never type a number someone else gave you.</p>",
      `<button type="submit">Confirm</button></form>`,
    ].join(""));
  }

  return {
    /** The page that says what will happen and asks for the number. */
    GET: async (_req: Request, ctx: Ctx) => ask((await ctx.params).token),
    /** Connects it, with the right number: from the page's form only. */
    POST: async (req: Request, ctx: Ctx) => {
      const { token } = await ctx.params;
      const number = new URLSearchParams((await readLimited(req, MAX_FORM_BYTES)) ?? "").get("number");
      const done = await confirm(token, number);
      if (!done) return unknown();
      if (done.connected) return page(`${name} is connected`, `<p>Ziffr's messages for you in ${escapeHtml(done.workspace)} can now reach that ${name} account. An email to you says so.</p>`);
      if (!done.triesLeft) return page("Not connected", "<p>That number is not the one, and it was the last try: this link no longer works. Nothing is connected. If you started this yourself, start again on your personal form.</p>");
      return ask(token, `That is not the number. Type the four digits your own ${name} chat shows. Tries left: ${done.triesLeft}.`);
    },
  };
}
