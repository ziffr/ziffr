// The ways an Alert can reach one person in one Workspace (GLOSSARY: Alert, Channel, Delivery Preference, Chat
// Connection): "my usual way" and email always, a chat app only where the person has a working link to it here and
// the app is switched on. Decided the way "Your channels" decides it. Security: the answer is the person's own list
// of ways and nothing about anyone else; it is asked for the acting person only.
import type { Actor } from "./actor";
import { slackConnection } from "./slack-connection";
import { telegramConnection } from "./telegram-connection";
import { myTelegramLink } from "./telegram-people";
import { myTeamsLink } from "./teams-people";
import { teamsOffered } from "./teams-api";
import type { AlertDelivery } from "./alerts";

/** The ways this person can be told of an Alert here: usual and email always, a chat app only while it works for them. */
export async function alertDeliveriesFor(actor: Actor): Promise<AlertDelivery[]> {
  const [slack, telegram, telegramLink, teamsLink] = await Promise.all([slackConnection(actor), telegramConnection(actor), myTelegramLink(actor), myTeamsLink(actor)]);
  const ways: AlertDelivery[] = ["usual", "email"];
  // Slack counts as Your channels counts it: connected for the Workspace, found by account link or by email address.
  if (slack.team) ways.push("slack");
  if (telegram.enabled && telegramLink) ways.push("telegram");
  if (teamsLink?.linked && (await teamsOffered(actor.workspaceId))) ways.push("teams");
  return ways;
}
