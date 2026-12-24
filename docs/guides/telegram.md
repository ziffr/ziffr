# Telegram

Ziffr can ask you for numbers in Telegram and take your replies. Use it for people who live on their phone, including Contacts with no sign-in. Nobody needs an account with anyone but Telegram.

Telegram can read what its bots send and receive (bot chats are not end-to-end encrypted). Turn it on only for numbers you are willing to share with Telegram.

## Turn it on in a workspace

You need to be an Owner or Admin.

1. Open [Connections](https://app.ziffr.net/connectors/apps/telegram) and choose Telegram.
2. Choose **Turn on**.

Ziffr checks the bot with Telegram and tells it where to send answers. If that fails, Telegram stays off and the page says why. **Turn off** stops all Telegram messages in the Workspace at once and keeps who connected. No Telegram entry means this Ziffr has no bot yet ([setup](#for-whoever-runs-the-installation)).

## Connect your own Telegram

A bot cannot write first and Telegram cannot look people up, so everyone connects once per Workspace.

1. On the Telegram page under **Connections**, choose **Connect Telegram**.
2. Choose **Open Telegram**, then **Start** in Telegram, within ten minutes.
3. Choose Telegram for your messages under [Your channels](https://app.ziffr.net/settings/deliveries), unless the team default already uses it.

Ziffr emails you that the account is connected, with a button that disconnects it without signing in.

**A Contact** (no sign-in):

1. On the personal form page, choose **Connect Telegram**, then **Open Telegram** and **Start**. The bot shows a four-digit number.
2. Open the link in the email Ziffr sends to the address the Workspace keeps for you (within 30 minutes).
3. Type the number and choose **Confirm**.

If your reverse proxy writes access logs, leave out the paths under `/api/confirm-telegram/` and `/api/disconnect-chat/`: these links carry a secret.

Three wrong numbers end the request. At most three such emails go to a Contact in an hour and five in a day. This needs [email](email.md), an address for the Contact, and no trial Workspace. A form cannot replace or disconnect a connected Telegram.

To stop everything, send `/stop` to the bot, block it, or (members) choose **Disconnect** on the Connections page. Someone who leaves the Workspace gets nothing more.

## Answer a message

**Reply** to the message: swipe it left, or press and hold it and choose Reply.

| Message | What you do |
| --- | --- |
| A Prompt for a number | Reply with the number, such as "52" |
| A question or task | Reply in words. A line "Correction: 52" proposes a Correction. |
| An approval task | Choose **Approve**. Only the Approver it went to can. |

The value is recorded under the Metric's In-period Aggregation, Locks and Approvals. A Metric that does not take values by Telegram answers with the form link. A reply counts only from the connected account, within 30 days, at most twenty times per message. A message that replies to nothing is never taken as the answer to a Prompt. The bot answers one account at most ten times a minute. Messages are plain text.

## Send a number without being asked

You can also speak the number with the microphone on your phone's keyboard, then check the text and send it. Do not record a voice message: Ziffr does not read sound clips. See [Say it instead of typing it](../user-guide/11-adding-values.md#say-it-instead-of-typing-it).

1. Open your private chat with the bot.
2. Type the Metric and the number, such as "Average order value 52", and send.
3. Ziffr answers with what it recorded and the new total, with an **Undo** button. When it is unsure, it asks with buttons.

This is **Quick add**. It works for Metrics you submit values to that take Telegram, and also answers your own open request for that period. An Owner or Admin can switch it off under **Workspace**, then **General**: **Let people send values without being asked**. If a short name and one number fit no Metric and you may create Metrics, Ziffr offers to make one that only you see, and makes it only when you choose **Yes, create it** ([details](../user-guide/11-adding-values.md#sending-a-value-unasked)).

You can also speak the number with the microphone on your phone's keyboard, then check the text and send it. Do not record a voice message: Ziffr does not read sound clips. See [Say it instead of typing it](../user-guide/11-adding-values.md#say-it-instead-of-typing-it).

## Ask about your numbers

In your private chat with the bot, ask "how are we doing?", ask what is waiting for you, ask a colleague, or set your Away dates ("/away until Friday", "I'm back"). See [Ask Ziffr in chat](../user-guide/06-connecting.md#ask-ziffr-in-chat).

Connected the same Telegram in several Workspaces? `/workspace` shows and changes where your numbers go ([details](../user-guide/06-connecting.md#chat-apps-when-you-are-in-several-workspaces)).

## Stop Prompts and reminders

1. Choose **Stop these on Telegram** under a Prompt or reminder.

The Metric owners are told. Questions, tasks and replies still arrive. **Get them on Telegram again** on the Connections page undoes it.

## Keep it safe

- A connected account can receive your messages and answer them, approvals included. Turn on Telegram's **two-step verification** (Settings, Privacy and Security).
- One bot serves every Workspace on an installation. It names the Workspace and person each chat is connected for.

## For whoever runs the Installation

Set up Telegram once for the whole Installation. Hosted customers have nothing to do here.

### 1. Make the bot

Every Installation uses a bot of its own.

1. In Telegram, open **@BotFather** and send `/newbot`.
2. Give it a name people will see, such as "Acme Ziffr", and a username ending in `bot`, such as `acme_ziffr_bot`.
3. Copy the **token** BotFather answers with, such as `7000000001:AAF…`. Keep it secret: whoever has it can send and read as the bot.
4. Optional: with `/setdescription` and `/setuserpic`, help people recognise the bot. For the picture use [`ziffr-telegram-bot.png`](../../apps/web/public/brand/ziffr-telegram-bot.png) (640 by 640). The settings page offers it too; see [docs/brand](../brand/README.md).

Telegram has one bot and one picture for every Workspace, so messages cannot carry a Workspace's own logo there.

### 2. Give Ziffr the token

On the page (easiest):

1. As an Installation Admin, open **Installation settings** ([`/installation`](https://app.ziffr.net/installation), see the [user guide](../user-guide/29-installation-settings.md)).
2. Paste the token under **Telegram** and choose **Save**.
3. Ziffr asks Telegram whether the token belongs to a bot, stores nothing Telegram refuses, tells Telegram where to send answers, and shows "Saved: @acme_ziffr_bot".

- If Telegram cannot be told, the token is still saved and the page says so. **Check Telegram** tries again and shows Telegram's last error.
- **Remove** tells Telegram to stop sending to Ziffr. Replacing the token does the same for the old bot.
- Ziffr seals the token with `ZIFFR_SECRETS_KEY` and never shows it again. No restart is needed.

Then choose **Test Telegram** on the same page to prove both directions:

1. Open the link it shows and choose **Start** in Telegram. A test message arrives.
2. Reply to it with a number.
3. The page shows "Tested …: message sent, answer received".

The link works once, for ten minutes, only for the admin who made it. It connects nobody to a Workspace. An admin can run five tests an hour.

You can also use the server's settings instead, which win over the page:

```sh skip="settings from a Telegram bot"
ZIFFR_SITE_URL=https://ziffr.example.com
ZIFFR_TELEGRAM_BOT_TOKEN=<the token from BotFather>
ZIFFR_SECRETS_KEY=$(openssl rand -base64 32)
```

- `ZIFFR_SITE_URL` must be a public `https` address: Telegram sends every answer to `https://ziffr.example.com/api/telegram/updates`.
- `ZIFFR_SECRETS_KEY` is the key Slack uses too; keep it if it is already set.
- If you change the token or the key, tell Telegram again: save the token on the page, choose **Check Telegram** there, or turn Telegram on again in a Workspace ([Turn it on in a Workspace](#turn-it-on-in-a-workspace)).
- With Docker Compose, put the token in the `.env` file next to `compose.yml` (see [docker/README.md](../../docker/README.md)); `ZIFFR_SITE_URL` comes from `ZIFFR_DOMAIN` there.
- `ZIFFR_TELEGRAM_API_URL` is only for a Bot API server of your own. Otherwise Ziffr talks only to `https://api.telegram.org`.

### Trying it locally

Telegram cannot reach `localhost`. Use one of two ways:

- Polling, with no public address: set `ZIFFR_TELEGRAM_POLLING=1` and `ZIFFR_JOB_SECRET` (at least 32 characters) in `.env.local`, run `pnpm dev`, and in a second terminal run `pnpm telegram:poll`.
- A tunnel to `localhost:3000`, such as `cloudflared`, with its `https` address as `ZIFFR_SITE_URL`.

## Related

- [Chat apps](chat-apps.md)
- [Your channels](../user-guide/06-connecting.md)
- [Installation settings](../user-guide/29-installation-settings.md#telegram)
