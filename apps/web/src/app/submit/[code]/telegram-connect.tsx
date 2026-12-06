"use client";
// Telegram on a personal form page (spec 0016, ticket #25): the Contact whose form it is connects their own Telegram
// with a one-time link, and confirms it from an email Ziffr sends to the address it keeps for them. Where no such email
// can go, the page says why and who can help instead of offering it. A form cannot disconnect: /stop in Telegram does.
import { telegramFormLinkStart } from "@/app/connector-actions";
import { ChatConnect } from "./chat-connect";

const WORDS = {
  name: "Telegram",
  linked: "Requests for numbers reach you in Telegram. To stop them, send /stop to the bot there.",
  open: "Open Telegram",
  afterOpen: (minutes: number) => `and tap Start within ${minutes} minutes. Then confirm in the email Ziffr sends you, with the number the bot shows.`,
  offer: "Get these requests in Telegram, and answer them there. You confirm it by email.",
};

/** Connect Telegram for the person whose form `code` is; `help` says why this form cannot start a connection. */
export function TelegramConnect({ code, linked, help }: { code: string; linked: boolean; help: string | null }) {
  return <ChatConnect code={code} linked={linked} help={help} words={WORDS} start={telegramFormLinkStart} />;
}
