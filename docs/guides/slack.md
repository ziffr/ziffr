# Slack

Ziffr can ask you for numbers in a direct message in Slack and take your answer there. Use it when your team works in Slack and you want Prompts, reminders, questions, tasks and replies to arrive where people already look.

Until a Workspace has connected Slack, Slack messages stay in the Outbox. The demo and a Nordwind Workspace never send to Slack.

## Connect a workspace

You need to be an Owner or Admin of the Workspace and be allowed to add an app to your Slack workspace.

1. Open [Connections](https://app.ziffr.net/connectors/apps/slack) and choose Slack.
2. Choose **Add to Slack** and allow the app in Slack.

The page then shows Slack as connected. One Workspace connects one Slack workspace. **Disconnect Slack** on the same page ends it, and so does removing the app in Slack. No **Add to Slack** button means this Ziffr has no Slack app yet: [whoever runs it sets one up once](#for-whoever-runs-the-installation).

On Ziffr Cloud, Slack belongs to your Organisation. An Organisation Admin connects it once, then the Owner or Admin of each Workspace chooses **Use Slack in this Workspace**. One Slack workspace belongs to one Organisation, and **Disconnect Slack** then ends it in every Workspace of the Organisation. See [chat apps in several Workspaces](../user-guide/06-connecting.md#chat-apps-when-you-are-in-several-workspaces).

## Link your own Slack account

Ziffr finds members by the email address they sign in with. Contacts are found by the address the Workspace keeps for them. A stored Slack handle is never used.

If your Slack address is a different one:

1. Open the Slack page under **Connections** and choose **Link my Slack account**.
2. Within ten minutes, send the Ziffr app in Slack the message shown (`link ZIF-…`).

Ziffr emails you when a Slack account becomes yours, with a button that disconnects it without signing in. A first connection therefore sends each member found there one email. See [when an account is connected to you](../user-guide/27-connections-and-data.md#when-an-account-is-connected-to-you).

## Answer a message

Answer **in the thread** of the message.

| Message | What you do |
| --- | --- |
| A Prompt for a number | Reply with the number, such as "52". A Breakdown takes one row per line. |
| A question | Reply in words. A line "Correction: 52" proposes a Correction. |
| A task, or its reminder | Choose **Done**, or reply in words. A line "Correction: 52" proposes a Correction. |
| A message asking for several numbers | Choose **Enter all** and type them in the window that opens, each with an optional note. |
| An approval task | Choose **Approve**, or write "approve". "send back: <why>" returns the value. |

For example, Ziffr asks for Average order value for December and you reply "52". The app answers in the thread with what happened. When it then asks what is behind the number, choose **Add a note** or **No note**. The Metric's In-period Aggregation, Locks and Approvals apply. If the Metric does not take values from Slack, you get your form link.

**Done** marks the task done without a note, for a checklist task too. The message then shows "Done." A reply in the thread afterwards is added to the task as a note. Only the person asked has the button. If the task is done or closed already, the app says so and changes nothing. After 30 days, open the task in Ziffr.

Ziffr ignores replies from anyone but the person asked, edits, replies after 30 days and more than 20 replies to one message. A message outside a thread that Ziffr cannot read gets a short list of what you can send.

## Send a number without being asked

1. Open your direct message with the Ziffr app.
2. Type the Metric and the number, such as "Average order value 52", and send.
3. Ziffr answers with what it recorded and the new total, with an **Undo** button. When it is unsure, it asks with buttons.

This is **Quick add**. It works for Metrics you submit values to that take Slack, and also answers your own open request for that period. An Owner or Admin can switch it off under **Workspace**, then **General**: **Let people send values without being asked**. If a short name and one number fit no Metric and you may create Metrics, Ziffr offers to make one that only you see, and makes it only when you choose **Yes, create it** ([details](../user-guide/11-adding-values.md#sending-a-value-unasked)).

You can also speak the number with the microphone on your phone's keyboard, then check the text and send it. Do not record a voice message: Ziffr does not read sound clips. See [Say it instead of typing it](../user-guide/11-adding-values.md#say-it-instead-of-typing-it).

## Ask about your numbers

In your direct message with the Ziffr app, write what you want to know. See [Ask Ziffr in chat](../user-guide/06-connecting.md#ask-ziffr-in-chat).

| You write | What you get |
| --- | --- |
| "how are we doing?" | A Round-up of the numbers you may see |
| "my week" | What is due from you |
| "what is waiting for me" | Your open requests, with a link |
| "who has not answered" | Who still owes a value on your Metrics |
| A Metric's name with a month, such as "Revenue August" | That value |
| "my metrics" | The Metrics you may see |
| "I am away until Friday", "I'm back" | Sets or ends your Away dates |
| "undo" | Takes back your last value sent from here |
| "help" | What you can send |

## Stop Prompts and reminders

1. Choose **Stop these on Slack** under any Prompt or reminder.

This stops them for you in that Workspace, and the owners of the Metrics you submit to are told. Questions, tasks and replies still arrive. To turn them on again, open the Slack page under **Connections** and choose **Get them on Slack again**.

## Rules and limits

| Limit | Value |
| --- | --- |
| Messages per Workspace per day | 500 |
| Messages to one person per hour | 20 |
| Messages one person causes per day | 300 |
| Messages to one Slack workspace per minute | 40 |
| Unasked values from one person | 10 a minute, 200 a day |

Messages over a limit wait in a queue. Deactivated users and bots are never messaged. The Outbox shows each message as **Sent on Slack**, **Waiting to send** or **Not sent**, with the reason. Unasked values are taken only from words you type in the direct message: not from a channel, a thread, a forwarded message, a message with a file or a command.

**Trust.** Slack admins can change a user's email address or take over an account, and so receive and answer that person's Prompts, approvals included. Connect only a Slack workspace whose admins you trust with your numbers.

**Name and logo.** Messages carry the Workspace's name and Theme logo (PNG or JPEG; with an SVG logo only the name). A connection without the `chat:write.customize` scope shows the Ziffr app's name. To change that, add the scope to the Slack app, then choose **Reconnect Slack**.

## For whoever runs the Installation

Set up Slack once for the whole Installation. Hosted customers have nothing to do here. Ziffr needs a public `https` address (`ZIFFR_SITE_URL`) that Slack can reach.

There are two ways: on the Installation settings page (easiest), or by hand with settings in the server's environment. A value set in the environment wins over the page, which shows it as "Set on the server".

### On the Installation settings page

1. As an Installation Admin, open **Installation settings** ([`/installation`](https://app.ziffr.net/installation), see the [user guide](../user-guide/29-installation-settings.md)) and go to **Slack**.
2. Choose **Create the Slack app**. Slack's "Create app" opens with the manifest below already filled in for your address. Pick the Slack workspace that owns the app and create it.
3. On the app's **Basic Information** page, under **App Credentials**, copy the **Client ID**, **Client Secret** and **Signing Secret** into Ziffr's fields and save. They work at once, without a restart.
4. In Slack, open the app's **App Manifest** page and choose **Verify** next to the events address. Ziffr's page then says "Slack has checked the events address". If it does not, the signing secret is wrong or Slack cannot reach your Ziffr.
5. Optional: under **Display Information**, add the icon [`ziffr-slack-app.png`](../../apps/web/public/brand/ziffr-slack-app.png) (1024 by 1024). The settings page offers it as **Download the Slack app icon**; see [docs/brand](../brand/README.md).

Ziffr seals the two secrets with `ZIFFR_SECRETS_KEY` and never shows them again. Slack checks the client id and secret only when an Owner or Admin first chooses **Add to Slack** ([Connect a Workspace](#connect-a-workspace)).

### Create the Slack app by hand

Every Installation uses a Slack app of its own.

1. On [api.slack.com/apps](https://api.slack.com/apps) choose **Create New App**, then **From a manifest**.
2. Pick the Slack workspace that owns the app.
3. Paste the manifest below, with your Ziffr's address in place of `ziffr.example.com`.

```yaml
display_information:
  name: Ziffr
  description: Asks for your numbers and brings your answers back.
features:
  bot_user:
    display_name: Ziffr
    always_online: true
  app_home:
    messages_tab_enabled: true
    messages_tab_read_only_enabled: false
  slash_commands:
    - command: /ziffr
      url: https://ziffr.example.com/api/slack/commands
      description: Round-up of your numbers, or your week
      usage_hint: "[week | month | my week | away 24 Dec to 2 Jan | back]"
      should_escape: false
    - command: /workspace
      url: https://ziffr.example.com/api/slack/commands
      description: Say which Workspace your numbers go to
      usage_hint: "[number or name]"
      should_escape: false
oauth_config:
  redirect_urls:
    - https://ziffr.example.com/api/slack/oauth
  scopes:
    bot:
      - chat:write        # send direct messages
      - chat:write.customize  # send them under the Workspace's own name and logo
      - im:write          # open the direct message with a person
      - im:history        # read replies in those direct messages
      - commands          # the /ziffr and /workspace slash commands
      - users:read        # needed with the next one
      - users:read.email  # find people by their email address
settings:
  event_subscriptions:
    request_url: https://ziffr.example.com/api/slack/events
    bot_events:
      - message.im
      - app_uninstalled
      - tokens_revoked
  interactivity:
    is_enabled: true
    request_url: https://ziffr.example.com/api/slack/interactions
  org_deploy_enabled: false
  socket_mode_enabled: false
  token_rotation_enabled: false
```

- Ziffr must be reachable at that address when Slack checks the events address. If Slack checked before Ziffr had the signing secret, choose **Verify** on the app's **App Manifest** page again.
- Keep token rotation off: Ziffr does not refresh the bot token.
- To connect Slack workspaces other than the one that owns the app, turn on **Manage Distribution**. A team that connects only its own Slack workspace does not need this.

### The slash commands

Each command works in the person's direct message with Ziffr. In a channel it only tells that person to use the direct message, and shows no data.

| Command | What it does |
| --- | --- |
| `/ziffr` | the Round-up of the numbers you may see |
| `/ziffr week`, `/ziffr month` | the Round-up for a window |
| `/ziffr my week` | what is due from you |
| `/ziffr away` with your dates, `/ziffr back` | your Away dates |
| `/workspace` | which Workspace your next unasked number goes to, and your others |
| `/workspace 2` or `/workspace Club` | switch Workspace; the choice stays until you change it |

The `/ziffr` answer arrives in the direct message with an **Open in Ziffr** button.

If your Slack app was made before a command existed, add the command (or paste the manifest again), then have an Organisation Admin add Slack once more. For `/workspace`, the app also needs the `commands` scope.

### Settings in the environment

Copy the values from the app's **Basic Information** page:

```sh skip="settings from a Slack app"
ZIFFR_SITE_URL=https://ziffr.example.com
ZIFFR_SLACK_CLIENT_ID=1234567890.1234567890
ZIFFR_SLACK_CLIENT_SECRET=<Client Secret>
ZIFFR_SLACK_SIGNING_SECRET=<Signing Secret>
ZIFFR_SECRETS_KEY=$(openssl rand -base64 32)
```

- `ZIFFR_SECRETS_KEY` seals the bot tokens Ziffr stores. Back it up with your other secrets: the stored tokens do not open with another key.
- On GovSlack, also set `ZIFFR_SLACK_API_URL=https://slack-gov.com/api`.
- Messages that could not go out at once are retried by the same job as email. Have a scheduler call `POST /api/jobs/deliveries` every few minutes ([scheduled jobs](jobs.md)).

To change the key:

1. Put the old key in `ZIFFR_SECRETS_KEY_PREVIOUS` and a new one in `ZIFFR_SECRETS_KEY`, then restart.
2. Ziffr opens old tokens with the old key and seals each again with the new one when it next uses it.
3. Once every connected Slack workspace has sent or received a message, remove `ZIFFR_SECRETS_KEY_PREVIOUS`. A day with Prompts or reminders on Slack is enough in practice.

### Trying it locally

Slack must reach Ziffr over the internet, so a local Ziffr needs a tunnel, for example `cloudflared tunnel --url http://localhost:3000`. Use the tunnel's address in the manifest and as `ZIFFR_SITE_URL`.

## Related

- [Chat apps](chat-apps.md)
- [Your channels](../user-guide/06-connecting.md)
- [Jobs](jobs.md)
