# Connect Slack, Teams, Telegram and WhatsApp

Ziffr can ask people for numbers in the chat app they already use, and take the answers there. Each of these is a **Connection**. Until one is set up and connected, its messages are only recorded in the Outbox. The demo never sends anything.

| App | What a Workspace Owner or Admin does | What whoever runs the Installation does once |
| --- | --- | --- |
| [Slack](slack.md) | Chooses **Add to Slack** | Creates a Slack app |
| [Microsoft Teams](teams.md) | Has a Teams administrator upload the app file, then connects with a code | Registers an Azure Bot and gives Ziffr its three values |
| [Telegram](telegram.md) | Turns it on; each person connects their own Telegram | Makes a bot with @BotFather |
| [WhatsApp](whatsapp.md) (preview) | Connects the Workspace's own Meta account and number | Switches the preview on |

An Owner or Admin works on the **Connections** page of the Workspace. The last column is done once for everyone; on hosted Ziffr its operator does it, so you only need the middle column. If an app has no box on your Connections page, it is not set up on that Ziffr.

## Trying the chat apps from your Practice Workspace

A [Practice Workspace](../user-guide/18-installation-settings.md#practice-workspace) reaches nobody but you, so you can show Slack, Microsoft Teams, Telegram and WhatsApp from it without messaging a real person. Slack, Teams and WhatsApp use the connection your real Workspace already has (you must be its Owner or Admin); nothing is connected again, and nobody but your own linked account is ever reached.

On a laptop Installation, once:

1. **A public https address.** Chat apps call Ziffr, so `localhost` does not work. Run a tunnel to port 3000 (the laptop is reachable at `https://dev.ziffr.net` through a Cloudflare tunnel) and set `ZIFFR_SITE_URL=https://dev.ziffr.net` in the server's settings, then restart. Without it, Slack shows "Set ZIFFR_SITE_URL" and Telegram cannot receive answers (Telegram alone also works without a tunnel by polling, see [Telegram](telegram.md#trying-it-locally)).
2. **Telegram.** Make a bot with @BotFather, open **Installation settings** (`/installation`), paste the token under **Telegram**, choose **Save**, then **Test Telegram** and follow its link: the page should say "message sent, answer received".
3. **Slack.** On the same page choose **Create the Slack app** (the manifest is filled in for your address), then paste the Client ID, Client Secret and Signing Secret under **Slack** and **Save**. In Slack, choose **Verify** on the app's App Manifest page if Slack checked before the secret was saved.

Then, as the person the Practice Workspace was made for (an Installation Admin):

1. Open **Connections**, **Channels**, and switch **Send my messages here** on for any of Slack, Microsoft Teams, Telegram and WhatsApp.
2. Link your own account with the code Ziffr shows (for Telegram, turn it on first). There is no address lookup and no organisation-wide connect in a Practice Workspace. Messages go only to the account you linked first.
3. Ask for something that sends to you, such as a Prompt for a Metric you submit, or a Test Message from the Outbox.
4. Press a **Show me** button on Connections: a made-up person gives you a Task, asks you a Question, sends you a value to approve, tells you they submitted a number, or an Alert fires. Each arrives on the way you switched on.
5. Ask a made-up person something yourself (in the app, in chat or from an assistant over MCP). After a short moment they answer with a ready-made reply, or finish the Task, and you see it arrive. The replies are fixed words, not an AI, and they only ever happen inside your Practice Workspace.

What is safe to show: your own Prompts, questions, tasks and answers, in your own chat. The made-up people have no linked account and `.invalid` addresses, so nothing they are asked reaches anyone; it stays in the Outbox. Do not invite colleagues to the Practice Workspace or into the bot's chat for the demo: that is what a real Workspace is for. **Start over** switches every way off and ends the links.
