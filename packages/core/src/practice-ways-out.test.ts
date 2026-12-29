// Every way out of Ziffr, classified (spec 0063; GLOSSARY: Practice Workspace). Nothing may leave a Practice Workspace
// unasked, so a file that starts to call a way out fails this test until somebody says here how it keeps that rule.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { repoFile } from "./test/repo-file";

/** A call that sends something to somewhere else: mail, a chat, a request, or the sign-in service's mail. */
const WAY_OUT = /\b(sendMail|callSlack|callTelegram|sendTeamsActivity|sendTeams|outboundRequest)\s*(<[^()]*>)?\(|\bfetch(Impl)?\(|createTransport|signInWith(Otp|OAuth)\(|marketplaceTransport\.request\(|from "node:(https|http2|tls|dgram)"|new WebSocket\(/;

/** Each file that holds one, and how a Practice Workspace is kept out of it. */
const KEPT_BY: Record<string, string> = {
  // The Installation's own services.
  "packages/core/src/db.ts": "restFetch calls only the Installation's own database service (SUPABASE_REST_URL, set by whoever runs the server): nothing leaves",
  "packages/core/src/sheet-connect-script.ts": "only text: the script the person pastes into their own Google Sheet; its fetch runs at Google and sends to this Installation",
  // Email.
  "packages/core/src/workspace-closing-mail.ts": "tells the Owners of a Workspace an Installation Admin closed or reopened, at their own profile address (sendMail gets null, as a closed Workspace holds its deliveries back); the demo and Practice Workspaces cannot be closed",
  "packages/core/src/mail.ts": "sendMail is refused for a Practice Workspace; sendDelivery asks heldBack with the very address it sends to; the SMTP transport takes no .invalid address",
  "packages/core/src/organisation-billing-mail.ts": "the emails go to Organisation Admins of an Organisation that holds a Plan, nobody's Workspace (sendMail gets null), and only while the Installation switch is on; a .invalid address is refused by sendMail",
  "packages/core/src/template-steps-mail.ts": "the email goes to the acting person's own profile address, never one from the caller; sendMail gets the Workspace id and refuses a Practice Workspace (PracticeRefused), and a .invalid address is refused by sendMail",
  "packages/core/src/account-deletion-mail.ts": "the emails go to the account's own address, nobody's Workspace (sendMail gets null), and only for a confirmed deletion the core has already refused in the demo; a .invalid address is refused by sendMail",
  "packages/core/src/onboarding-reminders.ts": "the emails go to the person's own sign-in address, nobody's Workspace (sendMail gets null); the demo, Practice and made-up people are left out by the database rule, and a .invalid address is refused by sendMail",
  "packages/core/src/tips-send.ts": "a Tip goes to the person's own sign-in address, nobody's Workspace (sendMail gets null); the demo and made-up people get none (nextTip), and a .invalid address is skipped and refused by sendMail",
  "packages/core/src/welcome-mail.ts": "the Welcome Email goes to the person's own sign-in address, nobody's Workspace (sendMail gets null); welcome_mail_due leaves out Practice Workspaces (practice_for), the demo and made-up people, and a .invalid address is skipped",
  "packages/core/src/trial-summary.ts": "the Trial Summary goes to the Installation Admins' own addresses, nobody's Workspace (sendMail gets null); it leaves Practice Workspaces out of its names and counts (practice_for), and a made-up person is no admin it mails (a .invalid address is skipped)",
  "packages/core/src/account-and-workspaces-deletion.ts": "the notices go to the real members of a Workspace that is going away with its Owner's account (sendMail gets null); the demo, keys and a Practice Workspace are refused first, and a .invalid address is refused by sendMail",
  "packages/core/src/account-deletion.ts": "the code email is the person's own, nobody's Workspace (sendMail gets null); the demo and keys are refused first, and a .invalid address is refused by sendMail",
  "packages/core/src/workspace-deletion-request.ts": "Delete now tells the other Owners their Workspace is gone (sendMail gets null); the demo, keys and a Practice Workspace are refused before anything is deleted or sent, and a .invalid address is refused by sendMail",
  "packages/core/src/auth-email.ts":"a sign-in email, nobody's Workspace; a .invalid address is refused by sendMail",
  "packages/core/src/organisation-people.ts": "the mails to an appointed Organisation Admin go only from an Organisation of the hosted Installation (assertOrganisationAdminScreens), never a Practice Workspace; sendMail gets no Workspace",
  "packages/core/src/invitations.ts": "no invitation is made (assertMayLeave, and the database); sendMail gets the Workspace, for invitations and the Transfer ownership emails",
  "packages/core/src/channel-test.ts": "the one thank-you email goes through sendMail with the Workspace (refused for a Practice Workspace unless the person switched on sending to themself); the test itself is a Delivery that heldBack and mayQueue judge, and nothing reaches anyone but the signed-in person",
  "packages/core/src/reply-notices.ts": "the notice goes through sendMail with the Workspace, and noticeWrongSender returns early for a Practice Workspace",
  "packages/core/src/inbound-email.ts": "the answer to an email goes through sendMail with the Workspace",
  "packages/core/src/mail-capture.ts": "no Practice Workspace takes mail at a Quick add address (and none can make one); sendMail gets the Workspace",
  "packages/core/src/deck-mails.ts": "no Deck Mail is prepared or stored there (assertMayLeave and practice_refuses); sendMail gets the Workspace",
  "packages/core/src/assistant-notices.ts": "the notice of a confirmed change goes to the person and the Owners through sendMail with the Workspace (refused for a Practice Workspace); no key or assistant works there (actorOfKey), so nothing is confirmed there",
  "packages/core/src/share-proposals.ts": "no proposal by email is made or confirmed; sendMail gets the Workspace",
  "apps/web/src/middleware.ts": "asks the database (service role) whether a Showcase visit is alive; it sends nothing to anyone and knows no Practice Workspace",
  "apps/web/src/app/auth-actions.ts": "signing in: a .invalid address is refused before the sign-in service is asked",
  "packages/core/src/ses-feedback.ts": "asks Amazon SNS alone, at the configured topic's host, for its certificate and to confirm the subscription; it sends nothing to anyone and knows no Workspace",
  "packages/core/src/mailbox-client.ts": "reads and deletes mail in the Installation's own Mailbox; it sends nothing and knows no Workspace",
  "packages/core/src/mailbox-poller.ts": "takes a reply only for a reply address of a real Workspace (receiveEmail); its refusals are answered through sendMail with the Workspace, which refuses a Practice Workspace",
  "packages/core/src/kit-signals.ts": "an anonymous count of a Starter Kit to the Marketplace (its id and what happened), only while heldBack(\"marketplace_signal\") lets it go: never from the demo, a Practice Workspace or a Showcase",
  "packages/core/src/marketplace-connection.ts": "the daily message is the Installation's own, not a Workspace's: the Count Number (derived one-way from the Installation ID) and the version, no data of any Workspace or person; nothing from a demo-only Installation, a CI run or while the connection is off",
  // Slack. A bot is handed out by slackBot alone, and none for a Practice Workspace.
  "packages/core/src/slack-api.ts": "the call itself; every caller below is kept out",
  "packages/core/src/slack-send.ts": "sendSlackDelivery asks heldBack with the very account it sends to",
  "packages/core/src/slack-people.ts": "needs a bot from slackBot, and looks nobody up for a Practice Workspace",
  "packages/core/src/slack-inbound.ts": "say() asks mayAnswer with the account it answers",
  "packages/core/src/slack-capture.ts": "say() asks mayAnswer with the account it answers, and clearing a button follows captureBarred, which asks it too; the bot comes from slackBot",
  "packages/core/src/slack-window.ts": "slackSay asks mayAnswer with the account it answers; its windows need a bot from slackBot, which hands none out for a Practice Workspace unless Slack is switched on there",
  "packages/core/src/slack-connection.ts": "an install starts, and slackBot hands out a bot, only where Slack is switched on",
  "packages/core/src/prompt-ways.ts": "a Practice Workspace edits nothing it sent",
  // Telegram. It is on in a Workspace by telegramOnIn alone, and never in a Practice Workspace.
  "packages/core/src/telegram-api.ts": "the call itself; every caller below is kept out",
  "packages/core/src/telegram-send.ts": "sendTelegramDelivery asks heldBack with the very chat it sends to",
  "packages/core/src/telegram-connection.ts": "telegramOnIn is true only where Telegram is switched on; its other calls are the Installation's",
  "packages/core/src/telegram-confirm.ts": "no confirmation starts for a Practice Workspace; tellChat is asked with mayAnswer",
  "packages/core/src/telegram-inbound.ts": "answers about a Workspace's message ask mayAnswer with the chat; a link code's answer is quiet for another account",
  "packages/core/src/telegram-capture.ts": "everything it says goes through say or end, which ask mayAnswer with the chat; nothing is recorded where no answer may go",
  "packages/core/src/installation-telegram-test.ts": "an Installation Admin's own test of the bot, of no Workspace",
  "packages/core/src/installation-settings.ts": "the Installation's own settings checks, of no Workspace",
  // Microsoft Teams (spec 0076).
  "packages/core/src/teams-send.ts": "sendTeamsDelivery asks heldBack with the very account it sends to",
  "packages/core/src/teams-confirm.ts": "no confirmation starts for a Practice Workspace (teamsConfirmationAddress asks heldBack); tellChat asks heldBack before it sends",
  "packages/core/src/teams-api.ts": "the calls themselves: Microsoft's keys and the bot's token are of no Workspace; every caller of sendTeamsActivity below is kept out",
  "packages/core/src/teams-inbound.ts": "the answer to a connect code asks heldBack with the Workspace the code was made in; a code that names none is answered with fixed words",
  "packages/core/src/teams-replies.ts": "say() and hint() ask heldBack, and whether sending is held back, in the Workspace they answer about, before they send",
  "packages/core/src/teams-say.ts": "the send itself, to the account that wrote: every caller of sendTeams is a way out of its own below and asks first",
  "packages/core/src/teams-capture.ts": "answer() asks mayAnswer and whether sending is held back before each message; a notice goes only through answer(); nothing is recorded for a sender nothing may be sent to",
  "packages/core/src/teams-explain.ts": "explaining itself asks heldBack of every Workspace connected to the organisation, or of the linked person and whether sending is held back; only fixed words go, and where none is connected there is no Workspace",
  // WhatsApp. A Workspace connects its own number, and never in a Practice Workspace.
  "packages/core/src/model-provider.ts": "the one call to a model provider (the test of a Model Key); a key can only be saved by an Owner or Admin outside the demo (refuseInDemo), and saveModelKey and replaceModelKey ask assertMayLeave (ask_ziffr) before the test call, so a Practice or Showcase Workspace sends nothing",
  "packages/core/src/whatsapp-api.ts": "the call itself; connectWhatsApp asks assertMayLeave first, sendWhatsAppDelivery asks heldBack with the very recipient, and the template calls need a connection no Practice Workspace can make",
  // Requests.
  "packages/core/src/export-push.ts": "pushes only runs of a destination export-destinations.ts saved, which a Practice Workspace cannot; the database refuses its rows too (practice_refuses)",
  "packages/core/src/s3-put.ts": "the request itself; its callers are export-destinations and export-push (sftp-put, the SFTP connection, has the same two callers)",
  "packages/core/src/webhook-send.ts": "sendOne asks heldBack with the Webhook's maker",
  "packages/core/src/deck-pdf.ts": "the optional PDF service on the Installation's own internal network: a file a person asks for of a Deck they may see, which a Practice Workspace may; nothing is sent to anyone",
  "packages/core/src/outbound-request.ts": "the request itself; its callers are webhook-send, marketplace and pack-draft-github",
  "packages/core/src/marketplace-pictures.ts": "fetches a listed picture from the Marketplace, a read a person asks for; nothing of a Workspace is sent",
  "packages/core/src/marketplace.ts": "reads a person asks for, which a Practice Workspace may; no report link is offered there, and the status of a Pack's hand-over is asked only by pack-draft-publish, which refuses a Practice Workspace (marketplace_publish)",
  "packages/core/src/pack-draft-github.ts": "reads a public file a person asks for, which a Practice Workspace may; sends nothing of the Workspace",
  "packages/core/src/usage-server-set-up.ts": "asks only this Installation's own Auth (SUPABASE_URL) which sign-in ways are on, and sends nothing to anyone",
  "packages/core/src/usage-server-set-up-cli.ts": "the server operator's --check: calls this Installation's own nightly job on 127.0.0.1 and sends nothing to anyone",
  "packages/core/src/automation-setup-cli.ts": "the server operator's --check: one value sent to this Installation itself on 127.0.0.1, to a test Metric of an admin's Workspace; a Practice Workspace is never one the command manages",
  "packages/core/src/operator-import.ts": "the operator's copy of an operator import (counts and the customer id, no content) to an Installation Admin of hosted Ziffr, of no Workspace; a Practice Workspace is never the customer's imported one",
  "packages/core/src/feedback-github.ts": "feedback is refused from a Practice Workspace when it is written",
  "packages/core/src/trial-count.ts": "counts a started trial in the operator's own statistics: only the event's name and the Installation's own address, of no Workspace and no person, and only where ZIFFR_STATS_URL is set (never in the demo or a Practice Workspace, which start no trial)",
  "apps/web/src/lib/turnstile.ts": "the check against bots at sign-in, of no Workspace",
  "packages/core/src/showcase-oidc-keys.ts": "the Showcase service's one fetch of GitHub's public signing keys: a fixed address, no data of any Workspace or person; used only by the CI exchange of a Showcase Partner (showcase-only-ways-out.test.ts)",
  // In the browser, to Ziffr itself.
  "apps/web/src/app/welcome/import/form.tsx": "the browser, to Ziffr",
  "apps/web/src/app/decks/own-powerpoint/[id]/new-version.tsx": "the browser, to Ziffr",
  "apps/web/src/app/decks/own-powerpoint/files.tsx": "the browser, to Ziffr",
  "apps/web/src/canvas/series-store.tsx": "the browser, to Ziffr",
  "apps/web/src/lib/goals-ask.ts": "the browser, to Ziffr",
  "apps/web/src/views/what-changed.tsx": "the browser, to Ziffr",
  "apps/web/src/views/overdue-board.tsx": "the browser, to Ziffr",
  "apps/web/src/components/record-delete-steps.tsx": "the browser, to Ziffr (the record download and the delete call)",
  "apps/web/src/components/demo-reset-line.tsx": "the browser, to Ziffr",
  "apps/web/src/components/help-panel.tsx": "the browser, to Ziffr",
  "apps/web/src/app/settings/plan/plan-embed.tsx": "the browser, to Ziffr: it asks the handover route for the framed plans' address, which the core refuses for a Practice Workspace (handover asks assertMayLeave, billing)",
  "apps/web/src/lib/connect-examples.ts": "words of an example, sending nothing",
};

const root = fileURLToPath(repoFile("./"));
/** The source files below a folder, tests and their helpers left out. */
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name === "node_modules" || e.name.startsWith(".") || e.name === "test") return [];
    const path = join(dir, e.name);
    return e.isDirectory() ? sources(path) : /\.(ts|tsx|mjs|js)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [path] : [];
  });
}

describe("the ways out of Ziffr", () => {
  const found = ["packages/core/src", "apps/web/src", "extensions"].flatMap((d) => sources(join(root, d)))
    .filter((f) => WAY_OUT.test(readFileSync(f, "utf8"))).map((f) => relative(root, f)).sort();
  it("are each classified: how is a Practice Workspace kept out of a new one?", () => {
    expect(found.filter((f) => !(f in KEPT_BY))).toEqual([]);
  });
  it("have no entry left over", () => {
    expect(Object.keys(KEPT_BY).filter((f) => !found.includes(f))).toEqual([]);
  });
});
