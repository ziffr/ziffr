// /api/confirm-whatsapp/{token} (spec 0075; GLOSSARY: Contact, Connection): the link in the email Ziffr sends to the address it
// keeps for a Contact who started connecting WhatsApp on their personal form. The page asks for the four digits the Ziffr
// WhatsApp number sent to the Contact's chat; what it does and shows is in connect-confirm-page.
import { confirmWhatsApp, whatsAppConfirmView } from "@ziffr/core/whatsapp-people";
import { connectConfirmPage } from "@/lib/connect-confirm-page";

const confirmation = connectConfirmPage({
  name: "WhatsApp", account: "WhatsApp account", sender: "number", stop: "send STOP ALL to the Ziffr WhatsApp number from that account",
  view: whatsAppConfirmView, confirm: confirmWhatsApp,
});

/** The page that says what will happen and asks for the number. */
export const GET = confirmation.GET;
/** Connects it, with the right number: from the page's form only. */
export const POST = confirmation.POST;
