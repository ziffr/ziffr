// /api/confirm-teams/{token} (spec 0076, with the rules of spec 0016; GLOSSARY: Contact, Connection): the link in the
// email Ziffr sends to the address it keeps for a Contact whose code from their personal form reached the bot. The page
// asks for the four digits the Ziffr app sent to that Teams chat; what it does and shows is in connect-confirm-page.
import { confirmTeams, teamsConfirmView } from "@ziffr/core/teams-confirm";
import { connectConfirmPage } from "@/lib/connect-confirm-page";

const confirmation = connectConfirmPage({
  name: "Teams", account: "Microsoft Teams account", sender: "app", stop: "remove the Ziffr app in Teams from that account",
  view: teamsConfirmView, confirm: confirmTeams,
});

/** The page that says what will happen and asks for the number. */
export const GET = confirmation.GET;
/** Connects it, with the right number: from the page's form only. */
export const POST = confirmation.POST;
