# Google Tasks (Automation Template)

Here you can have the Tasks given to you in Ziffr appear in Google Tasks, and have a tick or a reply in Google Tasks come back to Ziffr. Use it when you plan your day in Google Tasks and do not want to check a second list.

This is an [Automation Template](../../GLOSSARY.md): two n8n workflow files that you import into your own n8n. Ziffr never runs them and never holds your Google account. Ziffr does not support Google Tasks itself; if Google changes something and a template breaks, it is fixed by a pull request. The messages and the endpoint the workflows use are in the [Webhooks guide](../guides/webhooks.md).

**Tried against a real n8n and Google Tasks:** not yet tried against a real account.

| File | Direction | What it does |
|---|---|---|
| [`google-tasks-from-ziffr.json`](google-tasks-from-ziffr.json) | Ziffr to Google Tasks | A Task given to you becomes a task; a Task handed over to you arrives too; a Task done in Ziffr is ticked off. |
| [`google-tasks-to-ziffr.json`](google-tasks-to-ziffr.json) | Google Tasks to Ziffr | Ticking a task marks the Task done, un-ticking it reopens it, and a `Reply:` line in the task's details becomes a message in the Thread. |

You can use one file or both. Without the first, tasks carry no ref, so the second has nothing to report.

## Set up the two workflows

You need your own n8n that Ziffr can reach at an `https` address. To add a Webhook for the whole Workspace you must be its Owner or Admin. A self-hosted n8n also needs `NODE_FUNCTION_ALLOW_BUILTIN=crypto`, so that the workflows can check and sign messages.

1. In n8n, import both files (**Workflows → Import from file**).
2. Find the id of the task list. `@default` is your main list. For another one, first add the credential of step 3, then add an HTTP Request node in n8n for a moment: **GET** `https://tasks.googleapis.com/tasks/v1/users/@me/lists`, **Authentication** *Predefined Credential Type*, *Google Tasks OAuth2 API*. Press **Execute step**, copy the `id` next to your list's `title` and delete the node.
3. Turn on the Google Tasks API in the Google Cloud project of your OAuth client. Add the credential **Google Tasks OAuth2 API** and choose it in the HTTP Request nodes (*List tasks*, *Create task*, *Update task*, and in the other workflow *List tasks*).
4. In the *Ziffr to Google Tasks* workflow, open **Ziffr event** and replace the path with a long random text. Turn the workflow on (**Publish**, called **Activate** in older n8n) and copy its **production URL**.
5. In Ziffr, open **Connections → Going out → Webhooks**. Under **New Webhook**, fill in **Name** and **Address (https)** with that URL. Under **Events it gets**, tick **A task or question is given**, **A task or question changes** and **A task is done or closed**. Press **Add Webhook**.
6. Copy the **Webhook secret** (shown only once), press **I have copied it**, and copy the **Webhook id** from the Webhook's row.
7. In n8n, open the **Settings** node in **each** workflow and fill in your Ziffr address, the Webhook id, the secret and the id from step 2. In *Ziffr to Google Tasks* also fill in your own Ziffr email address as **assigneeEmail**; *Google Tasks to Ziffr* has no such field. With the bundled n8n of a self-hosted Ziffr, "your Ziffr address" is not the one in your browser: without a domain it is `https://ziffr.internal:8443` (with a domain, your domain, plus the port if it is not 443).
8. In Ziffr press **Send test event** on the Webhook. The Webhook's log shows `200`.
9. Turn on the *Google Tasks to Ziffr* workflow.

A Workspace holds at most 5 Webhooks, unless whoever runs your Ziffr changed that. Each task template takes one and [Scheduled Exports](exports.md) one more, so all five task services and an export do not fit. A Webhook of your own (below) is counted apart, at most 3 for each person.

You now have both directions running. New Tasks arrive within about five minutes, and so do your ticks and replies.

**Only for your own Tasks.** If you want only what concerns you, add the Webhook under **Your settings → Webhooks** instead, with the same events. It hears the tasks and questions given to you or asked by you. An Owner or Admin must allow personal Webhooks first. A Workspace Webhook sends a Task on a Metric that not everyone may see with no text at all.

