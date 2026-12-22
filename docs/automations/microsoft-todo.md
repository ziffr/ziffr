# Microsoft To Do (Automation Template)

Two n8n workflows that keep Microsoft To Do in step with the Tasks given in Ziffr. They are an [Automation Template](../../GLOSSARY.md): files in this repository that you import into your own n8n. Ziffr never runs them and never holds your Microsoft account. Ziffr does not support Microsoft To Do; if Microsoft changes something and a template breaks, it is fixed by a pull request. The messages and the endpoint they use are in the [Webhooks guide](../guides/webhooks.md).

**Tried against a real n8n and Microsoft To Do:** not yet — owner to try.

| File | Direction | What it does |
|---|---|---|
| [`microsoft-todo-from-ziffr.json`](microsoft-todo-from-ziffr.json) | Ziffr to To Do | A Task given to someone becomes a To Do task; changes to its text, due date or state follow; a Task done in Ziffr is ticked off. |
| [`microsoft-todo-to-ziffr.json`](microsoft-todo-to-ziffr.json) | To Do to Ziffr | Ticking a task marks the Task done, un-ticking reopens it, and a line `Reply: …` after the line that ends with `write "Reply: your text" below this line.` in the notes becomes a message in the Thread. |

Import one or both: each works alone, but without the first, tasks have no ref in their notes and the second has nothing to report.

## Set up

1. In Ziffr, **Connectors → Going out → Webhooks**: add a Webhook with the events `action.created`, `action.updated` and `action.done`. Copy its **id** and its **secret** (shown once). The address comes in step 4. For your own tasks, make it a **Personal Webhook** (**You → Your Webhooks**, hearing the tasks and questions given to you or asked by you): a Workspace Webhook sends the tasks of a Metric not shared with Everyone bare. The rest of this guide is the same for both, and **assigneeEmail** is your own Ziffr address.
2. In n8n, import both files (**Workflows → Import from file**).
3. In each workflow open the **Settings** node and fill in your Ziffr address, the Webhook's id and secret, and the id of the To Do list (Microsoft Graph, `GET /me/todo/lists`, the `id` of the list).
4. Add the credential **Microsoft To Do OAuth2 API** in n8n and choose it in the HTTP Request nodes (*List tasks*, *Create task*, *Update task*).
5. In *Ziffr to Microsoft To Do*, replace the Webhook path with a long random string, activate the workflow, and put its **production URL** into the Webhook in Ziffr. Use **Send test event**: the log shows `200`.
6. Activate *Microsoft To Do to Ziffr*.

The secret sits in the Settings node of your n8n, so only people who may edit workflows there can read it. On a self-hosted n8n the Code nodes need `NODE_FUNCTION_ALLOW_BUILTIN=crypto`.

## What the workflows do

**Heading and text.** A Task whose text is one line of at most 100 characters is headed by that text. A longer or many-lined one is headed by its Metric and period (without a Metric, its first line, cut), and the whole text comes first in the notes, line by line, above what Ziffr says about it. The value is followed by the day it was last recorded. A `Reply:` line that is part of the Task's text is not sent back.

Ziffr to To Do: the Webhook node keeps the **raw body**; a Code node checks the signature and the five-minute window, drops a delivery it has handled (the message `id` in the signed body, one day; the `X-Ziffr-Delivery` header carries the same value but is not signed), an event older than the last it saw for that ref (`updated_at`), and an event this Webhook reported itself (`source.webhook_id`). It then answers `200` at once, so Ziffr does not wait for Microsoft. A first event looks the list up for a task holding exactly the notes it would write before creating one, so a retry does not make a second task, and then calls `link` so every later event carries the task's id in `external_ids`. Later events change the linked task directly. The task's notes holds what Ziffr says about it: the Metric and period, the value and Target, the last values, the latest comment in its Thread, who asked, the Due Date and the Workspace, then the link and, last, the ref with where to write a reply. A redacted message has only the last two.

To Do to Ziffr: every five minutes the list's tasks are read, and for each task with a ref the workflow compares its state with what Ziffr was last told, and signs and sends `done`, `reopen` or `reply`. An answer of `200` (even `changed: false`) or `409` is written down, so it is not sent again; anything else is tried again next time.

## Limits

- **Up to five minutes** out of Ziffr: messages are sent by the deliveries job, so a new or changed Task may take that long to arrive.
- **Tasks only.** A Question is ignored: it is answered in Ziffr, not ticked off. A redacted message (a Metric not shared with Everyone) becomes a task titled "A Ziffr task for you (ZIF-12)" with a link, and nothing else.
- **One person's list.** The workflow takes only Tasks whose assignee email is the one in **assigneeEmail** (Settings); with none filled in it takes nothing. The Webhook is sent every Action of the Workspace, and without this a task of someone else would land in this list and could be ticked off in their name. For several people, import the pair once per person and list, each with their own address.
- **Five minutes** until a tick in To Do reaches Ziffr (To Do does not push). The workflow reads the first 100 tasks of the list: keep the list short, or the newest tasks may not be seen.
- **Replies are one line.** Below the line that ends with `write "Reply: your text" below this line.` that the workflow writes, `Reply:` followed by text in the notes, up to 1,000 characters; a changed line is sent again as a new message. To Do shows no Thread back.
- **Memory is n8n's static data**, which holds only while the workflow is active. Deactivating and reactivating keeps it; deleting the workflow loses it, and the worst case is a `done` sent twice, which Ziffr takes as `changed: false`.
- **Ziffr allows 60 requests a minute** per Webhook; a run sends at most 30.
- Editing the title in To Do does not change it in Ziffr, and a due date set in To Do is not sent either.
- Ziffr's rules win: a Task Ziffr closed itself (a Metric archived) cannot be reopened from To Do, and the answer `409` is written down.
- **Notes are written safely.** Every value Ziffr sends (a name, the link, each line of the Task's text) has line breaks and other control characters stripped before it goes into the notes, and only a `Reply:` line **after** the last line Ziffr wrote is read, so no name can forge a reply.
- **A task speaks only for its own Action.** Ticks and replies name the Action by the task's id (the link made when it was created), never by a ref written in a task, so someone who can edit the list cannot act on other Actions by typing a ref.
- **The secret is in n8n's saved runs.** The Settings node's output is stored with each execution. In the workflow's settings, set **Save successful production executions** to *Do not save* (and failed ones too, if you can spare them), and keep who may open executions small.
- **An existing task is taken as the workflow's own only if it ends as the workflow would have written it** (its last two lines: the link and the ref line), so a task someone else made with just a ref in it is not. A task made by the earlier template has the old text and is taken only if that text is unchanged. Numbers or a comment that changed in the meantime do not make a second task.
- **A step that fails after Ziffr was answered is not tried again.** The workflow answers `200` first so Ziffr does not wait for Microsoft To Do; if Microsoft To Do then refuses, that change is lost, and the next change to the Task brings the task up to date.
- Ids from Ziffr are checked for their shape before they go into a request address, and a network error in the call to Ziffr does not throw away the answers of the calls that went through.
