# Connect Slack, Teams, Telegram and WhatsApp

Ziffr can ask people for numbers in the chat app they already use, and take the answers there. Each of these is a **Connection**. Until one is set up and connected, its messages are only recorded in the Outbox. The demo never sends anything.

| App | What a Workspace Owner or Admin does | What whoever runs the Installation does once |
| --- | --- | --- |
| [Slack](slack.md) | Chooses **Add to Slack** | Creates a Slack app |
| [Microsoft Teams](teams.md) | Has a Teams administrator upload the app file, then connects with a code | Registers an Azure Bot and gives Ziffr its three values |
| [Telegram](telegram.md) | Turns it on; each person connects their own Telegram | Makes a bot with @BotFather |
| [WhatsApp](whatsapp.md) (preview) | Connects the Workspace's own Meta account and number | Switches the preview on |

An Owner or Admin works on the **Connections** page of the Workspace. The last column is done once for everyone; on hosted Ziffr its operator does it, so you only need the middle column. If an app has no box on your Connections page, it is not set up on that Ziffr.

## Chat apps and your Practice Workspace

A [Practice Workspace](../user-guide/18-installation-settings.md#practice-workspace) connects no chat app and sends nothing to anyone: everything it would have sent you arrives in its **Inbox**, and the **Show me** buttons there put a message from a made-up person into it. To see a chat app work, use a real Workspace with its own connection.
