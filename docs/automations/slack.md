# Slack channel (Automation Template)

Here you can have Ziffr's Tasks and Alerts posted to one Slack channel, and bring a tick or a reply back. Use it when a team works its open Tasks in a channel.

This is an [Automation Template](../../GLOSSARY.md): two n8n workflow files that you import into your own n8n. Ziffr never runs them and never holds your Slack token. Ziffr does not support Slack through them; if Slack changes something and a template breaks, it is fixed by a pull request. It does not replace the Slack Connector, which reaches one person by direct message, matches people by their proven address, takes a number as the answer to a Prompt and has Approval buttons. The messages and the endpoint are in the [Webhooks guide](../guides/webhooks.md).

**Tried against a real n8n and Slack:** not yet tried against a real account.

| File | Direction | What it does |
|---|---|---|
| [`slack-from-ziffr.json`](slack-from-ziffr.json) | Ziffr to Slack | Posts a Task given to someone, adds a note and a :white_check_mark: when it is done in Ziffr, and posts an Alert that fired. |
| [`slack-to-ziffr.json`](slack-to-ziffr.json) | Slack to Ziffr | A :white_check_mark: marks the Task done (removing it reopens), and each reply in **that message's thread** becomes a message in the Ziffr Thread. |

## Set up the two workflows

You need your own n8n with an `https` address that Ziffr can reach. A self-hosted n8n also needs `NODE_FUNCTION_ALLOW_BUILTIN=crypto`. To add a Workspace Webhook you must be an Owner or Admin.

1. In Slack, create an app with a bot token and the scopes `chat:write`, `reactions:write`, `reactions:read` and `channels:history` (also `groups:history` for a private channel). Invite the bot to the channel. Note the channel's id and the bot's user id (Slack: `auth.test`).
2. In n8n, import both files (**Workflows → Import from file**).
3. Add the credential **Slack API** (the bot token) and choose it in the HTTP Request nodes.
4. In *Ziffr to Slack*, open **Ziffr event**, replace the path with a long random text, turn the workflow on (**Publish**, or **Activate**) and copy its production URL.
5. In Ziffr, open **Connections → Going out → Webhooks**. Add a Webhook with that address and tick **A task or question is given**, **A task is done or closed**. For Alerts, also tick **A Tell step fires** and choose this Webhook on the **Tell** step of a Workflow. Press **Add Webhook**, copy the **Webhook secret**, press **I have copied it** and copy the **Webhook id** from the row.
6. In both workflows, open **Settings** and fill in your Ziffr address, the Webhook id, the secret, the channel id and the bot's user id. In *Slack to Ziffr* also fill in **allowedUsers**: the Slack user ids (comma separated) of the people whose tick or reply counts, or `ANYONE` for everyone in the channel.
7. Press **Send test event** on the Webhook. Its log shows `200`.
8. Turn on *Slack to Ziffr*.

Use a Workspace Webhook for a channel: it names only what everyone may see and sends the rest bare. A personal Webhook (**Your settings → Webhooks**) works too, but then things only you may see are posted into the channel.

## Work on a Task in Slack

Example: in the Northwind Workspace the Task "Check the late deliveries" is given to Ana.

1. Within about five minutes the bot posts a message starting `Ziffr ref: ZIF-12`, with the heading, the whole Task text where the heading does not already say it, who it is for, the Metric and period, the value and Target, the last values, the latest comment in the Thread, who asked in which Workspace, the Due Date, a link and where to answer.

   The heading is the Task's text if it is one line of at most 100 characters. Otherwise it is the Metric and period (or the first line, cut short).
2. To answer, reply in **that message's thread**. The reply appears in the Task's Thread in Ziffr, marked as coming through the Webhook.
3. To finish, react with :white_check_mark: on the message. Ziffr marks the Task done, and removing the reaction reopens it.

When the Task is done in Ziffr, the bot writes "Done in Ziffr." in the thread and adds the :white_check_mark:. An Alert that fired is posted as a message of its own.

## What the workflows check

- A message from Ziffr must have a correct signature and be at most five minutes old. A repeated or outdated message is dropped.
- Before posting, the workflow looks in the channel for the bot's message with the same ref, so a retry does not post twice.
- Only replies in the thread of the bot's message are read. Nothing else in the channel is read, and never the text of the message itself. Each reply is sent once, in order; a reply that failed is tried again before later ones.
- A tick or reply that Ziffr accepted, or refused because the first change wins, is not sent again.

## Rules and limits

- **Tasks only.** A Question is not posted. A Task on a Metric not everyone may see is posted as "A Ziffr task for you (ZIF-12)" with a link. A changed Task does not edit the message.
- **Anyone you name can answer.** A tick or reply by someone in **allowedUsers** counts as the assignee's. Until you fill the setting in, nobody can answer. The bot's own reactions and messages, other apps' messages, joins and edits never count. In Ziffr an answer is shown as coming "via" the Webhook.
- **One channel, the newest 40 tasks** among the latest 100 messages. Older ones can no longer be ticked from Slack. For several channels, import the pair once for each.
- **Five minutes** each way. Slack is read every five minutes; Ziffr sends on a schedule.
- **Replies** are plain text of up to 1,000 characters, with line breaks turned into spaces. Slack's markup (such as `<@U123>`) comes through as written.
- Names and texts from Ziffr are cleaned before posting, so nobody can ping `@channel` or build a link through them.
- A tick or reply acts only on the Task of the bot's own message. Typing a ref into another message does nothing.
- A Task Ziffr closed itself cannot be reopened from Slack. The first change wins.
- Ziffr allows 60 requests a minute for each Webhook; a run sends at most 30.
- The workflows remember what they sent only while they are on. If that memory is lost, a "done" or a reply may be sent again.
- If Slack refuses a message or a tick (a busy moment), it is lost, and a Task done in Ziffr may stay without its :white_check_mark:.
- **Keep the secret private.** It sits in the Settings node, where people who may edit your n8n workflows can read it, and in n8n's saved runs. Set **Save successful production executions** to *Do not save* (and failed ones too, if you can), and keep the number of people who can open executions small.
- A reaction is used instead of a button because a button needs Slack to call your own public address and a second signature to check.

## Related

- [Webhooks guide](../guides/webhooks.md)
