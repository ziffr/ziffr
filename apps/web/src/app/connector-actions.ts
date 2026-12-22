"use server";
// Connections (GLOSSARY: Connection, Delivery, Delivery Preference): thin calls into the core. In the demo anyone may
// play the recipient on Slack, email, WhatsApp or a ticket system (@ziffr/core/demo-channels); elsewhere those refuse.
import * as optOut from "@ziffr/core/email-opt-out";
import * as slackConnection from "@ziffr/core/slack-connection";
import * as slackPeople from "@ziffr/core/slack-people";
import * as teamsConnection from "@ziffr/core/teams-connection";
import * as teamsPeople from "@ziffr/core/teams-people";
import * as telegramConnection from "@ziffr/core/telegram-connection";
import * as telegramPeople from "@ziffr/core/telegram-people";
import * as whatsappConnection from "@ziffr/core/whatsapp-connection";
import * as whatsappPeople from "@ziffr/core/whatsapp-people";
import * as whatsappTemplates from "@ziffr/core/whatsapp-templates";
import * as practiceWays from "@ziffr/core/practice-ways";
import * as practiceSamples from "@ziffr/core/practice-samples";
import * as practiceShow from "@ziffr/core/practice-show";
import * as testMessage from "@ziffr/core/test-message";
import * as channelTest from "@ziffr/core/channel-test";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import { attemptAsVisitor } from "@/lib/demo-write";
import { inDemoVisit } from "@/lib/demo-visit-action";
import { demoTextForVisit } from "@ziffr/core/demo-text";
import * as questions from "@ziffr/core/questions";
import * as screenLink from "@ziffr/core/screen-link";
import * as demo from "@ziffr/core/demo-channels";
import type { ConnectorId, PreferenceKind } from "@ziffr/core/connectors/index";

const done = () => revalidatePath("/", "layout");

/** Sends the person one sample message on a chat app from their Practice Workspace; the core checks the kind and who may. */
export async function sendPracticeSample(kind: string) {
  return attempt(async () => practiceSamples.sendPracticeSample(await currentActor(), kind));
}

/** Lets a made-up person show the person something (a Task, a Question, a value to approve, a notice, an Alert) in their Practice Workspace; the core checks the kind and who may. */
export async function showPracticeMe(kind: string) {
  return attempt(async () => practiceShow.showPracticeMe(await currentActor(), kind));
}

/** The same from Your settings: acts in the person's own Practice Workspace, whichever Workspace is open; the core checks it is theirs. */
export async function showPracticeMeInOwn(workspaceId: string, kind: string) {
  return attempt(async () => practiceShow.showPracticeMeInOwn(await currentActor(), workspaceId, kind));
}

/** Switches a way to oneself on or off in a Practice Workspace (spec 0063; the core decides who may, and checks the way). */
export async function setPracticeWay(way: string, on: boolean) {
  return attempt(async () => {
    await practiceWays.switchPracticeWay(await currentActor(), way, on === true);
    done();
  });
}

/** A one-time code that connects a Microsoft Teams organisation when it is sent to the bot (spec 0076; Owners and
 * Admins, the core checks). Only the code and how long it works go back. */
export async function teamsConnectCode() {
  return attempt(async () => {
    return teamsConnection.startTeamsConnect(await currentActor());
  });
}

/** Disconnects the Workspace's Microsoft Teams organisation (spec 0076; Owners and Admins, the core checks). */
export async function disconnectTeams() {
  return attempt(async () => {
    await teamsConnection.disconnectTeams(await currentActor());
    done();
  });
}

/** A one-time code that links the signed-in member's own Teams account when they send it to the bot (spec 0076; the
 * core checks). Only the code and how long it works go back. */
export async function teamsLinkCode() {
  return attempt(async () => {
    return teamsPeople.startTeamsLink(await currentActor());
  });
}

/** The signed-in person forgets their own Teams link (spec 0076). */
export async function unlinkTeams() {
  return attempt(async () => {
    await teamsPeople.unlinkTeams(await currentActor());
    done();
  });
}

