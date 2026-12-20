# Slack

Ziffr can send real Slack messages and take the answers ([spec 0007](../specs/0007-real-slack.md)). Prompts asking for a number, reminders, questions, tasks and Thread replies arrive as direct messages from the Ziffr app. A reply in the message's thread records the number, answers in the Thread or proposes a Correction. Buttons approve an Unusual Value and stop Prompts and reminders on Slack. Each message carries the sending Workspace's own name and its Theme logo, where the connection has the `chat:write.customize` scope (below). Until the Installation has a Slack app, or until a workspace connects Slack, Slack messages stay in the Outbox, as before. The demo never sends anything to Slack.

## For a Workspace Owner or Admin

You need nothing from Slack beyond being allowed to add an app to your Slack workspace. If your Connections page has no Slack box, this Ziffr has no Slack app yet: whoever runs it sets one up once (below; on hosted Ziffr that is its operator).

### Connect a workspace

An Owner or Admin opens **Connections** in Ziffr and presses **Add to Slack**, then allows the app in Slack. One Ziffr workspace connects one Slack workspace, and a Slack workspace can be connected to one Ziffr workspace only. **Disconnect Slack** on the same page ends it. Removing the app in Slack ends it too.

### Who gets messages

A Slack message goes only to a member or Contact of the Ziffr workspace, and only once Ziffr knows who they are on the connected Slack workspace:

- **Members** are found by the email address they sign in to Ziffr with, if a Slack user of that workspace has the same address. A member whose Slack address is another one presses **Link my Slack account** on the Connections page and sends the app the message it shows (`link ZIF-…`) within ten minutes.
- **Contacts** are found by the email address the workspace keeps for them.
- A Slack handle stored for a Contact is never used: Slack display names are neither unique nor proven.

A member is emailed when a Slack account becomes theirs, found by address or linked with a code, and whoever's account a code connects to someone else is emailed too (see [the user guide](../user-guide/16-workspace-settings.md#when-an-account-is-connected-to-you)). The email for a code carries a button that disconnects the account without signing in; proxies should not log paths under `/api/disconnect-chat/`. A first connection of a Slack workspace therefore sends each member found there one email, as Ziffr finds them. The name in the email comes from Slack (`users:read`).

Deactivated Slack users and bots are never messaged. The Outbox shows each Slack message as **Sent on Slack**, **Waiting to send** or **Not sent**, with the reason, for example "Nobody on the connected Slack has their address."

**Limits.** A workspace sends at most 500 Slack messages a day, one person gets at most 20 an hour, and one person causes at most 300 a day. Ziffr also sends at most 40 a minute to one Slack workspace, below Slack's own limit. Messages over a limit wait in the queue. When Slack asks Ziffr to wait, it waits as long as Slack says.

### What an answer does

Answer **in the thread** of the message you are answering:

- **To a Prompt:** the number is recorded, or a Breakdown with one row per line. The Metric's In-period Aggregation, Locks and Approvals apply, and the app answers in the thread with what became of it. If the Metric does not take values from Slack, you get your form link instead.
- **To a question or task:** the reply lands in the Thread. A line `Correction: 1234` proposes a Correction.
- **Approve:** the button on an approval task approves the value, as in Ziffr. Writing `approve` in the thread does the same, and `send back: <why>` sends it back.

Ziffr ignores:

- a message outside a thread that records nothing as below (the app tells you to answer in the thread);
- a reply by anyone other than the person the message went to;
- edits;
- a reply after 30 days;
- more than 20 replies to one message.

Every request from Slack must carry Slack's signature, made with the signing secret and no older than five minutes, so nobody else can answer for you.

### Sending a value without being asked

Write to the app in its direct message, **outside a thread**: a Metric's name or Other Name and the value, such as "Calories 900" (**Quick add**). If you submit to that Metric and it takes Slack, the value is recorded with the Source "Slack", under the same rules as any value, and the app answers with the new total and an **Undo** button. When it is unsure, it asks with buttons. It also answers your own open request for that period.

