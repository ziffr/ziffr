# Connect Slack, Teams, Telegram and WhatsApp

Ziffr can ask people for numbers in the chat app they already use, and take the answers there. Each of these is a **Connector**. Until one is set up and connected, its messages are only recorded in the Outbox. The demo never sends anything.

| App | What a Workspace Owner or Admin does | What whoever runs the Installation does once |
| --- | --- | --- |
| [Slack](slack.md) | Chooses **Add to Slack** | Creates a Slack app |
| [Microsoft Teams](teams.md) (preview) | Has a Teams administrator upload the app file, then connects with a code | Registers an Azure Bot and switches the preview on |
| [Telegram](telegram.md) | Turns it on; each person connects their own Telegram | Makes a bot with @BotFather |
| [WhatsApp](whatsapp.md) (preview) | Connects the Workspace's own Meta account and number | Switches the preview on |

An Owner or Admin works on the **Connectors** page of the Workspace. The last column is done once for everyone; on hosted Ziffr its operator does it, so you only need the middle column. If an app has no box on your Connectors page, it is not set up on that Ziffr.