/** "Link my Teams account" on a personal form page: for the Contact whose form it is; the form code is the credential,
 * and the code made here connects nothing before the email confirmation. */
export async function teamsFormLinkStart(formCode: string) {
  return attempt(async () => {
    return teamsPeople.startTeamsLinkByForm(String(formCode));
  });
}

/** Turns requests for numbers and reminders in Teams on again for the signed-in person, who stopped them (spec 0076;
 * the core checks). */
export async function teamsOptBackIn() {
  return attempt(async () => {
    await teamsPeople.teamsOptBackIn(await currentActor());
    done();
  });
}

/** Turns Telegram on or off for the workspace (spec 0016; Owners and Admins, the core checks). */
export async function setTelegram(on: boolean) {
  return attempt(async () => {
    await telegramConnection.setTelegramEnabled(await currentActor(), on);
    done();
  });
}

/** "Connect Telegram" (spec 0016): a one-time link that opens the bot; only the link goes back. */
export async function telegramLinkStart() {
  return attempt(async () => {
    return telegramPeople.startTelegramLink(await currentActor());
  });
}

/** "Connect Telegram" on a personal form page: for the person whose form it is; the form code is the credential. */
export async function telegramFormLinkStart(formCode: string) {
  return attempt(async () => {
    return telegramPeople.startTelegramLinkByForm(String(formCode));
  });
}

/** "Connect WhatsApp" (spec 0075): a one-time link that opens a chat with the Workspace's number; only the link goes back. */
export async function whatsappLinkStart() {
  return attempt(async () => {
    return whatsappPeople.startWhatsAppLink(await currentActor());
  });
}

/** "Connect WhatsApp" on a personal form page: for the person whose form it is; the form code is the credential. */
export async function whatsappFormLinkStart(formCode: string) {
  return attempt(async () => {
    return whatsappPeople.startWhatsAppLinkByForm(String(formCode));
  });
}

/** The person forgets their WhatsApp link in this workspace. */
export async function whatsappUnlink() {
  return attempt(async () => {
    await whatsappPeople.unlinkWhatsApp(await currentActor());
    done();
  });
}

/** The person gets Prompts and reminders on Telegram again in this workspace, after stopping them (spec 0016). */
export async function telegramRemindersAgain() {
  return attempt(async () => {
    await telegramPeople.telegramOptBackIn(await currentActor());
    done();
  });
}

/** The person forgets their Telegram link in this workspace. */
export async function telegramUnlink() {
  return attempt(async () => {
    await telegramPeople.unlinkTelegram(await currentActor());
    done();
  });
}

/** A person sets their own preference; the team default (userId null) is set by owners and admins. */
/** The person gets Prompts and reminders by email again in this workspace, after stopping them (spec 0004). */
export async function emailRemindersAgain() {
  return attempt(async () => {
    await optOut.optBackIn(await currentActor());
    done();
  });
}

/** "Add to Slack" (spec 0007): an Owner or Admin is sent to Slack with a one-time state; the core checks the role. */
export async function connectSlack() {
  // The redirect passes through attempt(); a refusal comes back as words for the form to show.
  return attempt(async () => {
    const url = await slackConnection.startSlackInstall(await currentActor());
    redirect(url);
  });
}

/** "Use Slack in this Workspace": an Owner or Admin switches the Organisation's Slack on or off for this Workspace (the core checks). */
export async function setSlackHere(on: boolean) {
  return attempt(async () => {
    await slackConnection.useSlackHere(await currentActor(), Boolean(on));
    revalidatePath("/connectors", "layout");
  });
}

/** Disconnects Slack: the Workspace's own on a self-hosted Installation, the Organisation's (an Organisation Admin only) where hosted; the core checks. */
export async function disconnectSlack() {
  return attempt(async () => {
    await slackConnection.disconnectSlack(await currentActor());
    revalidatePath("/connectors", "layout");
  });
}

