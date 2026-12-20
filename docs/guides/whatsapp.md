# WhatsApp

Ziffr can send Prompts, reminders, questions, tasks and replies by WhatsApp and take the answers ([spec 0075](../specs/0075-real-whatsapp.md)). It is a **preview**: it is offered only on an Installation that switched it on (`ZIFFR_WHATSAPP_PREVIEW=1`, see [For whoever runs the Installation](#for-whoever-runs-the-installation)).

> **Status.** Walked through against a real Meta account: **not yet** (ticket #2109, Try WhatsApp with a real Meta account). Meta changes its screens; where a step differs, trust Meta's page and tell us. Everything here describes what Ziffr's code does and what Meta's documentation says. The list under [Not yet confirmed](#not-yet-confirmed) says what still has to be tried.

## For a Workspace Owner or Admin

If your Connections page has no WhatsApp box, the preview is not switched on for this Ziffr ([see below](#for-whoever-runs-the-installation)).

### Who pays

- **Ziffr provides the connection only.** Each Workspace brings its own Meta business account, its own WhatsApp Business account and its own phone number. **Meta charges your WhatsApp Business account** for the messages. Ziffr resells nothing, adds nothing and holds no number or credential of its own, hosted or self-hosted, so nobody running an Installation pays for a Workspace's messages.
- **Ziffr states no prices**, because Meta changes them. See [Meta's pricing page](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing). The Connections page says: "Meta charges your WhatsApp Business account for these messages. Ziffr adds nothing."
- **A monthly cap per Workspace** keeps a mistake from becoming a bill. The default is 500 messages a calendar month; an Owner or Admin changes it. Every message Ziffr sends counts, hints and confirmations too. At the cap messages wait in the Outbox, and the Owners and Admins are emailed once a month.
- **WhatsApp is never a fallback.** A Prompt goes by WhatsApp only where the person chose it, or the team default did. When another way fails, Ziffr does not turn to WhatsApp.

### 1. Prepare the account at Meta

Do this once, as someone who can administer the company's Meta business account. Meta's pages change; the names below are the ones Meta's documentation uses. Meta's own [Get started](https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started) page is the reference.

1. Open [Business settings](https://business.facebook.com/settings) and create a **business portfolio** for the company, or choose the one you have.
2. Open the [App Dashboard](https://developers.facebook.com/apps) and choose **Create app**.
3. Give the app a name, connect it to the business portfolio, and choose the **WhatsApp** use case.
4. In the app, open **WhatsApp**, then **API Setup** (Meta's wording may differ) and **Add phone number**. Enter the number you want people to write to and verify it with the code Meta sends. Use a number that is not already in the WhatsApp app, or Meta will ask you to delete that account first.
5. Add a **payment method** to the WhatsApp Business account (in Business settings, or in WhatsApp Manager under Billing). Without one Meta stops sending messages beyond its free test allowance.
6. In [Business settings](https://business.facebook.com/settings), open **Users**, then **System users**, and choose **Add**. Name it, for example "Ziffr", and give it the **Admin** role.
7. Choose **Add assets**. Under **Apps**, select your app and give the system user **Full control**.
8. In the same dialog, under **WhatsApp accounts**, select the WhatsApp Business account and give the system user full control too.
9. Choose **Generate token**, select your app, and tick all three permissions: `business_management`, `whatsapp_business_messaging` and `whatsapp_business_management`. Choose the longest lifetime Meta offers ("never expires" where it is offered). Copy the token now: Meta shows it once. Meta describes this in [Access tokens](https://developers.facebook.com/documentation/business-messaging/whatsapp/access-tokens).
10. In the App Dashboard, open **App settings**, then **Basic**. Copy the **App ID** and, with **Show**, the **App secret**.
11. Optional, and Meta may require it: some of Meta's notifications are not sent to an app that is still in development mode. Publishing needs an icon, a privacy policy address and a data deletion address. Whether Ziffr needs the app to be published is one of the things still to confirm.

Keep the token and the app secret secret: whoever has them can send as your number.

### 2. Connect it in Ziffr

An Owner or Admin opens **Connections** and finds the **WhatsApp** box.

1. Paste the **App ID**, the **App secret** and the **System user access token**.
2. If Meta does not say which WhatsApp Business account the token belongs to, Ziffr asks for the **WhatsApp Business Account ID**. It is the number shown in WhatsApp Manager and under **WhatsApp**, **API Setup** in the App Dashboard.
3. If the account has several phone numbers, choose the **Number to use**.
4. If the number is not yet registered for the Cloud API, Ziffr asks for a six-digit **PIN**. Set one now and keep it; if the number has one already, enter that.
5. Choose **Connect WhatsApp**.

Ziffr asks Meta whether the three values belong together and what the token may do, finds the account and the number, tells Meta where to send answers (the **webhook**), and submits its message templates. The secrets are sealed for the Workspace; no page shows them again.

One Meta app and one phone number serve **one Workspace** on an Installation, because an incoming message must name its Workspace.

#### The checklist

After connecting, the box lists what is done and what is left. Each open item says what to do.

| Item | What it means | If it is open |
| --- | --- | --- |
| **Meta accepts the app and the token** | The token still works. | "Meta no longer accepts the token." Make a new token for the system user (step 9) and connect again. |
| **Number** | The number Ziffr sends from. | |
| **Meta sends answers to Ziffr** | The webhook is set. | If Meta did not take the address, the box shows a Callback URL and a Verify token. In the App Dashboard, under **WhatsApp**, **Configuration**, paste them into the webhook fields. |
| **Templates** | Meta approved Ziffr's three templates. | See [Templates](#templates). Waiting is normal for a while. |
| **Last message sent** | The last send worked. | Shows Meta's reason in plain words, see below. |

#### What the messages say when something is wrong

Ziffr keeps Meta's reason in plain words, on the Connections page and in the Outbox. Meta's own wording is not kept, as it can name people or settings.

- **"The App ID, the app secret and the token do not belong together."** One of the three was copied from another app. Check each against the App Dashboard.
- **"The token is missing ... Make a new token for the system user with all three permissions."** Redo step 9 with `business_management`, `whatsapp_business_messaging` and `whatsapp_business_management`.
- **"The token does not give access to that WhatsApp Business Account."** Give the system user the account (step 8).
- **"That WhatsApp account has no phone number yet."** Add and verify a number (step 4), then connect again.
- **"That number does not belong to the WhatsApp account."** The number's ID is a number from WhatsApp Manager, not the phone number itself.
- **"That app is already connected to another Workspace here"** (or the number). One app and one number serve one Workspace. Disconnect it there first.
- **"Meta did not accept the six-digit PIN."** Use the PIN the number already has, or set a new one if it has none.
- **"Meta refused the access token."** The token was revoked or expired. Make a new one and connect again.
- **"Meta says this token may not do that."** The system user lacks full control of the app, the WhatsApp account, or one of the permissions.
- **"Meta stopped the messages: the payment method ... is missing or was refused."** Fix it in WhatsApp Manager under Billing. Ziffr tries again within the hour. (This is Meta's error 131042.)
- **"That number is not on WhatsApp, or it has not accepted WhatsApp's terms."** Meant for one person's message; nothing was sent to them.
- **"Meta's own sending limit is reached."** Meta limits how many people a business may start a conversation with in a day (250 for a business that Meta has not verified; see [Meta's limits](https://developers.facebook.com/documentation/business-messaging/whatsapp/messaging-limits)). Ziffr tries again later. Verifying the business with Meta raises the limit.
- **"Meta asks Ziffr to slow down."** Try again in a few minutes.
- **"Meta did not answer."** Meta was unreachable; try again.
- **"Waiting: this month's WhatsApp limit is reached."** The monthly cap. Raise it with **Save the cap** if you want more.

Errors about the token or the payment method are not retried until fixed; the box then says the connection needs attention.

#### Disconnecting

**Disconnect WhatsApp** deletes the sealed credentials, takes the app off the account at Meta where Meta still lets it, and fails queued WhatsApp messages with "WhatsApp is not connected". People's links are kept for a reconnection of the same number.

### Templates

WhatsApp only lets a business write first with a **message template** that Meta approved. Ziffr submits three, in English, as the **utility** category: one for a Prompt (the question, Metric, period and form link), one for a reminder, and one for news about a question, task or reply (kind, Metric and link). Prompts and reminders carry a quick reply **Stop these**. Only Ziffr's own form link is put into a template, never a link someone typed.

- Ziffr reads each template's state back from Meta when the Connections page is opened and in the delivery job, so it does not depend on webhooks. A message that needs a template waits until it is approved; the page says "waiting for Meta".
- **Submit again** sends them again, for instance after Meta stopped one.
- **Allow templates Meta classes as marketing.** Meta may classify a template as marketing, which costs more. Ziffr does not use such a template until an Owner or Admin ticks this. Off by default.

### Who gets messages

Everyone links their own number, once per Workspace. Nobody can link someone else, and a phone number a Workspace typed in never sends anything by itself.

- **Members** open **Connections**, choose **Connect WhatsApp** in the WhatsApp box and then **Open WhatsApp**, which opens a chat with the Workspace's number with a one-time code already typed. They press send within ten minutes and reload the page. The code is 32 random bytes, kept only as a hash, tied to the person and the Workspace. This proves the number, records their agreement to be messaged and opens the 24-hour window, so the confirmation costs no template.
- **Contacts** (no login) connect from their personal form page and confirm by an email to the address the Workspace keeps for them, with the same rules and limits as on [Telegram](telegram.md). That needs mail set up ([email guide](email.md)); a trial sends nothing to Contacts.
- **Stopping.** A member chooses **Disconnect** in the WhatsApp box, or sends `STOP ALL` in the chat.
- **Stop these.** The quick reply under a Prompt or a reminder (or the words "Stop these") stops Prompts and reminders on WhatsApp for that person in that Workspace and WhatsApp only. The Metric owners are told. Questions, tasks and replies still come.

Meta may leave a person's phone number out of what it sends. Ziffr keeps Meta's id for the person and the number where Meta gives it, sealed like a Contact's details.

### The 24-hour window

WhatsApp lets a business answer with free text for 24 hours after the person last wrote. Inside the window Ziffr sends the same wording Telegram gets; outside it Ziffr sends a template. People who answer or send `STOP ALL` open the window, so a conversation that goes on costs no template.

### Ask Ziffr in the chat

Once your WhatsApp is linked, you can ask Ziffr in your own chat with the Workspace's number: `how are we doing`, `my week`, `help`, a Metric with a month such as `revenue august`, or `undo`. The answer shows only what you may see in Ziffr and comes as ordinary text, inside the 24 hours after you wrote, so it needs no template. It is part of the preview, like the rest of WhatsApp. Under an answer Ziffr may offer follow-up questions: up to three as reply buttons, or as numbers (`Reply: 1 Why did it change? 2 My week`) that you answer by replying to that message with the number. A bare number still answers your one open request, and WhatsApp does not take a value you send unasked (Quick add is not on WhatsApp). A number that is not linked gets one line asking to link first. Where the Workspace added its own Model Key (paid), other questions are answered too.

### What an answer does

- A **quoted reply or a button press** names the message it answers. To a Prompt: the number is recorded with the Source `whatsapp` as if typed in the form, with the Metric's In-period Aggregation, Locks and Approvals. To a question or task: the text goes into the Thread; "Correction: 1234" proposes a Correction. Replies count within 30 days, at most 20 per message.
- **A plain number without quoting** is taken when exactly one Prompt to that person is open. The reply names the Metric and period it was recorded for. With none or several open, Ziffr asks them to reply to the message they mean.
- **No Approvals by WhatsApp.** An approval task arrives with a link and is decided in Ziffr. See [Trust and privacy](#trust-and-privacy) for why.
- A Metric takes values by WhatsApp only if its Sources include **WhatsApp**; new Metrics do. Where it does not, the answer is the form link instead.

### Say it instead of typing it

You can speak a number instead of typing it, with the microphone on your phone's keyboard (dictation). The phone turns your words into text, and Ziffr reads that text like anything you typed.

1. Open your chat with Ziffr's WhatsApp number.
2. Tap the microphone on the keyboard (iPhone: the mic key; Android: the mic on Gboard), say the Metric and the number, for example "Flowers 450", and send.
3. **Do not use the hold-to-record voice message button in WhatsApp.** That sends a sound clip, and Ziffr does not read sound clips.
4. Say the number as digits where you can, and read the text before you send it. Ziffr answers with what it recorded, so you see a mistake at once, and **Undo** takes it back. To answer a Prompt, quote it as you would a typed reply, or send the number alone when only one Prompt is waiting.

More on what Ziffr can read, such as decimals, currency words and several values in one message: [Say it instead of typing it](../user-guide/10-metrics.md#say-it-instead-of-typing-it).

### Trust and privacy

- **Meta reads what is sent.** Messages go through Meta's servers. Turn WhatsApp on only for numbers you are willing to share with Meta.
- **Credentials.** The app secret and token are sealed per Workspace and die with it. On hosted Ziffr, Ziffr holds each customer's token in that sealed form, so its security matters to every Workspace that connects.
- **Incoming messages are signed with the app secret.** Ziffr accepts a request only if its signature is the HMAC-SHA256 of the body with that connection's secret, and the account and number in it match; bodies over 3 MB are refused; each message id is claimed first, so Meta's retries change nothing.
- **The Owner or Admin who connects holds the app secret**, so could forge an incoming message in anyone's name. That is why WhatsApp never decides an Approval. A forged value remains possible for whoever holds the secret.
- **Each person's own phone is trusted.** Whoever takes over a linked number receives that person's messages and can answer them.

## For whoever runs the Installation

WhatsApp needs, in the server's settings:

```sh skip="settings for the WhatsApp preview"
ZIFFR_SITE_URL=https://ziffr.example.com
ZIFFR_SECRETS_KEY=$(openssl rand -base64 32)
ZIFFR_WHATSAPP_PREVIEW=1
```

- `ZIFFR_SITE_URL` must be a public `https` address: Meta sends answers to `https://ziffr.example.com/api/whatsapp/updates/<key>`, with a random key per connection. Without it, or without `ZIFFR_SECRETS_KEY` (the key Slack and Telegram use too; keep it if it is set), the box says why WhatsApp is not available and it stays simulated.
- `ZIFFR_WHATSAPP_PREVIEW=1` offers the real connection. Without it nothing is offered, so nothing half built is on. Remove it when the preview ends.
- There is no setting for a WhatsApp number or credential: each Workspace brings its own. Nothing is sent without a connection, in the demo, over the cap or by fallback; a Workspace that connects nothing works as before, with messages only recorded in the Outbox.
- Ziffr talks only to `https://graph.facebook.com` at a pinned API version (`ZIFFR_WHATSAPP_API_URL` exists for tests). Proxies should not log paths under `/api/whatsapp/updates/`.
- The tests use a fake Graph API and call Meta never.

## Not yet confirmed

These are open until someone walks through the setup with a real Meta account (#2109, Try WhatsApp with a real Meta account):

- **Webhook by API.** Whether Meta accepts the per-account webhook override Ziffr sets (and then sends its verification request and signed messages). If not, Ziffr shows the address and verify token to paste, as in the checklist above.
- **App Review.** Meta's documentation says a business using the API for its own data needs no App Review or Advanced access. Whether this also holds on hosted Ziffr, where Ziffr holds the token, is not confirmed. If Meta decides otherwise, hosted Ziffr needs Tech Provider status; a self-hosted Installation is unaffected.
- **Template category.** Whether Meta accepts the three templates as utility.
- **Test number.** Whether Meta's free test number is still offered and how many recipients it allows.
- **Not yet checked:** the pre-filled code in the `wa.me` link, Meta's limits on template values, the largest webhook body, unsubscribing, and Meta's policy terms for software that connects other businesses' accounts.
- **Meta's prices** are not stated here, and how much stays free each month is stated differently by different sources. Read Meta's page.
