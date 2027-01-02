// Every way out of Ziffr, classified for a Showcase-only Installation (spec 0101 decision 30, ticket 12; ADR 0021; GLOSSARY:
// Showcase). Nothing may be sent from it and nothing outside may be called, so a file that starts to send or fetch fails this
// test until somebody says here how it ends in the Outbox or is refused. `lock: true` marks a file that asks the switch
// itself (its source must say so); the others are called only through one that does.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { repoFile } from "./test/repo-file";

/** A call that sends something to somewhere else: mail, a chat, a request, a socket, or the sign-in service's mail. */
const WAY_OUT = /\b(sendMail|callSlack|callTelegram|callGraph|sendTeamsActivity|sendTeams|outboundRequest)\s*(<[^()]*>)?\(|((^|[^.\w])|(globalThis|window|self)\.)fetch(Impl)?\s*\(|\?\?\s*(globalThis\.)?fetch\b|=\s*(globalThis\.)?fetch\b|createTransport|signInWith(Otp|OAuth)\(|marketplaceTransport\.request\(|(from|import\(|require\()\s*["'`](node:)?(https?|http2|tls|net|dgram|dns(\/promises)?|undici|axios|got|ky|ws|node-fetch|nodemailer)["'`]|new (WebSocket|ImapFlow|EventSource)\(/;
/** The lines of a source that match, comment lines left out: [index, text]. */
function wayOutLines(src: string): number[] {
  return src.split("\n").flatMap((l, i) => (/^\s*(\/\/|\*|\/\*)/.test(l) || !WAY_OUT.test(l) ? [] : [i]));
}
/** A locking file must ask the switch within this many lines before each direct call of the network in it (a `fetch`, a transport,
 * a socket), not just somewhere in the file. Imports and the lines that declare a function are not calls; calls of another lock
 * (callSlack, sendMail, ...) are that lock's to refuse. */
const NEAR = 40;
const PRIMITIVE = /((^|[^.\w])|(globalThis|window|self)\.)fetch(Impl)?\s*\(|\?\?\s*(globalThis\.)?fetch\b|=\s*(globalThis\.)?fetch\b|createTransport|signInWith(Otp|OAuth)\(|new (WebSocket|ImapFlow|EventSource)\(/;
function unguardedLines(src: string): number[] {
  const lines = src.split("\n");
  return wayOutLines(src).filter((i) => PRIMITIVE.test(lines[i]) && !/^\s*(import\b|(export\s+)?(async\s+)?function\b)/.test(lines[i])
    && !lines.slice(Math.max(0, i - NEAR), i + 1).some((l) => !/^\s*(\/\/|\*|\/\*)/.test(l) && ASKS_THE_SWITCH.test(l)));
}

/** What a locking file's source must contain. */
const ASKS_THE_SWITCH = /refuseWayOutInShowcaseOnly\(|showcaseOnly\(|SHOWCASE_ONLY_REFUSED/;

type How = { lock: boolean; how: string; allowed?: boolean };
const lock = (how: string): How => ({ lock: true, how });
const via = (how: string): How => ({ lock: false, how });
/** The ONE way out a Showcase-only Installation keeps (spec 0102 decision 37): a fixed address, checked by its own test below. */
const allowed = (how: string): How => ({ lock: false, allowed: true, how });
const BROWSER = via("runs in the browser and calls Ziffr itself, never an address outside; the Installation sends nothing");

const KEPT_BY: Record<string, How> = {
  // The locks: each asks the switch before anything is built or sent.
  "packages/core/src/update-check.ts": lock("availableUpdate returns before the question to GitHub"),
  "packages/core/src/mail.ts": lock("mailEnabled is false, so a Delivery starts in the Outbox and sendMail says email is not set up; the SMTP transport refuses too"),
  "packages/core/src/slack-api.ts": lock("callSlack refuses before the request"),
  "packages/core/src/telegram-api.ts": lock("callTelegram refuses before the request"),
  "packages/core/src/teams-api.ts": lock("ask() refuses before the request (tokens, activities, members, signing keys)"),
  "packages/core/src/whatsapp-api.ts": lock("callGraph refuses before the request"),
  "packages/core/src/outbound-request.ts": lock("outboundRequest rejects before any lookup or connection: Webhooks, Marketplace, Pack drafts from GitHub"),
  "packages/core/src/deck-pdf.ts": lock("there is no PDF service on a Showcase-only Installation: a deck is not available as a server-made PDF and nothing is asked"),
  "packages/core/src/mailbox-client.ts": lock("the IMAP connector refuses before it connects"),
  "packages/core/src/mail-hosts.ts": lock("the name lookup that every SMTP, IMAP and Webhook check makes refuses, so not even DNS is asked"),
  "packages/core/src/installation-replies.ts": lock("the MX lookup of the replies domain is skipped; no replies come in"),
  "packages/core/src/trial-count.ts": lock("sends nothing"),
  "packages/core/src/installation-settings.ts": lock("the Turnstile secret check refuses; the Installation Admin's other checks reach Slack, Telegram and Teams only through the locked calls above"),
  "packages/core/src/ses-feedback.ts": lock("the one fetch (Amazon's certificate and subscription confirmation) refuses, and the address does not exist"),
  "packages/core/src/feedback-github.ts": lock("the default fetch refuses; feedback is also refused from a Showcase Workspace when it is written"),
  "apps/web/src/lib/turnstile.ts": lock("the check is closed (false) without a call"),
  "apps/web/src/app/auth-actions.ts": lock("no sign-in link by email and no provider sign-in (that would be a sign-up and a mailed link); a Builder's sign-in is a one-time link"),
  "packages/core/src/showcase-oidc-keys.ts": allowed("the only allowed way out: one GET of GitHub's key set at a fixed address, with no data, a timeout, a size cap and no redirect; called through the exchange, which is off unless ZIFFR_SHOWCASE_OIDC is on, and when a connected GitHub repository sends its own token (spec 0144)"),
  // Callers of a locked call, kept out by it and by heldBack / mayAnswer, which are true / false on this Installation.
  "packages/core/src/organisation-billing-mail.ts": via("sendMail only: refused as 'Email is not set up'"),
  "packages/core/src/account-deletion-mail.ts": via("sendMail only: refused as 'Email is not set up'"),
  "packages/core/src/server-section.ts": via("connects only to a Unix socket on the same machine, named by the server's settings: nothing leaves"),
  "packages/core/src/db.ts": via("restFetch calls only the Installation's own database service (SUPABASE_REST_URL, set by whoever runs the server): nothing leaves"),
  "packages/core/src/tips-send.ts": via("sendMail only: refused as 'Email is not set up'"),
  "packages/core/src/template-steps-mail.ts": via("sendMail only, after mailOn: refused as 'Email is not set up' (the person copies the steps from the screen instead)"),
  "packages/core/src/onboarding-reminders.ts": via("sendMail only, and only when mailEnabled: refused as 'Email is not set up'"),
  "packages/core/src/workspace-closing-mail.ts": via("sendMail only, after mailOn: refused as 'Email is not set up'"),
  "packages/core/src/welcome-mail.ts": via("sendMail only: refused as 'Email is not set up'"),
  "packages/core/src/trial-summary.ts": via("sendMail only: refused as 'Email is not set up'"),
  "packages/core/src/account-and-workspaces-deletion.ts": via("sendMail only: refused as 'Email is not set up'"),
  "packages/core/src/account-deletion.ts": via("sendMail only: refused as 'Email is not set up'"),
  "packages/core/src/workspace-deletion-request.ts": via("sendMail only: refused as 'Email is not set up'"),
  "packages/core/src/auth-email.ts": via("sendMail only: refused as 'Email is not set up'"),
  "packages/core/src/organisation-people.ts": via("the Organisation Admin screens exist only on a hosted Installation (assertOrganisationAdminScreens), and sendMail refuses"),
  "packages/core/src/invitations.ts": via("assertMayLeave throws on this Installation, and sendMail refuses"),
  "packages/core/src/channel-test.ts": via("the thank-you answers through sendMail, which refuses; the test message is a Delivery that starts in the Outbox"),
  "packages/core/src/reply-notices.ts": via("noticeWrongSender returns early for a Showcase, and sendMail refuses"),
  "packages/core/src/inbound-email.ts": via("answers through sendMail, which refuses; no inbound mail is set up either (inboundEnabled needs mailEnabled)"),
  "packages/core/src/mail-capture.ts": via("answers through sendMail, which refuses; Quick add needs mail"),
  "packages/core/src/operator-import.ts": via("the customer's mail is queued (deliverEmailNotice, queue: true: it ends in the Outbox) and the operator's copy goes through sendMail, which refuses; both failures are caught and the import is never undone by them"),
  "packages/core/src/deck-mails.ts": via("sendMail only: refused as 'Email is not set up'; assertMayLeave throws"),
  "packages/core/src/share-proposals.ts": via("sendMail only: refused as 'Email is not set up'; assertMayLeave throws"),
  "packages/core/src/mailbox-poller.ts": via("reads through the locked IMAP connector; its refusals go through sendMail, which refuses"),
  "packages/core/src/slack-send.ts": via("sendSlackDelivery asks heldBack, true here; callSlack refuses"),
  "packages/core/src/slack-people.ts": via("only through callSlack"),
  "packages/core/src/slack-inbound.ts": via("say() asks mayAnswer, false here; callSlack refuses"),
  "packages/core/src/slack-capture.ts": via("say() asks mayAnswer, false here; callSlack refuses"),
  "packages/core/src/slack-window.ts": via("slackSay asks mayAnswer, false here; callSlack refuses"),
  "packages/core/src/slack-connection.ts": via("only through callSlack"),
  "packages/core/src/prompt-ways.ts": via("edits what was sent only through the locked calls"),
  "packages/core/src/telegram-send.ts": via("sendTelegramDelivery asks heldBack, true here; callTelegram refuses"),
  "packages/core/src/telegram-connection.ts": via("only through callTelegram"),
  "packages/core/src/telegram-confirm.ts": via("tellChat asks mayAnswer, false here; callTelegram refuses"),
  "packages/core/src/telegram-inbound.ts": via("answers ask mayAnswer, false here; callTelegram refuses"),
  "packages/core/src/telegram-capture.ts": via("say and end ask mayAnswer, false here; callTelegram refuses"),
  "packages/core/src/installation-telegram-test.ts": via("only through callTelegram"),
  "packages/core/src/teams-send.ts": via("sendTeamsDelivery asks heldBack, true here; sendTeamsActivity ends in ask(), which refuses"),
  "packages/core/src/teams-confirm.ts": via("heldBack is true here; ask() refuses"),
  "packages/core/src/teams-inbound.ts": via("heldBack is true here; ask() refuses"),
  "packages/core/src/teams-replies.ts": via("say() and hint() ask heldBack, true here; ask() refuses"),
  "packages/core/src/teams-say.ts": via("the send itself, only through sendTeamsActivity, which ends in ask()"),
  "packages/core/src/teams-capture.ts": via("answer() asks mayAnswer, false here; ask() refuses"),
  "packages/core/src/teams-explain.ts": via("heldBack is true here; ask() refuses"),
  "packages/core/src/assistant-notices.ts": via("sendMail only, after mailOn, false here: no notice goes out, so a held change is stopped; an invitation is refused before that (assertMayInvite asks assertMayLeave, at the proposal and at the release)"),
  "packages/core/src/model-provider.ts": lock("providerRequest asks refuseWayOutInShowcaseOnly before the call"),
  "packages/core/src/whatsapp-connection.ts": via("only through callGraph, which refuses"),
  "packages/core/src/whatsapp-send.ts": via("sendWhatsAppDelivery asks heldBack, true here; callGraph refuses"),
  "packages/core/src/whatsapp-templates.ts": via("only through callGraph, which refuses"),
  "packages/core/src/feed-run.ts": via("startFeed asks webhookRules (heldBack), so nothing is called; outboundRequest rejects too"),
  "packages/core/src/webhook-send.ts": via("sendOne asks heldBack, true here; outboundRequest rejects"),
  "packages/core/src/kit-signals.ts": via("an anonymous Starter Kit count, not sent here (heldBack is true); the request would be outboundRequest, which rejects"),
  "packages/core/src/marketplace-pictures.ts": via("every request is outboundRequest, which rejects: no picture is fetched on this Installation"),
  "packages/core/src/marketplace.ts": via("every request is outboundRequest, which rejects: no Marketplace, no Pack file, no report link on this Installation"),
  "packages/core/src/marketplace-connection.ts": via("the daily message: the connection counts as off here (marketplaceConfig), so none is built; the request would be outboundRequest, which rejects"),
  "packages/core/src/pack-draft-github.ts": via("the one request is outboundRequest, which rejects"),
  "packages/core/src/analytics.ts": lock("track() returns before the capture request on a Showcase-only Installation"),
  "ee/release-lists/src/publisher-domain.ts": lock("the DNS TXT lookup refuses before it asks a name server"),
  "ee/release-lists/src/recipient-reader.ts": via("sendMail says email is not set up (mailEnabled is false)"),
  "ee/release-lists/src/recipients.ts": via("sendMail says email is not set up (mailEnabled is false)"),
  "ee/release-lists/src/release-notices.ts": via("sendMail says email is not set up (mailEnabled is false)"),
  "ee/ask-ziffr/src/evals-run.ts": via("a developer command run by hand in a terminal with their own API key (never imported by the app); nothing runs it on an Installation"),
  "ee/ask-ziffr/src/evals-dialog-run.ts": via("a developer command run by hand in a terminal with their own API key (never imported by the app); nothing runs it on an Installation"),
  "packages/core/src/installation-address.ts": via("only isIP from node:net: it parses an address and opens no socket"),
  "packages/core/src/s3-put.ts": via("the one request is outboundRequest, which rejects: no file leaves for a team's storage"),
  "packages/core/src/export-push.ts": via("its files go through s3-put, which ends in outboundRequest, or sftp-put, which refuses, and its email through sendMail, which refuses"),
  "packages/core/src/sftp-put.ts": lock("opens the one connection to a team's SFTP server: refused before the name is looked up"),
  "packages/core/src/export-destinations.ts": via("only isIP from node:net; Test connection goes through s3-put or sftp-put, which refuse"),
  "packages/core/src/webhooks.ts": via("only isIP from node:net: it parses an address; the send is outboundRequest, which rejects"),
  "packages/core/src/showcase-cli.ts": via("a local server on this machine for the Runner's one-time link; it calls nobody"),
  // Programs and scripts outside the app: they run beside Ziffr, not in it, and the stack never starts them with Showcase-only on.
  "docker/automation-gate.mjs": via("passes connections on to the stack's own proxy and nowhere else; docker/init.mjs refuses Automation when ZIFFR_SHOWCASE_ONLY is on"),
  "docker/clock.mjs": via("calls only its own app (ZIFFR_APP_URL); the Usage Feed child is not started when ZIFFR_SHOWCASE_ONLY is on, and docker/init.mjs refuses its keys"),
  "packages/core/src/usage-server-set-up.ts": via("asks only the stack's own Auth (SUPABASE_URL) which sign-in ways are on"),
  "packages/core/src/usage-server-set-up-cli.ts": via("the server operator's --check calls only its own app on 127.0.0.1"),
  "packages/core/src/automation-setup-cli.ts": via("the server operator's --check calls only its own app on 127.0.0.1; a Webhook it makes is sent by outboundRequest, which refuses here"),
  "docker/showcase-admin.mjs": via("the operator's command: it calls only its own app (ZIFFR_APP_URL, else 127.0.0.1) with the job secret"),
  "docker/pdf-render.mjs": via("the optional PDF service: its browser loads only its own app, and core asks it for nothing on a Showcase-only Installation (deck-pdf.ts)"),
  "docker/pdf-render.test.mjs": via("the service's own test, on this machine alone; not part of the running stack"),
  "docker/migrate.mjs": via("calls only the stack's own Supabase (SUPABASE_URL) to apply and seed"),
  "docker/dev-stack.mjs": via("the developer stack's jobs, run by hand through docker/dev-stack.sh: they call only the stack's own Automation and mail catcher; docker/init.mjs refuses Automation when ZIFFR_SHOWCASE_ONLY is on"),
  "docker/dev-stack.test.mjs": via("the script's own test, against a stand-in on this machine alone; not part of the running stack"),
  "docker/e2e-drive.mjs": via("the end-to-end test of the Docker stack, run by hand or CI; it is not part of the running stack"),
  "packages/feed-usage/src/index.ts": via("a Feed is a program of its own (ADR 0006), run by its operator and never by this app; docker/init.mjs refuses its keys and the clock does not start it"),
  "packages/feed-github/src/index.ts": via("a Feed is a program of its own (ADR 0006), never run by this app"),
  "packages/pack/src/install-flows.ts": via("a command a person or their CI runs with their own n8n address and key (spec 0005); the app never runs it"),
  "packages/sdk/src/index.ts": via("the API client for programs; the app does not use it to call out (its one in-process use, the remote MCP, talks to Ziffr itself)"),
  // The browser, to Ziffr itself.
  "apps/web/src/middleware.ts": via("asks the database whether a Showcase visit is alive; sends nothing to anyone"),
  "apps/web/src/app/welcome/import/form.tsx": BROWSER,
  "apps/web/src/app/decks/own-powerpoint/[id]/new-version.tsx": BROWSER,
  "apps/web/src/app/decks/own-powerpoint/upload.ts": BROWSER,
  "apps/web/src/canvas/series-store.tsx": BROWSER,
  "apps/web/src/lib/goals-ask.ts": BROWSER,
  "apps/web/src/views/what-changed.tsx": BROWSER,
  "apps/web/src/views/overdue-board.tsx": BROWSER,
  "apps/web/src/components/record-delete-steps.tsx": BROWSER,
  "apps/web/src/components/demo-reset-line.tsx": BROWSER,
  "apps/web/src/components/help-panel.tsx": BROWSER,
  "apps/web/src/app/settings/plan/plan-embed.tsx": via("the browser asks Ziffr for the framed plans' address; billing is not set up on a Showcase-only Installation, and a Showcase Workspace's way out is held back"),
  "apps/web/src/lib/connect-examples.ts": via("words of an example, sending nothing"),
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

describe("the one allowed way out of a Showcase-only Installation", () => {
  const file = "packages/core/src/showcase-oidc-keys.ts";
  const src = readFileSync(join(root, file), "utf8");
  it("calls the fixed address and nothing else, once", () => {
    const calls = wayOutLines(src).map((i) => src.split("\n")[i]).filter((l) => PRIMITIVE.test(l) && !/^\s*(import\b|(export\s+)?(async\s+)?function\b)/.test(l));
    // The test double may replace the fetch; the one call is of the fixed address.
    const real = calls.filter((l) => !l.includes("deps.fetch ?? globalThis.fetch"));
    expect(real.filter((l) => !l.includes("fetchImpl(JWKS_URL,"))).toEqual([]);
    expect(real.length).toBe(1);
    expect(src.match(/https?:\/\/[^\s"'`]+/g)?.filter((u) => u.includes("well-known"))).toEqual(["https://token.actions.githubusercontent.com/.well-known/jwks"]);
    expect(src).toContain('redirect: "error"');
  });
  it("is imported only by the two that check a GitHub token", () => {
    const users = ["packages/core/src", "apps/web/src", "packages/sdk/src", "packages/mcp/src", "extensions", "ee"].flatMap((d) => sources(join(root, d)))
      .filter((f) => /from\s+["'][^"']*showcase-oidc-keys["']/.test(readFileSync(f, "utf8"))).map((f) => relative(root, f));
    expect(users).toEqual(["packages/core/src/github-connect-token.ts", "packages/core/src/showcase-oidc.ts"]);
  });
});

describe("the ways out of a Showcase-only Installation", () => {
  const found = ["packages/core/src", "apps/web/src", "extensions", "ee", "packages/feed-usage/src", "packages/sdk/src", "packages/extension-kit/src", "packages/feed-kit/src", "packages/feed-sql/src", "packages/feed-github/src", "packages/mcp/src", "packages/pack/src", "packages/showcase/src", "docker"].flatMap((d) => sources(join(root, d)))
    .filter((f) => wayOutLines(readFileSync(f, "utf8")).length > 0).map((f) => relative(root, f)).sort();
  it("are each classified: how does a new one end in the Outbox or get refused?", () => {
    expect(found.filter((f) => !(f in KEPT_BY))).toEqual([]);
  });
  it("have no entry left over", () => {
    expect(Object.keys(KEPT_BY).filter((f) => !found.includes(f))).toEqual([]);
  });
  it("name, for a locking file, a source that asks the switch near each way out", () => {
    const bare = Object.entries(KEPT_BY).filter(([, v]) => v.lock).map(([f]) => f).filter((f) => unguardedLines(readFileSync(join(root, f), "utf8")).length > 0);
    expect(bare).toEqual([]);
  });
});