/** Connects the Workspace's own WhatsApp (spec 0075; Owners and Admins, the core checks): the three values from Meta, and
 * where asked which number and a PIN. The answer is connected, or what Ziffr still needs to be told. The values come from a
 * browser, so the core checks their shapes; none is kept in the answer. */
export async function connectWhatsApp(input: { appId: string; appSecret: string; token: string; wabaId?: string; phoneNumberId?: string; pin?: string }) {
  return attempt(async () => {
    const r = await whatsappConnection.connectWhatsApp(await currentActor(), {
      appId: String(input?.appId ?? ""), appSecret: String(input?.appSecret ?? ""), token: String(input?.token ?? ""),
      wabaId: input?.wabaId ? String(input.wabaId) : undefined, phoneNumberId: input?.phoneNumberId ? String(input.phoneNumberId) : undefined, pin: input?.pin ? String(input.pin) : undefined,
    });
    revalidatePath("/connectors", "layout");
    return r;
  });
}

/** Disconnects the Workspace's WhatsApp (Owners and Admins; the core checks). */
export async function disconnectWhatsApp() {
  return attempt(async () => {
    await whatsappConnection.disconnectWhatsApp(await currentActor());
    revalidatePath("/connectors", "layout");
  });
}

/** Switches the Organisation's WhatsApp on or off for this Workspace (Owners and Admins; the core checks). */
export async function setWhatsAppHere(on: boolean) {
  return attempt(async () => {
    await whatsappConnection.useWhatsAppHere(await currentActor(), on === true);
    revalidatePath("/connectors", "layout");
  });
}

/** Sets the monthly cap of WhatsApp messages (Owners and Admins; the core checks). */
export async function setWhatsAppCap(cap: number) {
  return attempt(async () => {
    await whatsappConnection.setWhatsAppCap(await currentActor(), Number(cap));
    revalidatePath("/connectors", "layout");
  });
}

/** "Send me a test" (spec 0052): a Test Message to the person themself by email, Slack or Telegram. The way is the only
 * input; the core decides the recipient (always the signed-in person) and the limits. The buttons come with ticket 8
 * of spec 0052 (Ways in and out), so nothing calls it yet.
 * @public */
export async function sendTestMessage(way: string) {
  return attempt(async () => {
    const result = await testMessage.sendTestMessage(await currentActor(), way);
    done();
    return result;
  });
}

/** The "Send a test message" button on a channel's row (spec 0129): the channel is the only input; the core makes the signed-in person the
 * recipient, keeps the limits and refuses an Access Key, the demo and a Guest. */
export async function startChannelTest(channel: string) {
  return attempt(async () => {
    const result = await channelTest.startChannelTest(await currentActor(), channel);
    done();
    return result;
  });
}

/** The person's own channel tests, read again while a test waits for the reply. Only their own rows come back. */
export async function channelTestStatus() {
  return attempt(async () => channelTest.channelTestsOf(await currentActor()));
}

/** "Send me the link" on a phone (spec 0055): the address of a screen made for a larger screen, emailed to the person
 * themself. The path is the only input; the core checks it against its list, decides the recipient and holds the limits. */
export async function sendScreenLink(path: string) {
  return attempt(async () => screenLink.sendScreenLink(await currentActor(), path));
}

/** A one-time code the person sends the Ziffr app on Slack to link their Slack account. Only the code goes back. */
export async function slackLinkCode() {
  return attempt(async () => {
    return slackPeople.startSlackLink(await currentActor());
  });
}

/** The person gets Prompts and reminders on Slack again in this workspace, after stopping them (spec 0007). */
export async function slackRemindersAgain() {
  return attempt(async () => {
    await slackPeople.slackOptBackIn(await currentActor());
    revalidatePath("/connectors", "layout");
  });
}

/** The person forgets their link to Slack in this workspace. */
export async function unlinkSlack() {
  return attempt(async () => {
    await slackPeople.unlinkSlack(await currentActor());
    revalidatePath("/connectors", "layout");
  });
}

