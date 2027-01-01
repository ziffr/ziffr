// The sending queue of every real Connection (spec 0004, spec 0007; GLOSSARY: Delivery, Connection). A Delivery is
// queued when its Connector really sends it (email once mail is set up, Slack once the workspace is connected,
// Telegram once the workspace turned it on, Teams once it is connected to its organisation) and
// stays in the Outbox otherwise. Each Connector sends its own; this only says which one sends which Delivery.
import { pruneWhatsApp } from "./whatsapp-people";
import { initialMailState, sendDelivery, sendWaiting } from "./mail";
import { sendSlackDelivery, sendWaitingSlack, slackSends } from "./slack-send";
import { sendTelegramDelivery, sendWaitingTelegram, telegramSends } from "./telegram-send";
import { sendWaitingWhatsApp, sendWhatsAppDelivery, whatsAppSends } from "./whatsapp-send";
import { sendTeamsDelivery, sendWaitingTeams, teamsSends } from "./teams-send";
import { settingsInEffect } from "./settings-in-effect";
import { mayQueue, wayClosed } from "./practice";
import { sendingHeldBack } from "./user-block";
import { sendWaitingWebhooks } from "./webhook-send";
import { pruneTeamsActivities } from "./teams-inbound";
import { pruneTeamsInstalls } from "./teams-installs";

/** The state a new Delivery starts in: queued when it will really be sent, else it stays in the Outbox. In a Trial
 * Workspace only a Delivery to a person who accepted is ever sent, never one to a Contact (ADR 0015); none to a
 * Blocked User (spec 0066). */
export async function initialDeliveryState(connector: string, workspaceId: string, recipientId: string): Promise<"queued" | "outbox"> {
  // From a Practice Workspace (spec 0063) only to its own person, by a way they switched on.
  // Teams and WhatsApp too are ways to oneself there, each only while switched on.
  if (connector === "teams" || connector === "whatsapp" ? await wayClosed(workspaceId, connector, recipientId) : !(await mayQueue(workspaceId, connector === "slack" || connector === "telegram" ? connector : "email", recipientId))) return "outbox";
  if (await sendingHeldBack(workspaceId, recipientId, { asking: connector === "email" })) return "outbox";
  if (connector === "slack") return (await slackSends(workspaceId)) ? "queued" : "outbox";
  if (connector === "teams") return (await teamsSends(workspaceId)) ? "queued" : "outbox";
  if (connector === "telegram") return (await telegramSends(workspaceId)) ? "queued" : "outbox";
  if (connector === "whatsapp") return (await whatsAppSends(workspaceId)) ? "queued" : "outbox";
  return initialMailState(connector, workspaceId, await settingsInEffect());
}

/** Sends a new Delivery at once if it is queued, by its Connector; a failure waits for the retry job and never fails
 * the caller. */
export async function sendQueuedNow(id: number | null | undefined, state: string, connector: string) {
  if (!id || state !== "queued") return;
  try {
    if (connector === "slack") await sendSlackDelivery(id);
    else if (connector === "teams") await sendTeamsDelivery(id);
    else if (connector === "telegram") await sendTelegramDelivery(id);
    else if (connector === "whatsapp") await sendWhatsAppDelivery(id);
    else await sendDelivery(id);
  } catch {
    // The Delivery stays queued; the job tries again.
  }
}

/** Sends what waits in every Connector's queue, and the messages waiting for Webhooks (a send is not a Delivery), for the job; answers only counts. */
export async function sendAllWaiting(limit = 50): Promise<{ sent: number; failed: number }> {
  // The job's chance to forget the ids of Teams activities received long ago, and installs of organisations nobody
  // connected (spec 0076).
  await pruneTeamsActivities();
  await pruneTeamsInstalls();
  await pruneWhatsApp();
  const [mail, slack, teams, telegram, whatsapp, webhooks] = [await sendWaiting(limit), await sendWaitingSlack(limit), await sendWaitingTeams(limit), await sendWaitingTelegram(limit), await sendWaitingWhatsApp(limit), await sendWaitingWebhooks(limit)];
  const all = [mail, slack, teams, telegram, whatsapp, webhooks];
  return { sent: all.reduce((n, r) => n + r.sent, 0), failed: all.reduce((n, r) => n + r.failed, 0) };
}
