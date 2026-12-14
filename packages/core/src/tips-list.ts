// The Tips (GLOSSARY: Tip; spec 0091): the fixed list, in the order they are chosen, with their words, the rhythm and how
// the Installation Admin's switch is read.
// Pure. Content is code: a new Tip comes with a release, added at the end once the first have gone out (nothing had been sent when the order was last changed; ids never change). The words are the same for everyone and name
// no Metric, value, Workspace or person; each button opens a screen that asks for sign-in as usual, and any other link is a
// public page that is the same for everyone.

/** The Installation Admin's switch as the settings in effect give it: off unless it says "true" (spec 0091). */
export const tipsSwitchedOn = (settings: Record<string, string | undefined>): boolean => settings.ZIFFR_TIPS?.trim().toLowerCase() === "true";

/** Whether people who try Ziffr get Tips without asking: Tips are on and ZIFFR_TIPS_DEFAULT_FOR_TRIALS says "true".
 * Off unless set, so a self-hosted Installation stays opt-in. */
export const tipsByDefaultForTrials = (settings: Record<string, string | undefined>): boolean =>
  tipsSwitchedOn(settings) && settings.ZIFFR_TIPS_DEFAULT_FOR_TRIALS?.trim().toLowerCase() === "true";

/** A Tip's id, as stored with what a person was sent. Never reuse or rename one. */
export type TipId = "pack" | "report" | "reply" | "chat-app" | "your-way" | "spreadsheet" | "colleagues" | "stand-in" | "alert"
  | "history" | "snapshot" | "deck" | "assistant" | "assistant-ideas" | "spreadsheet-link" | "one-message" | "view-link"
  | "who-sees-what" | "approval" | "feeds" | "compare" | "theme";

/** One Tip: a heading, a few sentences, one button and the screen it opens. */
export type Tip = { id: TipId; heading: string; text: string; button: string; path: string;
  /** A moving picture this Ziffr serves (a path below its address), with its words for those who do not see it. */
  picture?: { path: string; alt: string };
  /** A longer film, linked and never embedded. */
  film?: string;
  /** A further link, to a public page and never embedded; it follows the film's. */
  more?: { url: string; label: string } };

/** A Tip's moving picture: a file of the web app (apps/web/public/tips), the same for everyone, so its address says
 * nothing about who opens it. It loads without sign-in (middleware.ts). */
const picture = (id: TipId, alt: string) => ({ path: `/tips/${id}.gif`, alt });

/** A how-to film on Ziffr's YouTube channel: a plain address, the same for everyone. */
const film = (video: string) => `https://www.youtube.com/watch?v=${video}`;

