# Webhooks

With a Webhook, Ziffr sends a signed message to another system when something happens, such as a Task given or done, and takes status back. Use it to keep a to-do app, a chat or an automation tool such as n8n in step with Ziffr.

## Add a Webhook

You need to be an Owner or Admin. Example: Northwind's n8n automation hears about new Tasks.

1. Open [Connections → Going out → Webhooks](https://app.ziffr.net/settings/webhooks) and press **New Webhook**.
2. Enter a **Name** ("n8n") and the **Address (https)** of your receiver.
3. Tick the **Events it gets**, for example **A task or question is given**, and press **Add Webhook**.
4. Copy the signing secret into your receiver; it is shown once.
5. Press **Send test event**: your receiver gets a `ping`, and the log shows its answer.

| Ziffr says | Do this |
|---|---|
| "The address has to start with https://." | Use https. |
| "That address is inside this server's own network." | Use a public address, or ask the person who runs your Ziffr. |
| "That address's name could not be found." | Check the spelling of the host name. |

More about this screen is in the [user guide](../user-guide/27-connections-and-data.md#webhooks).

## Add a Webhook of your own

1. An Owner or Admin switches on **People may add their own Webhooks** on the Webhooks page. Switching it off later asks to confirm and pauses every Personal Webhook.
2. Open [Your settings → Webhooks](https://app.ziffr.net/settings/your-webhooks).
3. Enter the **Address (https)**, tick the **Events it gets** and press **Add Webhook**.

What it may receive is under [Personal Webhooks](#personal-webhooks).

## What you get

Every message is one JSON object, `POST`ed to your address:

```json
{
  "id": "evt_00000000000000000000000000000001",
  "type": "action.created",
  "created_at": "2026-11-20T09:15:02.000Z",
  "workspace": { "id": "0d4f6a52-8f0e-4a39-9c1b-5f1d1c0f7a01" },
  "data": {}
}
```

`id` is one per happening and Webhook and is the same on every retry. `workspace` is the id only. Ignore fields you do not know: new ones may come. The [schema](../reference/webhook-events.schema.json) describes every message, and [`docs/automations/fixtures/`](../automations/fixtures/) has one example of each, made by the same code that makes the real ones.

Each Webhook chooses its events; none by default.

| Event | When | Example |
|---|---|---|
| `action.created` | A Task or Question is given to someone. | [action-created.json](../automations/fixtures/action-created.json) |
| `action.updated` | The text, assignee or Due Date changed, a reply came into the Thread, or a Task was reopened. `status` says which state it is in now. | [action-updated-reply.json](../automations/fixtures/action-updated-reply.json) |
| `action.answered` | A Question was answered, before it is closed. | [action-answered.json](../automations/fixtures/action-answered.json) |
| `action.done` | A Task is done or a Question is closed, for whatever reason (`data.reason`). | [action-done.json](../automations/fixtures/action-done.json) |
| `value.recorded` | A value counted or was replaced for a Metric, after Approval where one is needed. Never for an Import. | [value-recorded.json](../automations/fixtures/value-recorded.json) |
| `value.asked` | Someone is asked for a number. | [value-asked.json](../automations/fixtures/value-asked.json) |
| `value.reminded` | They are reminded. | [value-reminded.json](../automations/fixtures/value-reminded.json) |
| `value.update_requested` | Somebody pressed Run now, or asked for today's numbers: the Feed that sends the Metric is to run once. The Feed is named. | [value-update-requested.json](../automations/fixtures/value-update-requested.json) |
| `value.missing` | No value by the Due Date, told once; the Feed that sends the Metric is named. | [value-missing.json](../automations/fixtures/value-missing.json) |
| `value.submitted` | A number is sent in. It carries no figure; `waiting` says whether it waits for a check or an Approval. | [value-submitted.json](../automations/fixtures/value-submitted.json) |
| `value.approval_requested` | A number waits for a Self-check or an Approval. | [value-approval-requested.json](../automations/fixtures/value-approval-requested.json) |
| `value.approved` | It is approved or confirmed. | [value-approved.json](../automations/fixtures/value-approved.json) |
| `value.sent_back` | It is sent back. | [value-sent-back.json](../automations/fixtures/value-sent-back.json) |
| `value.corrected` | A recorded number is changed. | [value-corrected.json](../automations/fixtures/value-corrected.json) |
| `correction.proposed` | A Correction is proposed. For a Thread limited to a Group, a Workspace Webhook gets ids only. | [correction-proposed.json](../automations/fixtures/correction-proposed.json) |
| `value.published` | A number is published. | [value-published.json](../automations/fixtures/value-published.json) |
| `value.locked` | A period is locked. | [value-locked.json](../automations/fixtures/value-locked.json) |
| `value.unlocked` | A period is unlocked. | [value-unlocked.json](../automations/fixtures/value-unlocked.json) |
| `period.finished` | A Workflow's period is finished. | [period-finished.json](../automations/fixtures/period-finished.json) |
| `snapshot.sent` | A Snapshot is sent. | [snapshot-sent.json](../automations/fixtures/snapshot-sent.json) |
| `value.unusual` | A value waits for Approval because it is an Unusual Value. It carries no value. | [value-unusual.json](../automations/fixtures/value-unusual.json) |
| `workflow.step` | A **Call a Webhook** step of a Workflow calls (below). | [schema](../reference/webhook-events.schema.json) |
| `export.ready` | A run of a [Scheduled Export](scheduled-exports.md) is written, and sent to the storage where one is set. Only the Webhook chosen on that export. | [export-ready.json](../automations/fixtures/export-ready.json) |
| `export.failed` | A run could not be written or could not be sent to the storage. Only the Webhook chosen on that export. | [export-failed.json](../automations/fixtures/export-failed.json) |
| `alert.fired` | A **Tell** step of a Workflow fires. Only a Webhook that is chosen on that step and has **A Tell step fires** ticked. | [schema](../reference/webhook-events.schema.json) |
| `ping` | The **Send test event** button. No `workspace`; `data.webhook.name` only. | [ping.json](../automations/fixtures/ping.json) |

Where an event names a `person`, a Workspace Webhook gets their email address only in `value.asked` and `value.reminded` (the person asked); otherwise it is `null`.

An Action is a Task or a Question, so there are no separate question events: read `data.kind`.

### The "Call a Webhook" step

An Owner or Admin adds it to a Workflow of their own: a short name (such as "Fetch the CRM numbers"), when it calls (working days after the period ends, or before or after the Due Date) and which Webhooks. A Workflow has at most 3. It sends `workflow.step` once for each Metric and period, also when the Workflow runs again: `workflow`, `metric`, `period` and `link`, plus `step.name` and `value_in` for a Metric that Everyone sees. For any other Metric a Workspace Webhook gets the ids, the period and the link only. A Personal Webhook hears it for its picked Metrics that its person may see. The step holds no address, and an Access Key or an assistant cannot add or change it.

A named Webhook also needs the event ticked. Nothing is sent once the Metric is archived or has moved to another Workflow, or, for a Workspace Webhook, once the step no longer names it or the Workflow's owner is no longer an Owner or Admin.

### Export events

They carry ids, counts, sizes and an address, never a value, a name or the storage. `data.export.id` is the Scheduled Export and `data.run` the run's number. `export.ready` adds `rows`, `metrics`, `left_out`, `files` (how many), `size_bytes` and `api_url`, the [API](api.md#scheduled-exports) address that lists this run and any after it; `export.failed` has `api_url` only beside the two. A program needs an Access Key with `exports:read` for that export to fetch. There is an [n8n workflow](../automations/exports.md) for it.

The Webhook must have the event ticked **and** be chosen on the Scheduled Export. A Personal Webhook never gets these events.

### Action events

| Field | Meaning |
|---|---|
| `ref` | The Action's reference, such as `ZIF-12`. Write it into the external task so a person sees where it came from. |
| `kind`, `status` | `task` or `question`; `open`, `answered` or `closed`. A Task marked done is `answered`. |
| `title` | The task or question text, cut to 200 characters. |
| `text` | The whole task or question text, line breaks kept (at most 2,500 characters). |
| `due` | A date, or `null`. |
| `metric`, `period` | The Metric the Action is about (`id`, `name`) and its period. |
| `assignee` | `id`, `name` and `email`. Find the person in the other system by the address. |
| `asker` | `name` only. |
| `link` | A link into the app. Signing in applies; it is never a View Link. |
| `updated_at` | When the Action last changed. |
| `workspace_name` | The Workspace's name. |
| `period_label`, `due_label` | The period and the Due Date written as Ziffr writes them, such as `October 2026` and `27 Nov`. |
| `value_updated`, `value_updated_label` | Beside `value`: the day (UTC) it was last recorded, as `2026-11-03` and written out. |
| `value`, `target`, `figures` | The value and Target of the Action's period, as text; `figures` is the line made of both, such as `12,400 € of 15,000 € target (83 %)`. Each is left out when there is none to tell. |
| `history` | Up to three periods before it, newest first: `period`, `label`, `value` and `target` (may be `null`). |
| `comment` | The latest message in the Thread: `author` (the name only) and `text`, cut to 500 characters. |
| `reply` | On a reply or an answer: `text`, cut to 1,000 characters. |
| `reason` | On `action.done` only: `done`, `answered`, `closed`, `metric_archived`, `metric_deleted`, `assignee_left` or `workspace_closing`. The last four are Ziffr closing the Action itself, so no external task lingers. |
| `source` | Where the change came from: `app`, `api`, `mcp`, `email`, `slack`, `telegram`, `whatsapp`, `web_form`, `ticket_system`, `workflow`, `system` or `webhook`. For `webhook`, `webhook_id` is the id of the Webhook that reported it. Nothing about the person. |
| `external_ids` | The external tasks **this** Webhook linked to the Action (see `link` under [Status back into Ziffr](#status-back-into-ziffr)): `system`, `external_id` and `url`. Use them to find the task to update or close. Never another Webhook's. |

A number is only there once it is final: a value that waits for Approval or a Self-check, was rejected or is an Unusual Value still open is left out, as are the numbers of an archived Metric. A Task that asks someone to approve or check a value carries no comment. A proposed Correction is never carried as the comment.

Metric and value events carry `metric` (`id`, `name`), `period` and `link`; `value.recorded` adds `value` and `target` as text (`target` may be `null`).

### Redacted messages

A Webhook is not a person. It hears what every Member of the Workspace may see, and other things reach it with their words left out:

- A value event for a Metric that is not shared with Everyone is not sent at all, and nothing in the log hints at it.
- An Action event for such a Metric, or for a Thread limited to a Group, is sent **redacted**: `ref`, `kind`, `status`, `due`, `assignee`, `link`, `updated_at`, `source`, `external_ids`, `reason` when done, and `"redacted": true`. No title, text, Metric, asker, reply, numbers, comment or Workspace name. The assignee's own list can still say "A Ziffr task for you, due Friday, open it here".

Check `data.redacted` before reading `title`. The decision is made when the message is sent, not when the thing happened.

The numbers (`value`, `target`, `figures`, `history`) are left out where a calculated Metric rests on offered numbers that may not leave the Workspace's members, and for a period that holds an input period not yet final. A Personal Webhook also leaves them out where its person may read the Thread but does not see the Metric.

### What is never sent

Breakdowns, Contacts, dashboards, Share lists, the names of people other than the assignee and (in a full message) the asker and the latest comment's author, the Thread's messages before the latest one, and the value of an Unusual Value. A Personal Webhook is the exception to the words and the value: it acts as its person and gets a message in full for what that person may see when it is sent, and for an Unusual Value the number only where they may see a value waiting for Approval; it is never sent another person's email address. Personal Alerts never go to a Workspace Webhook. A change that came in from a Webhook is not sent back to that Webhook.

Messages go out in **clear text over TLS**. Workspace Keys seal data in the database, not on its way out, and the receiving system keeps what it gets as it sees fit. This is not end-to-end encryption.

## Verifying a message

Ziffr sends four headers, the same scheme as [signed replies by email](email.md#taking-replies):

| Header | Value |
|---|---|
| `X-Ziffr-Timestamp` | Unix seconds when the message was signed. Every try is signed again. |
| `X-Ziffr-Signature` | `sha256=<hex>`: the HMAC-SHA256 of `<timestamp>.<raw body>` with the Webhook's secret. |
| `X-Ziffr-Event` | The event type. |
| `X-Ziffr-Delivery` | The message `id`. |

Verify before you do anything else, and verify the **raw body**, exactly as received: parsing it and writing it out again changes it. Reject a timestamp more than five minutes from now, compare in constant time, and answer `401` or `403` to what fails.

The secret starts with `whsec_` and is shown once, when the Webhook is made or its secret replaced. Keep it where the receiver can read it, never in the recipe's file. For 24 hours after a replacement both secrets sign: the signature header then holds two values, new first, separated by a comma, so you can switch without a gap. Check against both until the old one is gone.

[`signing-example.json`](../automations/fixtures/signing-example.json) has a secret, a timestamp, a body and the headers they give, to test your code against.

### Node

```js
// ziffr-test: verify
const { createHmac, timingSafeEqual } = require("node:crypto");

// secrets: your current secret, and the old one while a replacement overlaps.
// headers: lower-case names. rawBody: the body as a string, exactly as received.
function verify(secrets, headers, rawBody, nowSeconds = Math.floor(Date.now() / 1000)) {
  const timestamp = headers["x-ziffr-timestamp"];
  const header = headers["x-ziffr-signature"];
  if (!/^\d{1,12}$/.test(timestamp || "") || !header) return false;
  if (Math.abs(nowSeconds - Number(timestamp)) > 300) return false;
  const given = header.split(",").map((h) => h.trim()).filter((h) => /^sha256=[0-9a-f]{64}$/.test(h));
  let ok = false;
  for (const secret of secrets) {
    const expected = Buffer.from("sha256=" + createHmac("sha256", secret).update(timestamp + "." + rawBody).digest("hex"));
    for (const g of given) if (timingSafeEqual(Buffer.from(g), expected)) ok = true;
  }
  return ok;
}

module.exports = { verify };
```

In n8n, switch the Webhook node's **Raw Body** option on, take the body from the binary data, and call a function like this in a Code node. A Code node may only `require` modules your n8n allows (`NODE_FUNCTION_ALLOW_BUILTIN=crypto`).

### Python

```python
# ziffr-test: verify
import hashlib, hmac, re, time

def verify(secrets, headers, raw_body, now=None):
    """secrets: current secret and the old one during a replacement. headers: lower-case names. raw_body: str as received."""
    now = time.time() if now is None else now
    timestamp = headers.get("x-ziffr-timestamp", "")
    header = headers.get("x-ziffr-signature", "")
    if not re.fullmatch(r"\d{1,12}", timestamp) or not header:
        return False
    if abs(now - int(timestamp)) > 300:
        return False
    given = [h.strip() for h in header.split(",") if re.fullmatch(r"sha256=[0-9a-f]{64}", h.strip())]
    ok = False
    for secret in secrets:
        mac = hmac.new(secret.encode(), f"{timestamp}.{raw_body}".encode(), hashlib.sha256).hexdigest()
        for g in given:
            if hmac.compare_digest(g, "sha256=" + mac):
                ok = True
    return ok
```

Both snippets are run by a test in this repository against the signing example, so they work as printed.

## Answering, retries and doing nothing twice

Answer with any `2xx` within **10 seconds**, and do the slow work afterwards. Ziffr does not follow redirects, and only sends to `https` addresses that are public. A self-hoster may let named hosts inside their own network through (`ZIFFR_WEBHOOK_PRIVATE_HOSTS`, in the [self-hosting guide](self-hosting.md)).

| Your answer | What Ziffr does |
|---|---|
| `2xx` | Done. |
| Network error, timeout, `408`, `429`, `5xx` | Tries again after 1 minute, 5 minutes, 30 minutes, 2 hours and 12 hours, then the send has failed. A `Retry-After` of up to an hour is honoured. |
| `410 Gone` | Switches the Webhook off. |
| Any other `4xx` | The send fails at once, with no retry. |

A Webhook that fails 20 sends in a row, or has had no success for three days, is switched off, and every Owner gets an email. Turning it on again resends nothing. The Webhook's page keeps a log of the last 14 days (the event, what it was about, the answer's status and the number of tries, never a body), and a failed send has **Send again**.

At least once is the promise, in no particular order. So:

- **Dedupe on the message `id` in the signed body** (`X-Ziffr-Delivery` carries the same value, but only the body is signed). Keep the ids you have handled for a day and skip a repeat.
- **Apply the newest.** Compare `updated_at` with the last one you saw for that `ref` and ignore what is older.
- **Check before you change.** Closing an external task that is closed is a no-op; creating one that exists is a lookup. Find the task by `external_ids`, and for a first event by the `ref` in its notes.
- **No echo:** Ziffr does not send a change back to the Webhook that reported it. Other Webhooks get it, with `source.type: "webhook"`.

A Task given to someone who also gets it in Slack is one Action: an answer in Slack sends `action.done` with `source.type: "slack"` to your Webhook, so your recipe closes the external task.

## Status back into Ziffr

A recipe reports to one address:

```
POST https://<your Ziffr>/api/webhooks/<webhook id>/in
```

The id is in the Webhook's page. The body is JSON of at most 16 KB, signed **exactly as the messages you get**: `X-Ziffr-Timestamp` and `X-Ziffr-Signature: sha256=<hex>` over `<timestamp>.<raw body>` with the Webhook's secret. A request is taken once, by its timestamp and body, and the signature header must be exactly one `sha256=<64 lowercase hex>` entry (two, comma-separated without spaces, during a secret overlap): to try again, sign again with a new timestamp. Anything unknown, unsigned, old, replayed or switched off answers `404` alike, so the answer says nothing about whether the id exists.

In Node, signing is one line:

```js skip="a fragment: secret and body come from the receiving code"
const { createHmac } = require("node:crypto");
const timestamp = Math.floor(Date.now() / 1000);
const signature = "sha256=" + createHmac("sha256", secret).update(timestamp + "." + body).digest("hex");
```

The request acts **as the Webhook**, not as a person (a Personal Webhook acts as its person: see [Personal Webhooks](#personal-webhooks)), and only on Actions that were sent to it. It reads nothing. In Ziffr the change shows "via" the Webhook's name, and the Audit Log names the Webhook.

| `op` | Body | What it does |
|---|---|---|
| `link` | `{ "op": "link", "ref": "ZIF-12", "system": "microsoft-todo", "external_id": "…", "url": "https://…" }` | Says "this Action is that external task". `system` is a short label you choose (letters, digits and dashes, at most 40), `external_id` at most 200 characters, `url` optional and `https`. An Action holds up to 10 links, one per system. Every later event to this Webhook carries them in `external_ids`. Do it right after you create the external task. |
| `done` | `{ "op": "done", "ref": "ZIF-12" }` | Marks a **Task** done. A Question is answered, not marked done. |
| `reopen` | `{ "op": "reopen", "ref": "ZIF-12" }` | Reopens a Task that was marked done, when the person un-ticks it. Not a Question, and not a Task Ziffr closed itself. |
| `reply` | `{ "op": "reply", "ref": "ZIF-12", "text": "…" }` | Adds a message to the Thread. Up to 1,000 characters. |
| `answer` | `{ "op": "answer", "ref": "ZIF-12", "text": "…" }` | Answers a **Question**. |

Name the Action by `ref`, or, once linked, by `"system"` and `"external_id"` instead. The text of `reply` and `answer` is untrusted: it is only ever shown, never read as a command, a value or a Correction.

Every call that is understood answers `200` with the result, so any call may be repeated:

```json
{ "changed": true, "status": "answered" }
```

`changed: false` means the Action was already in that state, and counts as success. **The first change wins**: a Task done in Slack and then in To Do stays as the first made it.

| Status | Meaning |
|---|---|
| `400` | The body is not JSON, or a field is missing or wrong (`message` says which). |
| `404` | Unknown, unsigned, old, replayed or switched off; or the Action was never sent to this Webhook and never linked by it. |
| `409` | Ziffr's rules do not allow it: a Question marked done, a Task Ziffr closed reopened, an Approval or Self-check, an external task already linked to another Action, too many links. |
| `413` | Over 16 KB. |
| `429` | More than 60 signed requests in a minute, or too many failed requests from your address (see Limits). Wait for `Retry-After`. |

## Starting a Workflow

A Workspace Webhook can also start a Workflow: your scheduler or script calls Ziffr, and Ziffr does what **Run now** does (today's requests, reminders and escalations).

It is off for every Workflow. An Owner or Admin opens the Workflow, goes to **Settings**, and under **Start by a Webhook call** ticks the Webhooks that may start it. Personal Webhooks cannot. No Access Key, assistant, template, Pack or import can switch it on.

Send the call to the same address as [status back](#status-back-into-ziffr), signed the same way, with the Webhook's secret:

```json
{ "op": "start", "workflow": 12 }
```

The number is the Workflow's, shown on the settings screen. The answer says only whether it ran:

| Answer | Meaning |
|---|---|
| `200 {"ran": true}` | The Workflow ran. |
| `200 {"ran": false}` | Today's run was done already, by the clock, by **Run now** or by an earlier call. Nothing was sent twice. |
| `404` | The call does not fit: an unknown or switched-off Webhook, a wrong signature, an old timestamp, a replay, too many calls, or a Workflow this Webhook may not start. Ziffr does not say which. |

A call never approves anything, records a value or changes the Workflow. Each start is in the Audit Log with the Webhook as its origin.

## Personal Webhooks

A **Personal Webhook** is a Webhook that one person adds for themselves, under **Your settings → Webhooks**, once an Owner or Admin has ticked **People may add their own Webhooks** on **Connections → Going out → Webhooks**. Everything above applies to it, the signing, the secret, the retries, the log and the status back, except what it hears and who it acts as. The person who adds it is covered in the [user guide](../user-guide/28-your-settings.md#your-webhooks); this section is for the program that receives.

**What it hears.** A Personal Webhook acts as its person. When a message is about to go out, Ziffr asks, with the same rules that decide what that person sees in the app, whether they may see it now: their role, Shares, Groups and Thread limits as they are at that moment, not as they were when the thing happened. If they may, the message is sent **in full**; if not, it is **not sent**, and nothing in the log hints at it. There is no redacted form, so `data.redacted` never appears. Which events:

| Event | What it hears |
|---|---|
| `action.created`, `action.updated`, `action.answered`, `action.done` | Actions given to the person or asked by them, not every Action they could see; and only if they may read its Thread. |
| `value.recorded`, `value.unusual` | The Metrics the person picked, up to 50, each one they see (not archived, not Derived). On `value.unusual` the number is there only where the person may see a value waiting for Approval: the Metric's Owner, an Approver, the one who submitted it. Others get the message without it. |
| The events of a number's journey (`value.asked` to `value.unlocked`, `correction.proposed`) | The picked Metrics the person sees; a step from a Thread limited to a Group only if they may read that Thread. |
| `period.finished`, `snapshot.sent` | A Workflow with a picked Metric, where the person may see it. |
| `alert.fired` | The person's own Alerts that name this Webhook (below). |
| `ping` | The test button. |

None is chosen by default. A picked Metric the person has lost sight of is skipped, and the page says so.

**The full message** has every field described under [What you get](#what-you-get) and nothing else: no Breakdowns, Contacts, dashboards, Share lists or Thread messages before the latest one. The numbers are the ones that person sees (a Total's sum is of the parts they may see). Of people, a message names the assignee, the asker and the latest comment's author, and carries an email address only when it is the person's own: a Personal Webhook is not a way to collect teammates' addresses, so `assignee.email` can be `null` on a Task the person asked of someone else.

**Alerts.** An Alert's form has **Also send to** with the person's Personal Webhooks (up to 3 per Alert; none ticked at first). The Alert still tells the person as usual; a ticked Webhook also gets `alert.fired` with `metric`, `period`, `value`, `target`, the condition and a link, once each time the Alert fires. It is judged again when it is sent: if the person lost sight of the Metric, the Alert is paused or no longer names the Webhook, the Webhook is off or gone, or the value no longer meets the condition (for a missing value: it has arrived), nothing is sent. An Alert on a missing value sends `value` as an empty text. Only the person can tick a Webhook on their Alert: an Access Key, an API call or an assistant cannot. A Workspace Webhook never gets an Alert.

**Status back as the person.** `POST /api/webhooks/<id>/in` takes a Personal Webhook's signed requests, with the same body, signature, replay claim and answers. It acts **as the person**, for Actions sent to this Webhook that the person can still see: `link`, `done`, `reply`, `answer` and `reopen`. `done`, `reopen` and `answer` only for Actions given to the person; `reply` also for one they asked. The Thread says "Marked done in <Webhook name>" and the change is the person's. It can never approve or send back a value, share, invite or change a setting. The switch, the person's role and their sight are checked at every request; a request that fails any of them answers the same `404` as an unknown id.

**Limits.** 3 Personal Webhooks per person per Workspace (they do not count against the Workspace's 5); 1,000 sends per person per day, and every send also counts against the Workspace's 10,000 a day. The address rules are the Workspace Webhooks': https only, no private, loopback or link-local address, no redirect. The operator's `ZIFFR_WEBHOOK_PRIVATE_HOSTS` applies to Personal Webhooks too, except in a trial.

**When it stops.** Turning the Workspace's switch off pauses every Personal Webhook: events in that time are dropped, not queued, and each person's page says why; turning it on again resumes them. A Personal Webhook ends, with its queue and log, when its person leaves the Workspace, becomes a Guest or Contact, or deletes their account. An Owner or Admin can remove one (the person is told who did), and sees whose it is, its masked address, events, state and the log's statuses and times, never the messages. After a run of failed sends it switches itself off and tells its person.

**Trials.** A Trial Workspace may add Webhooks of both kinds, 2 in all and 200 sends a day, to public addresses only. The operator can switch that off (see Limits).

**What leaves** is the same as for any Webhook: clear text over TLS, not end-to-end, kept by the receiving system as it sees fit. The person answers for where their data goes there.

## Limits

| | |
|---|---|
| Webhooks per Workspace | 5 |
| Message size | 16 KB |
| Sends per Workspace per day | 10,000; past that they wait for tomorrow (UTC). The page shows how many of the day are used, and the Owners are told once that day |
| Log | 14 days |
| Answer within | 10 seconds |
| Requests back | 60 a minute per Webhook, 16 KB each |
| Failed requests, before the secret is opened | 20 a minute per Webhook and network address (an IPv6 sender counts by its /56) or 100 a minute to all Webhooks together, then 429; past 600 a minute for the Webhook as a whole only known senders pass, plus up to 60 new addresses a minute that have not failed (an address whose valid signed request was taken in the last day, 16 per Webhook, remembered by the Ziffr process that saw it). A known sender whose address keeps failing against that Webhook (counted since its last success) is refused too, and an address with 200 failures a minute to one Webhook is refused whatever its successes, but failures by others behind the same address against other Webhooks do not revoke it. A sender that is neither known nor lucky in the new-address budget waits until a flood eases. Signed requests are never counted by it, and made-up Webhook ids count only against their sender's address. A gate in memory, per Ziffr process |
| Links per Action | 10 |
| Secret overlap after a replacement | 24 hours |

Self-hosting: the gate counts per network address only when `ZIFFR_PROXY_HOPS` is set. Without it no sender can be known or admitted as new, so a flood of failed requests past 600 a minute locks out the real sender until it stops.

Webhooks are available at every Plan. The demo has none. A trial may have 2 and send 200 a day, to public addresses only (the operator's `ZIFFR_WEBHOOK_PRIVATE_HOSTS` never applies to a trial); the operator can switch Webhooks off for trials with `ZIFFR_TRIAL_WEBHOOKS=false` or **Installation settings → Trials → Webhooks in trials**.

## Templates

Ready-made n8n workflows, both directions, are in [`docs/automations/`](../automations/): [Microsoft To Do](../automations/microsoft-todo.md), [Google Tasks](../automations/google-tasks.md), [Planner](../automations/planner.md), [Asana](../automations/asana.md) and [Todoist](../automations/todoist.md). Slack needs none: Ziffr's own Slack app sends Tasks with a Done button. A Webhook is sent every Action of the Workspace, so the task-list workflows take only the Tasks of the person whose address you put in their `assigneeEmail` setting. Import them, fill in the Settings node and they do what this guide describes: verify, dedupe, link and report back. Ziffr does not support the other system.

To start a Feed's workflow again on `value.missing`: [Run a Feed again](../automations/run-feed-again.md).

## Test a receiver without Ziffr

Add a Webhook on **Connections → Going out → Webhooks** with your address, choose events and use **Send test event**: it sends a `ping`, signed like the rest, and the log shows the answer. To test a receiver without Ziffr, post a fixture with the headers from `signing-example.json`.

## Related

- [Feeds](feeds.md): numbers coming in
- [Scheduled Exports](scheduled-exports.md)
- [Webhook message schema](../reference/webhook-events.schema.json)
