# WhatsApp

Ziffr can ask you for numbers on WhatsApp and take your answers. Use it when the people who report numbers live in WhatsApp.

It is a **preview**, offered only where [whoever runs the Installation](#for-whoever-runs-the-installation) switched it on. It has **not yet** been walked through against a real Meta account (ticket #2109, Try WhatsApp with a real Meta account). Meta changes its screens, so trust Meta's page where a step differs. See [Not yet confirmed](#not-yet-confirmed). No WhatsApp entry under **Connections** means the preview is off here.

## Connect your own number

Everyone links their own number, once per Workspace. Nobody can link someone else.

1. Open **Connections** and choose WhatsApp.
2. Choose **Connect WhatsApp**, then **Open WhatsApp**. A chat with Ziffr's number opens with a code already typed.
3. Send it within ten minutes and reload the page.

A Contact (no sign-in) connects from their personal form page and confirms by an email to the address the Workspace keeps for them, with the same rules and limits as on [Telegram](telegram.md#connect-your-own-telegram). That needs [email](email.md), and a trial sends nothing to Contacts. To stop, choose **Disconnect** (members) or send `STOP ALL` in the chat.

## Answer a message

For example, Ziffr asks for Average order value for December and you reply "52". The reply names the Metric and period it was recorded for.

| Message | What you do |
| --- | --- |
| A Prompt for a number | Quote the message and reply "52", or send "52" alone when only one Prompt is open |
| A question or task | Quote it and reply in words. "Correction: 52" proposes a Correction. |
| An approval task | Open the link and decide in Ziffr. WhatsApp never decides an Approval. |

The In-period Aggregation, Locks and Approvals apply. Replies count within 30 days, at most 20 per message. A Metric takes values by WhatsApp only if its Sources include **WhatsApp** (new Metrics do); otherwise you get the form link. You can speak the number with your keyboard's microphone, but voice messages are not read ([details](../user-guide/11-adding-values.md#say-it-instead-of-typing-it)).

## Stop Prompts and reminders

1. Choose the quick reply **Stop these** under a Prompt or reminder, or send "Stop these".

It stops them on WhatsApp for you in that Workspace, and the Metric owners are told. Questions, tasks and replies still come.

## Set it up for a Workspace

An Owner or Admin does this once. Read who pays first, then prepare the account at Meta and connect it.

### Who pays

- **Ziffr provides the connection only.** You bring your own Meta business account, its own WhatsApp Business account and its own phone number. **Meta charges your WhatsApp Business account** for the messages. Ziffr resells nothing, adds nothing and holds no number or credential of its own, hosted or self-hosted, so nobody running an Installation pays for your messages.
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
7. Choose "Assign assets" (Meta may label it **Add assets**). Under **Apps**, select your app and give the system user **Full control**.
8. In the same dialog, under **WhatsApp accounts**, select the WhatsApp Business account and give the system user full control too.
9. Choose **Generate token**, select your app, and tick all three permissions: `business_management`, `whatsapp_business_messaging` and `whatsapp_business_management`. Choose the longest lifetime Meta offers ("never expires" where it is offered). Copy the token now: Meta shows it once. Meta describes this in [Access tokens](https://developers.facebook.com/documentation/business-messaging/whatsapp/access-tokens).
10. In the App Dashboard, open **App settings**, then **Basic**. Copy the **App ID** and, with **Show**, the **App secret**.
11. Optional, and Meta may require it: some of Meta's notifications are not sent to an app that is still in development mode. Publishing needs an icon, a privacy policy address and a data deletion address. Whether Ziffr needs the app to be published is one of the things still to confirm.

Keep the token and the app secret secret: whoever has them can send as your number.

### 2. Connect it in Ziffr

An Owner or Admin opens **Connections** and finds the **WhatsApp** box. Where your Organisation can have several Workspaces (Ziffr Cloud), an Organisation Admin does this once for all of them. The Owner or Admin of each Workspace then chooses **Use WhatsApp in this Workspace**. Only the Organisation Admin disconnects it, sets the monthly cap and allows marketing templates.

1. Choose **Set up WhatsApp**, then paste the **App ID**, the **App secret** and the **System user access token**.
2. If Meta does not say which WhatsApp Business account the token belongs to, Ziffr asks for the **WhatsApp Business Account ID**. It is the number shown in WhatsApp Manager and under **WhatsApp**, **API Setup** in the App Dashboard.
3. If the account has several phone numbers, choose the **Number to use**.
4. If the number is not yet registered for the Cloud API, Ziffr asks for a six-digit **PIN**. Set one now and keep it; if the number has one already, enter that.
5. Choose **Connect WhatsApp**.

Ziffr asks Meta whether the three values belong together and what the token may do, finds the account and the number, tells Meta where to send answers (the **webhook**), and submits its message templates. The secrets are sealed for the Workspace; no page shows them again.

One Meta app and one phone number belong to one Organisation, or to one Workspace that has none.

#### The checklist

After connecting, open **WhatsApp setup** in the box. It lists what is done and what is left. Each open item says what to do.

| Item | What it means | If it is open |
| --- | --- | --- |
| **Meta accepts the app and the token** | The token still works. | "Meta no longer accepts the token." Make a new token for the system user (step 9) and connect again. |
| **Number** | The number Ziffr sends from. | |
| **Meta sends answers to Ziffr** | The webhook is set. | If Meta did not take the address, the box shows a Callback URL and a Verify token. In the App Dashboard, under **WhatsApp**, **Configuration**, paste them into the webhook fields. |
| **Message templates approved** | Meta approved Ziffr's templates. | See [Templates](#templates). Waiting is normal for a while. |
| **Last message sent** | The last send worked. | Shows Meta's reason in plain words, see below. |

#### What the messages say when something is wrong

Ziffr keeps Meta's reason in plain words, on the Connections page and in the Outbox. Meta's own wording is not kept, as it can name people or settings.

- **"The App ID, the app secret and the token do not belong together."** One of the three was copied from another app. Check each against the App Dashboard.
- **"The token is missing ... Make a new token for the system user with all three permissions."** Redo step 9 with `business_management`, `whatsapp_business_messaging` and `whatsapp_business_management`.
- **"The token does not give access to that WhatsApp Business Account."** Give the system user the account (step 8).
- **"That WhatsApp account has no phone number yet."** Add and verify a number (step 4), then connect again.
- **"That number does not belong to the WhatsApp account."** The number's ID is a number from WhatsApp Manager, not the phone number itself.
- **"That app is already connected to another Workspace here"** (or the number). One app and one number are connected once. Disconnect them there first.
- **"Meta did not accept the six-digit PIN."** Use the PIN the number already has, or set a new one if it has none.
- **"Meta refused the access token."** The token was revoked or expired. Make a new one and connect again.
- **"Meta says this token may not do that."** The system user lacks full control of the app, the WhatsApp account, or one of the permissions.
- **"Meta did not accept one of the values."** Check the App ID, the WhatsApp Business Account ID and the number.
- **"Meta stopped the messages: the payment method ... is missing or was refused."** Fix it in WhatsApp Manager under Billing. Ziffr tries again within the hour. (This is Meta's error 131042.)
- **"That number is not on WhatsApp, or it has not accepted WhatsApp's terms."** Meant for one person's message; nothing was sent to them.
- **"Meta's own sending limit is reached."** Meta limits how many people a business may start a conversation with in a day (250 for a business that Meta has not verified; see [Meta's limits](https://developers.facebook.com/documentation/business-messaging/whatsapp/messaging-limits)). Ziffr tries again later. Verifying the business with Meta raises the limit.
- **"Meta asks Ziffr to slow down."** Try again in a few minutes.
- **"Meta did not answer."** Meta was unreachable; try again.
- **"Waiting: this month's WhatsApp limit is reached."** The monthly cap. Raise it with **Save the cap** if you want more.

Errors about the token or the payment method are not retried until fixed; the box then says the connection needs attention.

#### Disconnecting

**Disconnect WhatsApp** deletes the sealed credentials, takes the app off the account at Meta where Meta still lets it, and fails queued WhatsApp messages with "WhatsApp is not connected". People's links are kept for a reconnection of the same number.

## Templates

WhatsApp only lets a business write first with a **message template** that Meta approved. Ziffr submits three, in English, as the **utility** category: one for a Prompt (the question, Metric, period and form link), one for a reminder, and one for news about a question, task or reply (kind, Metric and link). Prompts and reminders carry a quick reply **Stop these**. Only Ziffr's own form link is put into a template, never a link someone typed.

Where an Organisation shares one number across several Workspaces, Ziffr submits a second version of each of the three that names the Workspace, so six in all. Meta must approve these too. Until then, those messages wait in the Outbox.

- Ziffr reads each template's state back from Meta when the Connections page is opened and in the delivery job, so it does not depend on webhooks. A message that needs a template waits until it is approved; the page says "waiting for Meta".
- **Submit again** sends them again, for instance after Meta stopped one.
- **Allow templates Meta classes as marketing.** Meta may classify a template as marketing, which costs more. Ziffr does not use such a template until an Owner or Admin ticks this. Off by default.

## Ask about your numbers

Once your WhatsApp is linked, you can ask Ziffr in your own chat with the number: `how are we doing`, `my week`, `help`, a Metric with a month such as `revenue august`, or `undo`. The answer shows only what you may see in Ziffr and comes as ordinary text, inside the 24 hours after you wrote, so it needs no template. It is part of the preview, like the rest of WhatsApp. Under an answer Ziffr may offer follow-up questions: up to three as reply buttons, or as numbers (`Reply: 1 Why did it change? 2 My week`) that you answer by replying to that message with the number. A bare number still answers your one open request, and WhatsApp does not take a value you send unasked (Quick add is not on WhatsApp). A number that is not linked gets one line asking to link first. Where the Workspace added its own Model Key (paid), other questions are answered too. You cannot set your Away dates on WhatsApp. You can also see what is waiting for you, ask a colleague: see [Ask Ziffr in chat](../user-guide/06-connecting.md#ask-ziffr-in-chat).

If you are in several Workspaces that share the number, send `workspace` to see them and `switch 2` (or `switch` and a name) to choose where your numbers go. See [Chat apps when you are in several Workspaces](../user-guide/06-connecting.md#chat-apps-when-you-are-in-several-workspaces).

## Trust and privacy

- **Meta reads what is sent.** Messages go through Meta's servers. Turn WhatsApp on only for numbers you are willing to share with Meta.
- **Credentials.** The app secret and token are sealed per Workspace and are deleted with it. On hosted Ziffr, Ziffr holds each customer's token in that sealed form.
- **Incoming messages are checked** against the app secret. Ziffr refuses a message that does not match, and a repeat of one it already took changes nothing.
- **The Owner or Admin who connects holds the app secret.** Choose that person with care. WhatsApp never decides an Approval.
- **Each person's own phone is trusted.** Whoever takes over a linked number receives that person's messages and can answer them.

## For whoever runs the Installation

Set these in the server's settings:

```sh skip="settings for the WhatsApp preview"
ZIFFR_SITE_URL=https://ziffr.example.com
ZIFFR_SECRETS_KEY=$(openssl rand -base64 32)
ZIFFR_WHATSAPP_PREVIEW=1
```

- `ZIFFR_SITE_URL` must be a public `https` address: Meta sends answers to Ziffr there.
- `ZIFFR_SECRETS_KEY` is the key Slack and Telegram use too; keep it if it is already set. Without it, or without the address, the WhatsApp box says why it is not available and WhatsApp stays simulated.
- `ZIFFR_WHATSAPP_PREVIEW=1` offers the real connection. Without it nothing is offered. Remove it when the preview ends.
- There is no setting for a WhatsApp number or credential: each Organisation or Workspace brings its own. Without a connection, messages are only recorded in the Outbox.
- Ziffr talks only to `https://graph.facebook.com`. Your proxy should not log paths under `/api/whatsapp/updates/`.


## Not yet confirmed

These are open until someone walks through the setup with a real Meta account (#2109, Try WhatsApp with a real Meta account):

- **Webhook by API.** Whether Meta accepts the per-account webhook override Ziffr sets (and then sends its verification request and signed messages). If not, Ziffr shows the address and verify token to paste, as in the checklist above.
- **App Review.** Meta's documentation says a business using the API for its own data needs no App Review or Advanced access. Whether this also holds on hosted Ziffr, where Ziffr holds the token, is not confirmed. If Meta decides otherwise, hosted Ziffr needs Tech Provider status; a self-hosted Installation is unaffected.
- **Template category.** Whether Meta accepts the three templates as utility.
- **Test number.** Whether Meta's free test number is still offered and how many recipients it allows.
- **Not yet checked:** the pre-filled code in the `wa.me` link, Meta's limits on template values, the largest webhook body, unsubscribing, and Meta's policy terms for software that connects other businesses' accounts.
- **Meta's prices** are not stated here, and how much stays free each month is stated differently by different sources. Read Meta's page.

## Related

- [Chat apps](chat-apps.md)
- [Your channels](../user-guide/06-connecting.md)
- [Jobs](jobs.md)
