// The Tips (GLOSSARY: Tip; spec 0091): the fixed list, in the order they are chosen, with their words, the rhythm and how
// the Installation Admin's switch is read.
// Pure. Content is code: a new Tip comes with a release, added at the end. The words are the same for everyone and name
// no Metric, value, Workspace or person; each link is a screen that asks for sign-in as usual.

/** The Installation Admin's switch as the settings in effect give it: off unless it says "true" (spec 0091). */
export const tipsSwitchedOn = (settings: Record<string, string | undefined>): boolean => settings.ZIFFR_TIPS?.trim().toLowerCase() === "true";

/** A Tip's id, as stored with what a person was sent. Never reuse or rename one. */
export type TipId = "reply" | "chat-app" | "stand-in" | "alert" | "spreadsheet" | "snapshot" | "deck" | "assistant";

/** One Tip: a heading, a few sentences, one button and the screen it opens. */
export type Tip = { id: TipId; heading: string; text: string; button: string; path: string;
  /** A moving picture this Ziffr serves (a path below its address), with its words for those who do not see it. */
  picture?: { path: string; alt: string };
  /** A longer film, linked and never embedded. */
  film?: string };

/** A Tip's moving picture: a file of the web app (apps/web/public/tips), the same for everyone, so its address says
 * nothing about who opens it. It loads without sign-in (middleware.ts). */
const picture = (id: TipId, alt: string) => ({ path: `/tips/${id}.gif`, alt });

/** The Tips in their fixed order. */
export const TIPS: readonly Tip[] = [
  {
    id: "reply", heading: "Just reply with the number", button: "See how you are asked", path: "/settings/deliveries",
    text: "When Ziffr asks you for a number, you can answer the message itself. Type the number and send it: there is nothing to open and nothing to sign in to.",
    picture: picture("reply", "An email from Ziffr asks for this week's number of orders and says to reply with it. After the reply 158, a second email says it is recorded."),
  },
  {
    id: "chat-app", heading: "Send your numbers from your chat app", button: "Connect your chat app", path: "/settings/deliveries",
    text: "Ziffr can ask you where you already chat with your team. Connect your own account once, then answer there in a few seconds.",
    picture: picture("chat-app", "On Your channels, Connect is pressed beside Telegram, then Connect Telegram. An Open Telegram button appears, with the words to tap Start."),
  },
  {
    id: "stand-in", heading: "Going on holiday? Name a Stand-in", button: "Open your Metrics", path: "/metrics",
    text: "A Stand-in is asked in someone's place while they are away. For a Metric you own, choose one on its page, and the number keeps coming in.",
    picture: picture("stand-in", "In a Metric's settings, under Stand-ins, the choice for Ben changes from Nobody to Tom Eriksen."),
  },
  {
    id: "alert", heading: "Let Ziffr tell you when a number matters", button: "Pick a Metric", path: "/metrics",
    text: "Set an Alert on a Metric and Ziffr sends you a message when it crosses the line you chose. You need not keep checking.",
    picture: picture("alert", "An Alert is set to tell you when a Metric reaches 12,000. Ziffr then confirms that the Alert is set."),
  },
  {
    id: "spreadsheet", heading: "Drop a spreadsheet in", button: "Add your values", path: "/paste-values",
    text: "Have your numbers in a spreadsheet already? Drop the file in or paste the cells. You see what will be recorded before anything is saved.",
    picture: picture("spreadsheet", "Three values read from a spreadsheet file are listed for checking. Record 3 values is pressed, and they appear in the list of Metrics."),
  },
  {
    id: "snapshot", heading: "Keep a dashboard as it looked", button: "Open your dashboards", path: "/dashboards",
    text: "A Snapshot keeps a dashboard as it stood for a week, a month or a quarter. Later changes leave it alone, and you can add your own words to it.",
    picture: picture("snapshot", "Take Snapshot is pressed with November 2026 chosen. The dashboard then shows as a draft Snapshot with November's numbers."),
  },
  {
    id: "deck", heading: "Let Ziffr make the deck", button: "Open decks", path: "/decks",
    text: "Ziffr can build slides from your numbers for your next meeting. Start from a dashboard or a template, then change what you like.",
    picture: picture("deck", "On a dashboard, Make a deck is pressed, then Make deck. Ziffr opens the new deck with its slides."),
  },
  {
    id: "assistant", heading: "Ask your assistant about your numbers", button: "Connect an assistant", path: "/settings/assistants",
    text: "Connect Claude or another assistant to Ziffr and ask about your numbers in plain words. It sees no more than you do, and you can disconnect it at any time.",
    picture: picture("assistant", "The Assistants settings show how to connect Claude: the address of your Ziffr, to add there as a custom connector, is marked."),
  },
];

/** How many Tips the first round holds: one added later is "new" and comes at the slowest rhythm. */
export const FIRST_ROUND = 8;

const DAY_MS = 86_400_000;

/** The earliest moment the next Tip may go: the day after the yes for the first, then 3 days apart up to the fifth, 7
 * days apart up to the eighth, and 14 days apart after the first eight or for a Tip added later. Never sooner than a day
 * after the latest yes. */
export function tipDueAt(i: { yesAt: Date; lastSentAt: Date | null; sent: number; later?: boolean }): Date {
  const afterYes = i.yesAt.getTime() + DAY_MS;
  if (!i.lastSentAt) return new Date(afterYes);
  const days = i.later || i.sent >= FIRST_ROUND ? 14 : i.sent < 5 ? 3 : 7;
  return new Date(Math.max(afterYes, i.lastSentAt.getTime() + days * DAY_MS));
}
