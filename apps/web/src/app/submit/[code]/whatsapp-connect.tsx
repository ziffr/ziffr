"use client";
// WhatsApp on a personal form page (spec 0075, ticket 3): the Contact whose form it is connects their own WhatsApp with a
// one-time link, and confirms it from an email Ziffr sends to the address it keeps for them. A phone number the Workspace
// typed in sends nothing by itself. Where no such email can go, the page says why and who can help instead of offering it.
// A form cannot disconnect: STOP ALL in WhatsApp does.
import { whatsappFormLinkStart } from "@/app/connector-actions";
import { ChatConnect } from "./chat-connect";

const WORDS = {
  name: "WhatsApp",
  linked: "Requests for numbers reach you in WhatsApp. To stop them, send STOP ALL in that chat.",
  open: "Open WhatsApp",
  afterOpen: (minutes: number) => `and send the message as it is within ${minutes} minutes. Then confirm in the email Ziffr sends you, with the number WhatsApp shows.`,
  offer: "Get these requests in WhatsApp, and answer them there. You confirm it by email.",
};

/** Connect WhatsApp for the person whose form `code` is; `help` says why this form cannot start a connection. */
export function WhatsAppConnect({ code, linked, help }: { code: string; linked: boolean; help: string | null }) {
  return <ChatConnect code={code} linked={linked} help={help} words={WORDS} start={whatsappFormLinkStart} />;
}