When a short name and one number, such as "Weight 75", fit no Metric and you may create Metrics, the app also offers to create one that only you see. It is made only when you press **Yes, create it**, and the value is recorded at once ([what the Metric is like](../user-guide/10-metrics.md#sending-a-value-unasked)).

The app takes this only from a Slack user matched to you as for a reply, and only from words you typed there: never from a channel or group, a thread, a forwarded or shared message, a message with a file or a command. It takes up to 10 a minute and 200 a day from one person. Quick add is one switch under **Workspace → General**; while it is off, such a message gets the hint to answer in the thread, a choice or **Yes, create it** button under an earlier answer records and creates nothing, and **Undo** still takes a value back.

This needs nothing new in the Slack app: an app made from Ziffr's manifest already sends direct messages and button presses to Ziffr.

### Say it instead of typing it

You can speak a number instead of typing it, with the microphone on your phone's keyboard (dictation). The phone turns your words into text, and Ziffr reads that text like anything you typed.

1. Open your direct message with the Ziffr app (not a thread).
2. Tap the microphone on the keyboard (iPhone: the mic key; Android: the mic on Gboard), say the Metric and the number, for example "Flowers 450", and send.
3. **Do not use the hold-to-record voice message button in Slack.** That sends a sound clip, and Ziffr does not read sound clips.
4. Say the number as digits where you can, and read the text before you send it. Ziffr answers with what it recorded, so you see a mistake at once, and **Undo** takes it back.

More on what Ziffr can read, such as decimals, currency words and several values in one message: [Say it instead of typing it](../user-guide/10-metrics.md#say-it-instead-of-typing-it).

### Stopping Prompts and reminders

Every Prompt and reminder on Slack has a **Stop these on Slack** button. It stops Prompts and reminders on Slack for that person in that workspace, and the owners of the Metrics they submit to are told. Questions, tasks and replies in their Threads keep coming. The person can turn them on again on the Connections page.

### Trust

Connecting a Slack workspace trusts its admins: someone who can change a Slack user's email address, or take over a Slack account, can get that person's Prompts and answer them, approvals included. Connect only a Slack workspace whose admins you trust with your numbers.

### Messages under the Workspace's name and logo

With the bot scope `chat:write.customize`, Ziffr sends each message with the Workspace's name and its Theme logo as the icon, the way emails, the form link and View Link pages already look. Slack fetches the icon from the Workspace's public logo address (`/api/brand/logo/…`, under `ZIFFR_SITE_URL`), which serves only that picture. Slack draws PNG and JPEG icons, so a Workspace whose logo is an SVG sends its name only.

A Slack connection made before this scope existed has no such permission: its messages keep the Ziffr app's name and icon, and nothing breaks. To change that, add `chat:write.customize` to the Slack app (App Manifest page, under `oauth_config`, `scopes`, `bot`), then an Owner or Admin of the Workspace chooses **Reconnect Slack** on its Connections page. Connections says so while the scope is missing.

## For whoever runs the Installation

Done once for the whole Installation. Hosted customers have nothing to do here.

### On the Installation settings page

The easiest way: an Installation Admin opens **Installation settings** (`/installation`, see the [user guide](../user-guide/18-installation-settings.md)) and goes to **Slack**.

1. **Create the Slack app** opens Slack's "Create app" with the manifest below already filled in for this Ziffr's address (`ZIFFR_SITE_URL`, which must be https). Pick the Slack workspace that owns the app and create it.
2. On the app's **Basic Information** page, under **App Credentials**, copy the **Client ID**, **Client Secret** and **Signing Secret** into the page's fields and save. The two secrets are sealed with `ZIFFR_SECRETS_KEY` and never shown again. They work at once, without a restart.
3. Slack tried the events address when the app was made, before Ziffr knew the signing secret. In Slack, open the app's **App Manifest** page and choose **Verify** next to the events address. Once Slack's signed check arrives, the page says "Slack has checked the events address". If it does not, the signing secret is wrong or Slack cannot reach this Ziffr.

Upload Ziffr's icon too: on the app's **Basic Information** page, under **Display Information**, add [`ziffr-slack-app.png`](../../apps/web/public/brand/ziffr-slack-app.png) (1024 × 1024, within Slack's 512 to 2000 pixels). The Installation settings page offers it as **Download the Slack app icon**; more in [docs/brand](../brand/README.md).

Slack cannot check the client id and secret before a Slack workspace is connected; they are used for the first time when an Owner or Admin of a Workspace chooses **Add to Slack** ([Connect a workspace](#connect-a-workspace)).

A value set in the server's environment wins over the page, which shows it as "Set on the server". The rest of this guide sets everything in the environment instead.

### 1. Create the Slack app

Every Ziffr installation uses a Slack app of its own. On [api.slack.com/apps](https://api.slack.com/apps) choose **Create New App**, then **From a manifest**, pick the Slack workspace that owns the app, and paste this. Replace `ziffr.example.com` with your Ziffr's address (`ZIFFR_SITE_URL`). The Installation settings page's button fills in the same manifest, as JSON:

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
      usage_hint: "[week | month | my week]"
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

Ziffr must be reachable from the internet at that address before Slack accepts the event URL: Slack checks it with a signed `url_verification` request, which Ziffr answers once it has the signing secret (on the page or below). If Slack checked before that, choose **Verify** on the app's App Manifest page again. Keep token rotation off: Ziffr keeps the bot token Slack gives it and does not refresh it.

To connect Slack workspaces other than the one that owns the app, turn on **Manage Distribution** for the app. A team that only connects its own Slack workspace does not need to.

**The `/ziffr` command.** A person types `/ziffr` in their direct message with Ziffr for the Round-up of the numbers they may see, `/ziffr week` or `/ziffr month` for a window, or `/ziffr my week` for what is due from them. Slack is answered at once and the answer arrives as a message in the direct message, with an **Open in Ziffr** button; it is never posted in a channel. Typed in a channel, the command tells only the person "Use /ziffr in your direct message with Ziffr." and shows no data. It is the same text as writing "how are we doing" to the app, made by the one Ask Ziffr router. Slack calls `POST /api/slack/commands`. A Slack app made before this command existed needs the command added (or the manifest above pasted again) and then Slack added again once by an Organisation Admin.

**The `/workspace` command.** A person who is in several Workspaces that use Slack types `/workspace` in their direct message with Ziffr: alone, it says which Workspace the next number sent without being asked goes to, lists their others and shows how to switch; `/workspace 2` or `/workspace Club` switches and confirms. The choice stays until it is changed. The answer is for that person alone and names only Workspaces they are a member of. Slack calls `POST /api/slack/commands`, signed like events and button presses. A Slack app made before this command existed needs the `commands` scope and the command added (or the manifest above pasted again), and then Slack added again once: the Slack panel in Ziffr says so.

### 2. Settings

From the app's **Basic Information** page, set these where Ziffr runs (or the three Slack values on the Installation settings page, as above):

```sh skip="settings from a Slack app"
ZIFFR_SITE_URL=https://ziffr.example.com
ZIFFR_SLACK_CLIENT_ID=1234567890.1234567890
ZIFFR_SLACK_CLIENT_SECRET=<Client Secret>
ZIFFR_SLACK_SIGNING_SECRET=<Signing Secret>
ZIFFR_SECRETS_KEY=$(openssl rand -base64 32)
```

`ZIFFR_SECRETS_KEY` seals the bot tokens Ziffr stores (AES-256-GCM). Keep it with your other secrets and back it up: with another key alone the stored tokens do not open.

**Changing the key.** Put the old key in `ZIFFR_SECRETS_KEY_PREVIOUS` and a new one in `ZIFFR_SECRETS_KEY`, then restart. Ziffr still opens tokens sealed with the old key, and seals each again with the new one the first time it uses it (sending or receiving a Slack message). Once every connected workspace has done that, remove `ZIFFR_SECRETS_KEY_PREVIOUS`. To check, no row of `slack_installations` should still open only with the old key; in practice, a day with Prompts or reminders on Slack is enough. On GovSlack, also set `ZIFFR_SLACK_API_URL=https://slack-gov.com/api`.

Slack messages that could not go out at once are retried by the same job as email: have a scheduler call `POST /api/jobs/deliveries` every few minutes ([scheduled jobs](jobs.md)).

### Trying it locally

Slack must reach Ziffr over the internet, so a local Ziffr needs a tunnel (for example `cloudflared tunnel --url http://localhost:3000`). Use the tunnel's address in the manifest and as `ZIFFR_SITE_URL`. The database tests use a fake Slack Web API (`packages/core/src/test/fake-slack.ts`) and need no Slack at all.