/** Sets a Delivery Preference. */
export async function setPreference(userId: string | null, kind: PreferenceKind, connector: ConnectorId | ConnectorId[] | null, scope: "workspace" | "account" = "workspace") {
  return attemptAsVisitor("connector-actions:setPreference", async () => {
    await questions.setPreference(await currentActor(), userId === null ? null : String(userId), kind, connector, scope === "account" ? "account" : "workspace");
    done();
  });
}

/** What the recipient's answer where the Delivery reached them would do (demo only); nothing is saved. */
export async function simulateReply(deliveryId: number, text: string) {
  return attempt(async () => demo.simulateReply(await currentActor(), Number(deliveryId), String(text ?? "")));
}

/** Records the recipient's answer where the Delivery reached them (demo only, where visitors may change it, spec 0051): in the
 * Thread, as the real Connection does. Nothing is sent. The text goes through the text rules first. */
export async function recordSimulatedReply(deliveryId: number, text: string) {
  return attempt(() => inDemoVisit("connector-actions:recordSimulatedReply", async (visiting) => {
    const r = await demo.recordSimulatedReply(await currentActor(), Number(deliveryId), demoTextForVisit(visiting, String(text ?? ""), "message"));
    done();
    return r;
  }));
}

/** Closes the ticket as the ticket system would (demo only, where visitors may change it, spec 0051). */
export async function recordSimulatedTicketClose(deliveryId: number) {
  return attempt(() => inDemoVisit("connector-actions:recordSimulatedTicketClose", async () => {
    const r = await demo.recordSimulatedTicketClose(await currentActor(), Number(deliveryId));
    done();
    return r;
  }));
}

/** What closing the ticket would do (demo only); nothing is saved. */
export async function simulateTicketClose(deliveryId: number) {
  return attempt(async () => demo.simulateTicketClose(await currentActor(), Number(deliveryId)));
}

/** What a scheduler would do each morning: remind assignees of open tasks due within two days. */
export async function sendDueReminders() {
  // In the demo the reminders go to the Outbox, and one Workflow run a minute is all the demo takes (spec 0051).
  return attempt(() => inDemoVisit("connector-actions:sendDueReminders", async () => {
    const n = await questions.sendDueReminders(await currentActor());
    done();
    return n;
  }, { workflowRun: true }));
}

/** What a scheduler would do each period: ask every submitter whose value is missing. */
export async function askForMissingValues() {
  return attempt(() => inDemoVisit("connector-actions:askForMissingValues", async () => {
    const n = await questions.askForMissingValues(await currentActor());
    done();
    return n;
  }, { workflowRun: true }));
}

/** Records the submitter's answer to a Prompt where it reached them (demo only, where visitors may change it, spec 0051): through
 * intake, as the real Connection does. Nothing is sent. The text goes through the text rules first. */
export async function recordSimulatedPromptAnswer(deliveryId: number, text: string) {
  return attempt(() => inDemoVisit("connector-actions:recordSimulatedPromptAnswer", async (visiting) => {
    const r = await demo.recordSimulatedPromptAnswer(await currentActor(), Number(deliveryId), demoTextForVisit(visiting, String(text ?? ""), "message"));
    done();
    return r;
  }));
}

/** What the submitter's answer to a Prompt where it reached them would do (demo only); nothing is saved. */
export async function simulatePromptAnswer(deliveryId: number, text: string) {
  return attempt(async () => demo.simulatePromptAnswer(await currentActor(), Number(deliveryId), String(text ?? "")));
}

/** Submits WhatsApp's message templates again (Owners and Admins; the core checks): the ones not at Meta yet. */
export async function whatsappTemplatesSubmitAgain() {
  return attempt(async () => {
    await whatsappTemplates.resubmitWhatsAppTemplates(await currentActor());
    revalidatePath("/connectors", "layout");
  });
}

/** Allows or stops the use of WhatsApp templates Meta classes as marketing (Owners and Admins; the core checks). */
export async function setWhatsAppMarketingAllowed(allowed: boolean) {
  return attempt(async () => {
    await whatsappTemplates.setWhatsAppMarketingAllowed(await currentActor(), allowed === true);
    revalidatePath("/connectors", "layout");
  });
}