## Work on a Task

To give a Task, open a dashboard, open a Widget's **⋯** menu (or right-click the Widget) and choose **Assign a task…**. Write the task, choose who under **Assign to** (**Me** for yourself), set **Due** and press **Assign task**. A Metric's own page does not give Tasks. Ziffr cannot edit a Task's text or due date afterwards.

Example: in the Northwind Workspace a Task "Check the late deliveries" is given to you on the Metric Average delivery time.

1. Within about five minutes a task with that heading appears in your Google task list. The details show the Metric and period, the value (with the day it was last recorded) and Target, the last values, the latest comment in the Thread, who asked, the Due Date and the Workspace. It ends with a link to Ziffr and the line with the ref that says where to write a reply.
2. To answer, add a line under the line that ends with `write "Reply: your text" below this line.`, for example `Reply: Two orders were held at customs`. It appears in the Task's Thread in Ziffr, marked as coming through the Webhook.
3. Tick the task in Google Tasks. Ziffr marks the Task done.

The heading is the Task's text if it is one line of at most 100 characters. Otherwise it is the Metric and period (or the first line, cut short), and the full text comes first in the details. A `Reply:` line that is part of the Task's own text is not sent back.

## What the workflows check

- A message from Ziffr must have a correct signature and be at most five minutes old. A repeated message, one older than the last seen for that Task, and a change that your own tick or reply caused are dropped.
- Before it makes a Google Tasks task, the workflow looks in the list for one it already wrote, so a retry does not make a second one. It takes an existing task as its own only if it ends with the two lines the workflow writes (the link and the ref). A task where someone else only typed the ref does not count. A changed number or comment does not cause a second task.
- Line breaks and other control characters are removed from everything Ziffr sends, and only a `Reply:` line below the last line Ziffr wrote is read. No name can fake a reply.
- A tick or reply that Ziffr accepted, or refused because the first change wins, is not sent again. After any other answer it is tried again at the next run.
- The workflow answers Ziffr before it calls Google Tasks, so that Ziffr does not wait. If Google Tasks then refuses a change (busy, or edited at the same moment), it is not tried again. The next change to the Task brings the task up to date.

## Rules and limits

- **Tasks only.** Questions are answered in Ziffr. A Task on a Metric that not everyone may see arrives from a Workspace Webhook as "A Ziffr task for you (ZIF-12)" with a link and nothing else.
- **One person's list.** Only Tasks whose assignee email is the one in **assigneeEmail** (Settings) are taken; if it is empty, nothing is. For several people, import the pair once for each person.
- **Five minutes** each way. Google Tasks is read every five minutes; messages from Ziffr are sent on a schedule.
- **Changes of the last seven days** are read, at most 100, including completed and hidden tasks. A list with more changes than that in a week may miss some.
- **Replies are one line** of up to 1,000 characters. A changed line is sent again as a new message.
- **Editing** the title or date in Google Tasks does not change it in Ziffr. A Task that Ziffr closed itself cannot be reopened from Google Tasks.
- **Anyone who can edit the list speaks for you.** Their tick or `Reply:` line counts as yours. Use a list that only you, and people you trust, can edit.
- A tick or reply can only act on the Task it belongs to; typing a ref into another one does nothing.
- Ziffr allows 60 requests a minute for each Webhook; a run sends at most 30.
- The workflows keep what they sent in n8n's static data. It is saved only while a workflow is on, and deleting the workflow loses it. If that memory is lost, a "done" may be sent twice, which Ziffr ignores.
- **Keep the secret private.** It sits in the Settings node, where people who may edit your n8n workflows can read it, and in n8n's saved runs. In the workflow settings set **Save successful production executions** to *Do not save* (and failed ones too, if you can), and keep the number of people who can open executions small.
- **Date only.** Google Tasks keeps a due date without a time.

## Related

- [Webhooks guide](../guides/webhooks.md)
- [Microsoft To Do](microsoft-todo.md)
