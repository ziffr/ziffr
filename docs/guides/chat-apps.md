# Connect Slack, Teams, Telegram and WhatsApp

Ziffr can ask people for numbers in the chat app they already use, and take the answers there. Set one up when email is not where your team looks. Each app is a **Connection**; until one is connected, its messages are only recorded in the Outbox.

## Connect an app

1. Sign in as an Owner or Admin and open [Connections](https://app.ziffr.net/connectors).
2. Choose the app and follow its guide below.
3. Choose **Send a test message** to check it works.

Then each person can receive Prompts there. For example, Northwind asks for Average order value on Slack, and the person replies "52" in the thread.

## Which app needs what

| App | What a Workspace Owner or Admin does | What whoever runs the Installation does once |
| --- | --- | --- |
| [Slack](slack.md) | Chooses **Add to Slack** (on Ziffr Cloud an Organisation Admin does, then each Workspace switches it on) | Creates a Slack app |
| [Microsoft Teams](teams.md) | Has a Teams administrator upload the app file, then connects with a code | Registers an Azure Bot and gives Ziffr its three values |
| [Telegram](telegram.md) | Turns it on; each person connects their own Telegram | Makes a bot with @BotFather |
| [WhatsApp](whatsapp.md) (preview) | Connects your own Meta account and number (where you have an Organisation, its Admin does, then each Workspace switches it on) | Switches the preview on |

An Owner or Admin works on the **Connections** page of the Workspace. The last column is done once for everyone; on hosted Ziffr its operator does it, so you only need the middle column. If an app is not offered on your Connections page, it is not set up on that Ziffr.

## Once connected

In your direct message with Ziffr you can [ask about your numbers](../user-guide/06-connecting.md#ask-ziffr-in-chat). To see that a channel works, choose [Send a test message](../user-guide/06-connecting.md#check-that-a-channel-works) under **Connections** or **Your channels**.

## Chat apps and your Nordwind Workspace

A [Nordwind Workspace](../user-guide/29-installation-settings.md#nordwind-workspace) connects no chat app and sends nothing to anyone: everything it would have sent you arrives in its **Inbox**, and the **Show me** buttons there put a message from a made-up person into it. To see a chat app work, use a real Workspace with its own connection.

## Related

- [Connecting](../user-guide/06-connecting.md)
- [Email](email.md)