/** The Tips in their fixed order. */
export const TIPS: readonly Tip[] = [
  {
    id: "pack", heading: "Start with a Starter Kit", button: "Find a Starter Kit", path: "/settings/starter-kits",
    text: "A Starter Kit brings ready-made Metrics and dashboards for a job like yours. Add one, keep what fits and drop the rest.",
    film: film("q7w8147Agsc"),
    picture: picture("pack", "Use this Starter Kit is pressed on the Sales Starter Kit. Ziffr then says Sales is set up, with a dashboard and slides to open."),
  },
  {
    id: "reply", heading: "Just reply with the number", button: "See how you are asked", path: "/settings/deliveries",
    text: "When Ziffr asks you for a number, you can answer the message itself. Type the number and send it: there is nothing to open and nothing to sign in to.",
    film: film("KRuiNppYG3E"),
    picture: picture("reply", "An email from Ziffr asks for this week's number of orders and says to reply with it. After the reply 158, a second email says it is recorded."),
  },
  {
    id: "one-message", heading: "Answer several numbers in one message", button: "See how you are asked", path: "/settings/deliveries",
    text: "When several numbers are due together, Ziffr asks for them in one message. Reply with one line for each number, and add a few words under a number to say what is behind it.",
    film: film("eR5dt01idpM"),
    picture: picture("one-message", "In one message listing three numbers, a reply with one line for each is sent. Ziffr then answers that all three are recorded."),
  },
  {
    id: "assistant", heading: "Ask your assistant about your numbers", button: "Connect an assistant", path: "/settings/assistants",
    text: "Connect Claude or another assistant to Ziffr and ask about your numbers in plain words. It sees no more than you do, and you can disconnect it at any time.",
    film: film("WCkFnTuNkNY"),
    picture: picture("assistant", "The Assistants settings show how to connect Claude: the address of your Ziffr, to add there as a custom connector, is marked."),
  },
  {
    id: "chat-app", heading: "Send your numbers from your chat app", button: "Choose your chat app", path: "/settings/deliveries",
    text: "Ziffr can ask you where you already chat with your team. Choose your chat app once, then answer there in a few seconds.",
    film: film("fwEqxitpAyM"),
    picture: picture("chat-app", "On Your channels, Connect is pressed beside Telegram, then Connect Telegram. An Open Telegram button appears, with the words to tap Start."),
  },
  {
    id: "spreadsheet", heading: "Drop a spreadsheet in", button: "Add your values", path: "/paste-values",
    text: "Have your numbers in a spreadsheet already? Drop the file in or paste the cells. You see what will be recorded before anything is saved.",
    film: film("ap238AQxsE0"),
    picture: picture("spreadsheet", "Three values read from a spreadsheet file are listed for checking. Record 3 values is pressed, and they appear in the list of Metrics."),
  },
  {
    id: "colleagues", heading: "Bring your colleagues in", button: "Invite your colleagues", path: "/team",
    text: "Invite the people who know the numbers. Each sees only what their role and your sharing allow.",
    film: film("Y45egJNRD4w"),
    picture: picture("colleagues", "In Members and Groups, Invite is pressed. The invited colleague then shows in the list, with the invitation emailed."),
  },
  {
    id: "report", heading: "Bring your report with you", button: "Import a Starter Kit", path: "/settings/starter-kits",
    text: "Have a monthly report in PowerPoint or PDF? Give it to your AI assistant with our instructions, and it writes a Starter Kit with your Metrics, a dashboard and slides. Check the result before you rely on it.",
    more: { url: "https://docs.ziffr.net/packs-and-themes/powerpoint-to-pack/", label: "Read the instructions" },
    film: film("p9R7xDtNkoo"),
    picture: picture("report", "A Starter Kit file is chosen. Ziffr lists everything the Starter Kit brings before anything is added."),
  },
  {
    id: "view-link", heading: "Share a dashboard without an account", button: "Open your dashboards", path: "/dashboards",
    text: "A View Link shows one dashboard to someone outside your team, such as a board member. They need no account and cannot change anything. You choose until when it works and can stop it at any time.",
    film: film("n0-WarK5CEM"),
    picture: picture("view-link", "On a dashboard, View links is chosen from the menu. A name and an end date are set, and the link is made."),
  },
  {
    id: "who-sees-what", heading: "Decide who sees what", button: "Open Members and Groups", path: "/team",
    text: "A Group is a named set of people. Share a dashboard with a Group, and its people see that dashboard and the Metrics on it, and nothing else.",
    film: film("BD-cxDz7Bm0"),
    picture: picture("who-sees-what", "Share is pressed on a dashboard. The Group Marketing is set to Viewer, and Ziffr says what its people will newly see."),
  },
  {
    id: "stand-in", heading: "Going on holiday? Name a Stand-in", button: "Open your Metrics", path: "/metrics",
    text: "A Stand-in is asked in someone's place while they are away. For a Metric you own, choose one on its page, and the number keeps coming in.",
    film: film("I4TGkFh9-Z0"),
    picture: picture("stand-in", "In a Metric's settings, under Stand-ins, the choice for Ben changes from Nobody to Tom Eriksen."),
  },
  {
    id: "alert", heading: "Let Ziffr tell you when a number matters", button: "Pick a Metric", path: "/metrics",
    text: "Set an Alert on a Metric and Ziffr sends you a message when it crosses the line you chose. You need not keep checking.",
    film: film("rJt8EQdP9ik"),
    picture: picture("alert", "An Alert is set to tell you when a Metric reaches 12,000. Ziffr then confirms that the Alert is set."),
  },
  {
    id: "history", heading: "Ask about a number, right where it is", button: "Pick a Metric", path: "/metrics",
    text: "Every value sent in keeps its history: who sent it and what changed. Ask a question on it, and the answer stays with the number.",
    film: film("NsRHEPsNnQQ"),
    picture: picture("history", "A Metric's history lists each value with who sent it. A question to a colleague then shows beside the number."),
  },
  {
    id: "snapshot", heading: "Keep a dashboard as it looked", button: "Open your dashboards", path: "/dashboards",
    text: "A Snapshot keeps a dashboard as it stood for a week, a month or a quarter. Later changes leave it alone, and you can add your own words to it.",
    film: film("3l_zUe0IgKc"),
    picture: picture("snapshot", "Take Snapshot is pressed with November 2026 chosen. The dashboard then shows as a draft Snapshot with November's numbers."),
  },
  {
    id: "deck", heading: "Let Ziffr make the deck", button: "Open decks", path: "/decks",
    text: "Ziffr can build slides from your numbers for your next meeting. Start from a dashboard or a template, then change what you like.",
    film: film("V1aiWNowLGA"),
    picture: picture("deck", "On a dashboard, Make a deck is pressed, then Make deck. Ziffr opens the new deck with its slides."),
  },
  {
    id: "your-way", heading: "Be asked your way", button: "Choose how you are asked", path: "/settings/deliveries",
    text: "Choose where Ziffr reaches you, and set quiet hours so nothing arrives at night.",
    film: film("vD2SDvFMKxs"),
    picture: picture("your-way", "On Your channels, Email is chosen for everything, and quiet hours are set from 18:00 to 08:00."),
  },
  {
    id: "assistant-ideas", heading: "Three things to ask your assistant", button: "See your assistants", path: "/settings/assistants",
    text: "Try: What changed this week? Which numbers are missing? Build me a dashboard for Monday.",
    film: film("VkGwborP8gQ"),
    picture: picture("assistant-ideas", "An example chat: an assistant is asked what changed this week and which numbers are missing, then makes a dashboard for Monday."),
  },
  {
    id: "spreadsheet-link", heading: "Your numbers in your own spreadsheet", button: "Open your Metrics", path: "/metrics",
    text: "Tick the Metrics you need and press Use in a spreadsheet. Google Sheets or Excel then reads them through a private address; it is not live, so numbers arrive when the spreadsheet reloads.",
    film: film("h3duI2JrUr4"),
    picture: picture("spreadsheet-link", "Use in a spreadsheet is pressed for ticked Metrics and the formula is copied. In an example spreadsheet the values then appear."),
  },
  {
    id: "approval", heading: "Check it before it counts", button: "Open your Workflows", path: "/workflows",
    text: "Add an Approve step to a Workflow and choose who checks. A new value is marked not approved yet until that second person has approved it, or sent it back.",
    film: film("h_HT7YQcjCA"),
    picture: picture("approval", "A recorded value is marked not approved yet. The approver finds it waiting on Home and approves it, and it counts."),
  },
  {
    id: "feeds", heading: "Let your systems send the numbers", button: "Set up a Feed", path: "/settings/feeds",
    text: "A Feed lets another system, such as a CRM or a data warehouse, send values into Ziffr by itself, so nobody has to be asked. The record shows where each value came from.",
    film: film("jM_520cUlrA"),
    picture: picture("feeds", "A system sends a value for Orders shipped. Ziffr answers that it is recorded."),
  },
  {
    id: "compare", heading: "See this month against last", button: "Open your dashboards", path: "/dashboards",
    text: "Under each number on a dashboard, Ziffr says how it changed against the period before and against a year earlier. Choose other comparisons, such as quarter on quarter, in the widget's menu.",
    film: film("AKgJ5GDwVOc"),
    picture: picture("compare", "In a widget's menu, Comparisons is chosen and quarter on quarter is ticked. The change then shows under the number."),
  },
  {
    id: "theme", heading: "Make it look like your company", button: "Open Themes", path: "/themes",
    text: "A Theme is the look of your dashboards and decks. Start from a standard one, add your colours, logo and footer, and make it your team's default.",
    film: film("a5jLiSm-XSQ"),
    picture: picture("theme", "A Theme is made the team default. Dashboards and decks then wear its colours."),
  },
];

/** How many Tips the first round holds: one added later is "new" and comes at the slowest rhythm. */
export const FIRST_ROUND = 15;

const DAY_MS = 86_400_000;

/** The earliest moment the next Tip may go: the day after the yes for the first, then 3 days apart up to the fifth, 7
 * days apart up to the fifteenth, and 14 days apart after the first fifteen or for a Tip added later. Never sooner than a day
 * after the latest yes. */
export function tipDueAt(i: { yesAt: Date; lastSentAt: Date | null; sent: number; later?: boolean }): Date {
  const afterYes = i.yesAt.getTime() + DAY_MS;
  if (!i.lastSentAt) return new Date(afterYes);
  const days = i.later || i.sent >= FIRST_ROUND ? 14 : i.sent < 5 ? 3 : 7;
  return new Date(Math.max(afterYes, i.lastSentAt.getTime() + days * DAY_MS));
}
