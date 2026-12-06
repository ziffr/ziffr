# 0075 Real WhatsApp: each Workspace brings its own Meta account

**Status:** building; tickets 2-7 built on branch feat/0075-whatsapp, ticket 1 (real Meta account) open (#2109). **Tracking issue:** grows out of #6.

## Problem Statement

Many people Ziffr asks for numbers live in WhatsApp, and today it is only simulated (#6): a Delivery "by WhatsApp" is recorded in the Outbox and nobody receives it. Unlike email, Slack and Telegram, WhatsApp costs money per message: Meta charges the business that sends for each delivered template, and for free-form messages beyond 1,000 a month per number ([Pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing)). Whoever runs Ziffr should not have to pay for the messages of the Workspaces on it.

## Solution

A real WhatsApp Connector in which Ziffr provides the technical connection and nothing else. Each Workspace connects its own Meta app, WhatsApp Business account and phone number; Meta bills that account. No Installation, hosted or self-hosted, holds a WhatsApp number or credential of its own, so there is nothing a message could be billed to except the Workspace's account.

An Owner or Admin prepares the account at Meta, pastes the App ID, app secret and access token into Ziffr and presses **Connect**. Ziffr finds the account and number, sets up the webhook, submits the message templates and shows what is still missing. People link themselves by sending a one-time code to the number. Prompts, reminders, questions, tasks and replies then reach them in WhatsApp, and their answers come back.

This is the manual route. A one-click setup (Meta's Embedded Signup) is a later decision.

## User Stories

1. As an Owner or Admin, I want to connect our own WhatsApp number with three values from Meta, so that setup needs as little copying as possible.
2. As an Owner or Admin, I want Ziffr to say exactly what is missing (permission, publishing, number, template, payment method) and link to the page at Meta that fixes it.
3. As an Owner or Admin, I want to read before connecting that Meta charges our account, and to set the most messages Ziffr may send a month.
4. As an Owner or Admin, I want to disconnect, so that Ziffr stops sending and forgets our credentials.
5. As a member or Contact, I want to link my WhatsApp myself with one tap, so that nobody can have Ziffr message a number I did not choose.
6. As a Submitter, I want a Prompt in WhatsApp and to answer with the number, so that it is recorded without opening Ziffr.
7. As a Metric owner, I want questions, tasks, reminders and replies on WhatsApp, and an answer to land in the Thread.
8. As anyone getting Prompts and reminders on WhatsApp, I want to stop them from the chat.
9. As an Owner, I want to see in the Outbox whether a WhatsApp message was sent, is waiting or failed.
10. As whoever runs an Installation, I want no way for a Workspace's messages to cost me money.
11. As a Workspace that connects nothing, and as a demo visitor, I want Ziffr to work as before and send nothing.

## Implementation Decisions

### Who pays

- **Per Workspace only.** There is no environment variable or Installation Setting for a WhatsApp credential or number, no shared number, no fallback and none for trials. One code path serves hosted and self-hosted Ziffr.
- **No reselling.** Ziffr is not a Meta Solution Partner or Tech Provider here: it extends no credit line and bills no messages.
- **Meta's Cloud API directly**, no provider such as Twilio, which would add its own price. Calls go only to `https://graph.facebook.com` at a pinned API version (or `ZIFFR_WHATSAPP_API_URL`, for tests), never to an address taken from data.
- **Never chosen automatically.** A Prompt goes by WhatsApp only where the person or the team default chose it. It is never the way Ziffr falls back to when another fails, because it costs money.
- **Said where it is turned on.** The connect form and the Connectors page say: "Meta charges your WhatsApp Business account for these messages. Ziffr adds nothing." Ziffr states no prices, which change; it links Meta's price page.
- **A monthly cap per Workspace**, set by an Owner or Admin: 500 messages a calendar month by default, counting every message Ziffr sends, hints and confirmations included. At the cap, messages wait, and Owners and Admins are told once.

### What an Owner or Admin does at Meta

The guide lists it, and Ziffr checks what it can:

1. Create a business portfolio and an app with the WhatsApp use case.
2. Add a phone number and verify it by code.
3. Add a payment method.
4. Create a system user, give it the app and the WhatsApp account, and make a token with `business_management`, `whatsapp_business_messaging` and `whatsapp_business_management`, and full control of the app ([Access tokens](https://developers.facebook.com/documentation/business-messaging/whatsapp/access-tokens), [Get started](https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started)).
5. Publish the app. Meta says some webhooks are not sent to an app in development mode, and publishing needs an icon, a privacy policy address and a data deletion address.

### Connecting

- **Three values:** App ID, app secret, system user access token.
- **Checking them.** Ziffr calls `debug_token` with the app token (`app id|app secret`), which proves the three belong together and names the granted permissions and the account ids. Where Meta names no account id, Ziffr asks for the WhatsApp Business Account ID. It lists the account's numbers (`GET /{waba-id}/phone_numbers`); with more than one, the person picks. A number not yet registered is registered with a six-digit PIN the person sets ([Registration](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-phone-numbers/registration)).
- **One Workspace per app and per number** on an Installation: an app has one webhook, and an incoming message must name one Workspace.
- **At rest.** The app secret and token are sealed with the Workspace Key, as Slack's bot token is, and die with the Workspace. No loader returns them and no page shows them again.
- **Webhook.** The address is `<site>/api/whatsapp/updates/<key>`, with a random key per connection. Ziffr subscribes the app to the account and sets the address as a **webhook override on that account**: `POST /{waba-id}/subscribed_apps` with `override_callback_uri` and `verify_token` ([Webhook overrides](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/override)). The app's own webhook is not touched, so the person pastes nothing into the App Dashboard. The override covers the `messages` field, which is all Ziffr needs; template status is polled. If Meta refuses it (see Open Questions), Ziffr shows the address and verify token to paste into the App Dashboard and checks that Meta's verification request arrived. WhatsApp therefore needs `ZIFFR_SITE_URL` with a public `https` address and `ZIFFR_SECRETS_KEY`; without them it stays simulated.
- **A checklist that stays.** The Connectors page shows credentials, number, webhook, templates and last successful send, each as done or as what to fix.
- **Disconnecting** deletes the sealed credentials, unsubscribes the app where Meta still lets Ziffr, and fails queued WhatsApp Deliveries with "WhatsApp is not connected". People's links are kept for a reconnection of the same number.

### Linking a person

- **Only the person links themselves**, as on Telegram (spec 0016). **Connect WhatsApp** opens a chat with the Workspace's number with a one-time code already typed (`https://wa.me/<number>?text=<code>`); they press send. The code is 32 random bytes, stored only as a hash, valid ten minutes, bound to the person and Workspace.
- This proves the number, records their agreement to be messaged ([Opt-in](https://developers.facebook.com/documentation/business-messaging/whatsapp/getting-opt-in)) and opens the 24-hour window, so the confirmation costs no template.
- **Contacts** link from their personal form page and confirm by email, with the same rules and limits as on Telegram. A phone number the Workspace typed in never sends anything by itself.
- Ziffr stores Meta's user id for the person and the phone number where Meta gives one, sealed like a Contact's details. Meta may leave the number out.
- **Unlinking:** Disconnect on the Connectors page, or sending `STOP ALL` in the chat.

### Sending

- **The shared queue**, as for email, Slack and Telegram: retries after 1, 2, 4 and 8 minutes, five attempts, claimed in the database under the monthly cap, 20 an hour per recipient and 300 a day per sender.
- **Free text inside the window, a template outside it.** If the person wrote in the last 24 hours, Ziffr sends the same wording Telegram gets. Otherwise it sends a template. This is also the cheaper choice for the Workspace, since utility templates are charged inside the window too.
- **Three templates, submitted by Ziffr** through `POST /{waba-id}/message_templates`, category utility, in English: a Prompt (question, Metric, period, form link), a reminder, and news about a question, task or reply (kind, Metric, link). Prompt and reminder carry a quick reply **Stop these**. Values put into a template are stripped of line breaks and tabs and cut to Meta's lengths.
- **Status and category** are read with `GET /{waba-id}/message_templates` when the page is opened and by the delivery job, so they do not depend on webhooks. Until a template is approved, Deliveries that need it wait and the page says so. A template Meta classes as marketing is not sent until an Owner or Admin allows it, because it costs more ([Categorization](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/template-categorization)).
- **Errors in plain words.** A missing payment method (`131042`), a refused token and Meta's own sending limit (250 people a day for an unverified business, [Limits](https://developers.facebook.com/documentation/business-messaging/whatsapp/messaging-limits)) show on the Connectors page and in the Outbox. They are not retried until fixed.

### Receiving

- A request counts only if `X-Hub-Signature-256` is the HMAC-SHA256 of the raw body with that connection's app secret, compared in constant time, and the account and number ids in it match the connection. Bodies are capped at 3 MB. Each message is claimed by its id first, so Meta's retries (up to seven days) change nothing ([Webhooks](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/create-webhook-endpoint)). A verification `GET` is answered only with the connection's verify token.
- A message is taken only from a linked person. A quoted reply or button press names its Delivery (`context.id`) and goes through the shared reply routing: within 30 days, at most 20 per Delivery, a value through `submitValue` with Source `whatsapp`, text into the Thread, "Correction: 1234" as a proposed Correction.
- **A plain number without quoting** is taken when exactly one Prompt to that person is open; the answer names the Metric and period it was recorded for. With none or several open, Ziffr asks them to reply to the message they mean. People rarely quote in WhatsApp, so requiring it would lose most answers.
- **No Approvals by WhatsApp.** The Workspace's Owner or Admin holds the app secret that signs incoming messages, so could forge one in an Approver's name. An approval task arrives with a link and is decided in Ziffr. A forged value remains possible for whoever holds the secret; the guide and threat model say so.
- **Stop these** works like Telegram's: per person and Workspace, WhatsApp only, and the Metric owners are told.

### The rest

- **A Source too:** `whatsapp`, which a Metric takes or not like any other. New Metrics take it; a Metric that takes answers by Slack, Telegram or email takes it too (new migration).
- **Simulated stays** for a Workspace without a connection and for the demo, with the page that lets you play the other side. `whatWorksHere` says which it is.
- **Trial Workspaces** may connect their own account; the trial rules on whom they reach stay (Contacts simulated).
- **Data:** new tables are classified for the interactive demo and included in the inventory of what holds a person. Processed message ids are deleted after 31 days.
- **Glossary and docs:** **Connector** and **Outbox** name WhatsApp among the real ones. New `docs/guides/whatsapp.md`; user guide chapters 04, 16 and 17; threat model with Meta as a trust boundary, including that Meta reads the messages; release note.

## Testing Decisions

- The core is tested against the database with a fake Graph API: a local HTTP server that answers the calls above and records them. No internal function is mocked, and CI never calls Meta.
- Connecting: good values store sealed credentials; a Member, mismatched values, a missing permission and an app or number connected elsewhere are refused; credentials open only for their Workspace.
- Cost: nothing is sent without a connection, in the demo, over the cap, with a marketing template not allowed, or by fallback.
- Linking: a fresh code links once; an expired, used or other Workspace's code is refused; a typed phone number reaches nobody.
- Sending: free text inside the window and a template outside it; queued, sent, failed, waiting; payment and limit errors.
- Receiving: bad or missing signature, another connection's secret, wrong ids, oversize and repeated messages are refused; a quoted reply, a lone number with one open Prompt, none and several; no approval is taken.

## Tickets

1. **Try it with a real Meta account** (a person, with Meta's test number and no payment method, so nothing can be charged): the open questions below; the answers are written into this spec.
2. Connecting and disconnecting: sealed credentials, checks, number, checklist, fake Graph API. Needs 1.
3. Webhook and linking: signature, dedupe, codes, Contacts' email confirmation. Needs 2.
4. Templates: submitting, status, category, marketing permission. Needs 2.
5. Sending: queue, window, cap, errors, Source, Delivery Preferences. Needs 3 and 4.
6. Receiving: reply routing, the lone number, Stop these. Needs 5.
7. Docs, threat model, release note and a security review of the whole spec. Needs 6.

Until ticket 6 is merged, an Installation offers the real connection only with `ZIFFR_WHATSAPP_PREVIEW=1`, so nothing half built is switched on.

## Out of Scope

Embedded Signup; any number or credential shared by an Installation; billing for messages; marketing messages; groups; images, files, voice messages and Flows; languages other than English; adding a phone number to an account from inside Ziffr; ticket systems.

## Open Questions (ticket 1)

- **Webhook by API.** Re-read 6 December 2026: the documented route is the per-account override above, not `/{app-id}/subscriptions`. Ticket 1 confirms it with a real account (verification request arrives, a message arrives signed with the app secret). The fallback is pasting two values.
- **App Review.** Meta says a business using the API for itself needs no app review or advanced access. Meta's permissions page (re-read 6 December 2026) says a direct developer who only touches their own business data needs no App Review or Advanced access; an app serving other businesses' data does. Confirm that an own app with Ziffr as the software counts as the first, also on hosted Ziffr, where Ziffr holds the token. If Meta decides otherwise, the hosted case needs Tech Provider status (free, but business verification and App Review), and a self-hosted Installation is unaffected.
- **Template category.** Submit the three templates and see whether Meta accepts them as utility.
- **Test number.** Whether it is still free and how many recipients it allows; not found in the pages read.
- **Meta's rules not yet checked:** the `wa.me` pre-filled code, limits on template values, the largest webhook body, unsubscribing, and Meta's policy terms for software that connects other businesses' accounts.

## Further Notes

- Meta's documentation was read on 30 November and again on 6 December 2026 (search summaries only; Meta's pages need a browser to read in full). Meta bills per delivered message since 1 July 2025, and service replies are charged per message again from 1 October 2026; whether 1,000 a month stay free is stated differently by third parties, so Ziffr states no allowance and keeps its own monthly cap. The Graph API version appears as v26.0 and v27.0 across Meta's pages; pin the current one when building and check it in ticket 1.
