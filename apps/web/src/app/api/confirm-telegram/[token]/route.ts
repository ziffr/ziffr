// /api/confirm-telegram/{token} (spec 0016; GLOSSARY: Contact, Connection): the link in the email Ziffr sends to the address it
// keeps for a Contact who started connecting Telegram on their personal form. The page asks for the four digits the Ziffr
// bot sent to the Contact's chat; what it does and shows is in connect-confirm-page.
import { confirmTelegram, telegramConfirmView } from "@ziffr/core/telegram-confirm";
import { connectConfirmPage } from "@/lib/connect-confirm-page";

const confirmation = connectConfirmPage({
  name: "Telegram", account: "Telegram account", sender: "bot", stop: "send /stop to the Ziffr bot from that account",
  view: telegramConfirmView, confirm: confirmTelegram,
});

/** The page that says what will happen and asks for the number. */
export const GET = confirmation.GET;
/** Connects it, with the right number: from the page's form only. */
export const POST = confirmation.POST;
