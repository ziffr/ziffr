// The words of a Channel Test (GLOSSARY: Channel Test; spec 0129): the short message that asks the person to reply, its one
// thank-you, and what each state of a channel's row says. Pure: no database. Nothing here is built from what a person typed;
// the only variable parts are the person's first name, the Workspace's name and, for the row, the address the test went to.
import { plainName } from "./test-message-words";

/** The channels a Channel Test goes by: every way a person is reached. */
export const CHANNEL_TEST_CHANNELS = ["email", "slack", "telegram", "teams", "whatsapp"] as const;
/** One channel a Channel Test goes by. */
export type ChannelTestChannel = (typeof CHANNEL_TEST_CHANNELS)[number];

/** Whether a value is one of the channels. Untrusted input from a browser is checked with this. */
export const isChannelTestChannel = (v: unknown): v is ChannelTestChannel => typeof v === "string" && (CHANNEL_TEST_CHANNELS as readonly string[]).includes(v);

/** How long a test waits for its reply: a day. */
export const CHANNEL_TEST_HOURS = 24;
/** How long after a test a plain message (no reply to it) still counts as its reply, where the channel has no thread. */
export const CHANNEL_TEST_PLAIN_MINUTES = 30;

/** The subject of the test email. */
export const CHANNEL_TEST_SUBJECT: Record<"en" | "de", string> = { en: "A test from Ziffr", de: "Ein Test von Ziffr" };

/** The one answer Ziffr gives when the reply arrived. */
export const CHANNEL_TEST_THANKS: Record<"en" | "de", string> = { en: "Thank you, this channel works.", de: "Danke, dieser Kanal funktioniert." };

const say = (language: "en" | "de", en: string, de: string) => (language === "de" ? de : en);

/** How to reply on each channel, in the test's own last sentence. Slack asks for the thread, as the app only reads a reply there. */
function howToReply(channel: ChannelTestChannel, language: "en" | "de"): string {
  switch (channel) {
    case "email": return say(language, "Please reply to this message with anything, for example “ok”. Nothing else is needed.", "Bitte antworte auf diese Nachricht, zum Beispiel mit „ok“. Mehr ist nicht nötig.");
    case "slack": return say(language, "Please reply in the thread of this message, with anything, for example “ok”.", "Bitte antworte im Thread dieser Nachricht, zum Beispiel mit „ok“.");
    case "telegram": return say(language, "Please reply to this message (swipe it to the left, or press and hold it and choose Reply), with anything, for example “ok”.", "Bitte antworte auf diese Nachricht (nach links wischen oder gedrückt halten und Antworten wählen), zum Beispiel mit „ok“.");
    case "teams": return say(language, "Please reply here with anything, for example “ok”.", "Bitte antworte hier, zum Beispiel mit „ok“.");
    case "whatsapp": return say(language, "Please reply to this message, with anything, for example “ok”.", "Bitte antworte auf diese Nachricht, zum Beispiel mit „ok“.");
  }
}

/** The fixed text of a Channel Test: a greeting by first name, what it is for and how to reply. Only the person's first name
 * and the Workspace's name are put in, both cleaned of what a channel could read as markup. */
export function channelTestText(channel: ChannelTestChannel, input: { firstName: string; workspaceName: string; language: "en" | "de" }): string {
  const { language } = input;
  const name = plainName(input.firstName).slice(0, 40);
  const workspace = plainName(input.workspaceName);
  const hi = name ? say(language, `Hi ${name}, `, `Hallo ${name}, `) : say(language, "Hi, ", "Hallo, ");
  const what = say(language, `this is a short test${workspace ? ` for ${workspace}` : ""}, to check that Ziffr can reach you here.`, `das ist ein kurzer Test${workspace ? ` für ${workspace}` : ""}, damit wir prüfen können, ob Ziffr dich hier erreicht.`);
  const bye = channel === "email" ? say(language, "\n\nThank you,\nZiffr", "\n\nDanke,\nZiffr") : say(language, " Thank you!", " Danke!");
  return `${hi}${what} ${howToReply(channel, language)}${bye}`;
}

/** What a channel's row knows: nothing yet, a test waiting, the check mark, a reply from the wrong address, or a test that ran out. */
export type ChannelTestState = "none" | "waiting" | "works" | "wrong_sender" | "unverified" | "expired";

/** What the row says under its pill for a state. `where` is how the person replies on this channel (a short phrase), `address` the
 * address the email went to (the person's own), `when` a short time already written for the person. */
export function channelRowWords(state: ChannelTestState, input: { channel: ChannelTestChannel; address: string | null; when: string }): { pill: string; line: string; button: string } {
  const { channel, address, when } = input;
  if (state === "waiting") {
    const reply = channel === "slack" ? "Reply in the thread of that message (any short answer, like “ok”)." : channel === "telegram" ? "Reply to that message (any short answer, like “ok”)." : "Reply to that message (any short answer, like “ok”).";
    return { pill: "Waiting for your reply", line: `Test sent${channel === "email" && address ? ` to ${address}` : ""} at ${when}. ${reply} This page updates by itself.`, button: "Send again" };
  }
  if (state === "works") return { pill: "Works", line: `Your reply arrived. Tested ${when}.`, button: "Test again" };
  if (state === "wrong_sender") return { pill: "Reply not counted", line: `A reply came from another address, so it was not counted.${address ? ` Reply from ${address}.` : ""}`, button: "Send a new test" };
  if (state === "unverified") return { pill: "Reply not verified", line: `A reply arrived, but we could not check that it came from you, so it was not counted.${address ? ` Please reply again from ${address}.` : ""}`, button: "Send a new test" };
  if (state === "expired") return { pill: "No reply yet", line: "The test ran out after a day without a reply. Send a new one.", button: "Send a new test" };
  return { pill: "Not tested", line: "We send one short message and ask you to reply.", button: "Send a test message" };
}

/** What is said where the channel is not connected, so the button is off. */
export const CHANNEL_TEST_NOT_SET_UP = "Available once the channel is connected.";
