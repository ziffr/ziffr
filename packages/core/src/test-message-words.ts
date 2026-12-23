// The words of a Test Message (GLOSSARY: Test Message; spec 0052): the fixed text it carries and the reasons it stays in
// the Outbox, as people read them. Pure: no database. Nothing here is built from what a person typed; the only variable
// parts are the Workspace's name and the way, and a reason names no address, account, token or other person.
import type { ConnectorId } from "./connectors/types";

/** The ways a Test Message can go: the Connections that reach a person. */
export const TEST_WAYS = ["email", "slack", "telegram"] as const;
/** One way a Test Message goes. */
export type TestWay = (typeof TEST_WAYS)[number];

/** What a person calls each way in the message. */
export const WAY_WORDS: Record<TestWay, string> = { email: "email", slack: "Slack", telegram: "Telegram" };

/** Why a Test Message stayed in the Outbox: what this Ziffr or this person is missing, in words that say who can add it. */
export const NO_WAY_HERE = {
  mail: "This Ziffr has no mail server yet. Whoever runs it adds one on the Installation settings page.",
  address: "There is no usable email address for you here.",
  slackApp: "This Ziffr has no Slack app yet. Whoever runs it adds one on the Installation settings page.",
  slackWorkspace: "This Workspace is not connected to Slack yet. An Owner or Admin adds it on the Connections page.",
  slackPerson: "Slack does not know you yet. Link your Slack account on the Connections page.",
  telegramBot: "This Ziffr has no Telegram bot yet. Whoever runs it adds one on the Installation settings page.",
  telegramWorkspace: "Telegram is not turned on in this Workspace. An Owner or Admin turns it on on the Connections page.",
  telegramPerson: "You have not connected Telegram yet. Connect it on the Connections page.",
} as const;

/** The most Test Messages one person sends by one way in a window. */
export const TEST_PER_WAY_PER_WINDOW = 3;
/** The same for Questions, Tasks and their reminders to oneself, which come in small batches (a run reminds of every due
 * Task at once). The day's limit is the same and shared. */
export const SELF_ACTIONS_PER_WAY_PER_WINDOW = 10;
/** Why a Question, Task or reminder to oneself was kept in the Outbox instead of being sent. */
export const SELF_NOT_SENT = {
  window: "Not sent: too many messages to yourself by this way in a few minutes.",
  day: "Not sent: today's limit for messages to yourself is used up.",
  unread: "Not sent: the limit for messages to yourself could not be read.",
  way: "Not sent: a message to yourself cannot go by this way.",
} as const;
/** The length of that window, in minutes. */
export const TEST_WINDOW_MINUTES = 10;
/** The most Test Messages one person sends, by all ways together, in 24 hours. */
export const TEST_PER_DAY = 20;

/** The most Test Messages one person sends, by all ways together, in 24 hours in a Trial Workspace, so tests cannot use up the trial's messages a day. */
export const TEST_PER_DAY_IN_TRIAL = 5;

/** The subject of a Test Message. */
export const TEST_SUBJECT = "Test message from Ziffr";

/** A Workspace's name as it may stand in a fixed message: one line, without what a Connector could read as markup, cut short. */
export const plainName = (workspaceName: string) => workspaceName.replace(/[<>&]/g, "").replace(/\s+/g, " ").trim().slice(0, 80);

/** The fixed text of a Test Message: the Workspace's name and the way, nothing else. */
export function testText(workspaceName: string, way: ConnectorId & TestWay): string {
  const name = plainName(workspaceName);
  return `This is a test from Ziffr${name ? ` for ${name}` : ""}. If you can read it here, Ziffr reaches you on ${WAY_WORDS[way]}. Nothing to answer.`;
}

/** How long until a reset, in words a person reads: minutes up to an hour and a half, then hours. */
export function untilWords(resetsAt: string, now: number): string {
  const minutes = Math.max(1, Math.ceil((Date.parse(resetsAt) - now) / 60_000));
  if (minutes <= 90) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  const hours = Math.ceil(minutes / 60);
  return `${hours} hours`;
}

/** What a person is told when a limit stops a press: which limit, and how long until it resets (`resetsAt` is an ISO time). */
export function limitWords(limit: "window" | "day", resetsAt: string, now: number = Date.now(), perDay: number = TEST_PER_DAY): string {
  return limit === "window"
    ? `You sent ${TEST_PER_WAY_PER_WINDOW} test messages by this way in the last ${TEST_WINDOW_MINUTES} minutes. Try again in ${untilWords(resetsAt, now)}.`
    : `You sent ${perDay} test messages today. Try again in ${untilWords(resetsAt, now)}.`;
}
