# Send numbers from Zapier

Here you can have a Zap send a number from another system, such as your CRM's pipeline value, to Ziffr through a [Feed](feeds.md). Use it when that system already connects to Zapier and you do not want to type the number.

Example: every Monday a Zap reads the open pipeline in Northwind's CRM and sends it to the Metric Pipeline value.

No code is needed. For other tools, see [Connect any system to Ziffr](connect-any-system.md).

<!-- tried:start zapier/custom-request (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

Not yet tried against a real account. It is tested against recorded answers only.

<!-- tried:end -->

The Ziffr steps below were checked in Ziffr. The Zapier side comes from Zapier's help pages, read in December 2026, for the editor Zapier calls Classic Zaps. Names and menus there may differ. If you try it, please tell us what does not match.

You need:

- the role Owner or Admin in Ziffr
- a Zapier plan with **Webhooks by Zapier**, which the free plan does not have
- a Ziffr that Zapier can reach from the internet

## Make the Feed and its key

1. Open the Metric, or make one. Note its **slug**, the last part of its address, such as `pipeline-value`.
2. Open [Connections → Coming in → Feeds](https://app.ziffr.net/connectors/coming-in/feeds). If you already have a Feed, press **New Feed**.
3. Enter a **Name**, such as "CRM". Under **What sends the numbers**, leave **An automation tool (n8n, Make, Zapier)** chosen.
4. Under **Metrics it may fill (who submits)**, tick **Pipeline value**.
5. Leave **Create a key now and show it once** ticked and press **Create Feed**.
6. Press **Copy**: the key is shown only once. Press **Done**.
7. If people typed this number until now, open the Metric's **Settings** tab and, under **Who submits**, press **Remove** next to each of them.

The Feed is now listed, and the Metric's **Settings** show it under **Who submits**, in **Feeds**. To add it to another Metric later, choose it there in **Values from a Feed** and press **Add**.

For a number your system keeps current, check that the Metric's **How a period's value is made** says **Last**.

## Let Ziffr fill in the Zapier fields

Ziffr can write the URL, headers and body for you, with your address and slugs in them.

1. Open [Connections → Coming in → Feeds](https://app.ziffr.net/connectors/coming-in/feeds) (Owners and Admins), click your Feed (or make one) and open **Send values**.
2. Choose the tab **n8n / Zapier**, press **Templates**, then **Zapier**.
3. Under **Metrics**, tick the Metrics. Choose the **Feed**.
4. Press **Fill from Zapier**. Choose the Feed in **Sent by**, or **A new Feed…**.
5. Keep **Make a new Feed Key** ticked, unless you already copied a key.
6. Press **Show the copy blocks**.

You see **Copy these into Zapier** with a **Copy** button for the URL, each header and the data, and a line saying how often to run the Zap. The Feed now takes values for the ticked Metrics. Copy the key before you press **Done**.

Then [get the number](#get-the-number-in-zapier), paste the blocks into a **Custom Request** step as in [Send it](#send-it), and replace each `[number for …]` in the data with a field from your Zap.

**Fill from Zapier** is also offered after **Use a Pack**.

## Get the number in Zapier

1. Make a new Zap. Choose a **trigger**: an event in your system (a new or changed record), or **Schedule by Zapier** to run each day, week or month.
2. If the trigger does not carry the number, add the step that reads it from your system.
3. Test these steps, so that you can pick their fields later.

The number must be plain: `125000` or `-3.5`. No thousands separator, currency sign or unit. If your system gives `€125,000`, clean it first, for instance with a **Formatter by Zapier** step.

## Send it

Add the app **Webhooks by Zapier** with the event **Custom Request** and fill in these fields. Where a block shows `[…]`, pick that field from an earlier step.

**Method**

```text
POST
```

**URL** (put your Ziffr's address in place of `https://your-ziffr.example`; on the hosted Ziffr it is `https://app.ziffr.net`)

```text
https://your-ziffr.example/api/v1/feed/observations
```

**Headers**, one row each:

| Name | Value |
|---|---|
| `Authorization` | `Bearer zk_your_feed_key` |
| `Content-Type` | `application/json` |
| `Idempotency-Key` | `zapier-pipeline-value-[record ID]` |

There is one space after `Bearer`. Leave **Basic Auth** empty.

**Data**, for one value:

```json
{ "items": [{ "metric": "pipeline-value", "value": 125000 }] }
```

Put your field where `125000` stands, **without quotes**.

**Data**, for several values, one entry each:

```json
{ "items": [
  { "metric": "pipeline-value", "value": 125000 },
  { "metric": "deals-won", "value": 14, "period": "2026-11-01" }
] }
```

| Rule | Detail |
|---|---|
| Entries | At most 500. Each takes `metric`, `value` and optionally `period`. Any other field refuses the whole call, except `note`, which a Feed made with **New Feed** does not save. |
| Breakdown | A Feed made with **New Feed** takes numbers only, so a `breakdown` is refused. |
| Who submits | Every Metric in the list needs the Feed under **Who submits**. |
| A new send | For a Feed made with **New Feed**, a new number for a period replaces the Feed's earlier one. |
| A person's value | **Feed wins over other channels** on the Feed's row (on by default) decides whether a new number replaces a value a person typed. |

Leave **Data Pass-Through?**, **Unflatten** and **Return Raw Response** as Zapier sets them.

Testing this step sends the number to Ziffr for real. Try it first with a Metric made for testing.

### What to put in Idempotency-Key

The key names one delivery. If the same delivery arrives twice within 24 hours, Ziffr answers as the first time and records nothing. Build it from a fixed word, the Metric and something from the **trigger** that stays the same when Zapier tries again and is new for new numbers:

| Trigger | Key |
|---|---|
| a new record or event | `zapier-deals-won-[record ID]` |
| a changed record | `zapier-pipeline-value-[record ID]-[last changed time]` |
| a schedule | `zapier-pipeline-value-[date of the run]`; add the hour if it runs more than once a day |

- Use 1 to 200 visible ASCII characters without spaces, so not a name or a title.
- Do not use a random value or the time of sending: then a retry counts as a new delivery.
- Two Zaps that use the same Feed Key need different keys.
- The same key with other numbers answers 409 `idempotency_conflict`, and nothing is recorded.

### Which period the value goes to

Leave out `period` and the value goes to the period that is running when Ziffr receives it. To name a period, send its first day as `YYYY-MM-DD`, for instance `2026-11-01` for November. Weeks, quarters and years start as your Workspace sets them.

Send `period` when the number belongs to a particular one, or when a run near the end of a period could be sent again after it. For a month, a **Formatter by Zapier** date step can turn the trigger's date into `YYYY-MM`; then write `"period": "[that field]-01"`, with the quotes. A day that is not the first day of a period, or a period further ahead than the Metric takes, is refused. A past period that had no value is filled and marked as imported.

## Read the answer

Ziffr answers with one result for each entry, in the order you sent them:

```json
{ "results": [
  { "metric": "pipeline-value", "period": "2026-12-01", "status": "unchanged", "detail": "The set is the one this Feed sent before." },
  { "metric": "deals-won", "period": "2026-11-01", "status": "recorded", "imported": true, "detail": "The set replaced this Feed's earlier set." },
  { "metric": "no-such", "period": null, "status": "refused", "code": "not_found", "detail": "This Feed does not submit values to that Metric." }
] }
```

| `status` | Meaning |
|---|---|
| `recorded` | The value is in. |
| `unchanged` | It is the same number as before. Nothing to do. |
| `awaiting_approval` | It waits for a person to approve it. Do not send it again. |
| `locked` | The period is closed. The value went to the Metric's owner as a proposed Correction. |
| `refused` | Not taken. `code` and `detail` say why. |

**A refused entry does not stop the others, and the call still answers 200.** Zapier then shows a successful step, so check the results. Every `code` is listed under [When something goes wrong](feeds.md#when-something-goes-wrong).

A wrong call (a bad key, a value in quotes, a field Ziffr does not know) answers with a 4xx and records nothing. Zapier marks the step as errored.

## Get told when a value is refused

1. After the Custom Request, add a **Filter** step.
2. Choose the field `status` under `results`, the condition "text contains" and the value `refused`.
3. Add a step that tells you, such as an email or a Slack message with the `metric` and `detail` fields.
4. To hear about closed periods too, add an **or** rule with `locked`.
5. With several entries, check on a test run that the filter also sees a refusal in the second entry.

The Zap now goes on only when something was refused. If it has more to do after a success, use **Paths** instead.

For calls that fail as a whole, Zapier sends its own error email. Check under **Notifications** in Zapier's settings that it is not set to **Never**.

After a refusal, Ziffr keeps the answer for the key, so sending the same call again only returns the same refusal. Fix the cause, then send with a different key, for instance by adding `-2`, or type the number into Ziffr.

## When Ziffr cannot be reached

A timeout or an answer 502, 503 or 504 means "not now". The step errors and Zapier can replay it.

1. Turn on **Autoreplay** in Zapier (paid plans). Per its help pages it tries up to 5 more times: after 5 minutes, 30 minutes, 1 hour, 3 hours and 6 hours, about 10½ hours in all. It sends no error email before the last try fails.
2. If the last try fails, replay the run by hand from the Zap history within 24 hours of the first try. Later, Ziffr no longer remembers the key, and a number it had taken counts as a new delivery. Check the Metric's history first.

| Case | What happens |
|---|---|
| Replay of the errored step | Same trigger fields, so the same `Idempotency-Key`. A number Ziffr had already taken is not recorded twice. |
| Replay of the whole Zap with a changed number | 409 `idempotency_conflict`; change the key if you want the new number. |
| 429 | Too many calls or values, or an earlier call of this Feed still runs. Replay later. |
| 409 `in_progress` | The first try with this key still runs. Replay a little later. |
| Limits per Feed | About 60 calls a minute and 10,000 values a day. Send several numbers in one call. |

More: [When Ziffr cannot be reached](connect-any-system.md#when-ziffr-cannot-be-reached).

## Start the Zap by a call

A Zap with a schedule can also be started by a call ("Ziffr asks"): use the trigger **Webhooks by Zapier, Catch Raw Hook**, which hands you the headers, and add a **Filter** step right after it: continue only if the `Authorization` header exactly matches `Bearer ` and a long random key of your own. Without the filter anyone who learns the address can start the Zap. A Zapier filter cannot check Ziffr's Webhook signature, so use the key. Keep the address and the key to yourself.

## Keep the Feed Key safe

- Anyone who can open or copy the Zap, or read its run history, can read the key in the header.
- Do not share such a Zap, and do not put the key in a template, a screenshot or a support request.
- Give each system its own Feed with only the Metrics it needs. A Feed Key can record values for those and see which periods have one. It cannot read a value or see a person.
- If the key may have been seen, open **Connections → Coming in → Feeds**, press the bin icon (**Revoke**) next to it, then **New Feed Key**, and put the new key in the Zap. Do not replay old runs with the new key: Ziffr remembers delivery keys per Feed Key, so they would be recorded again.

## The steps in short

The same list the app shows after you fill from Zapier.

<!-- steps:start zapier/custom-request (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once. The files in these guides hold no key; an n8n or Make file downloaded in Ziffr with a new key holds it already.
2. In Zapier make a Zap: a trigger from your system (or **Schedule by Zapier**), then, if the trigger does not carry the number, a step that reads it.
3. Add the app **Webhooks by Zapier** with the event **Custom Request** (it needs a Zapier plan with Webhooks) and paste the method, the URL (`https://your-ziffr.example`), the headers and the body from the copy blocks Ziffr showed.
4. In the Authorization header put your Feed Key after `Bearer `. In the body replace each `[number for …]` with the field from the earlier step. Until you do, the body is not valid JSON and a run records nothing. The slugs in the body are `metric-slug`.
5. Test the step, then turn the Zap on.
6. In Ziffr press **Check my setup** under your Feed, or open https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id. It lists every Metric as ready, and says what to open and change for one that is not (for example to add the Feed under **Who submits**).

On the first run, watch for:

- In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`.
- The test answers 200 and lists one result for each figure.
- In Ziffr each Metric shows its value, with the source "Feed".
- An answer 401 means the Feed Key is wrong, ended or revoked. An answer 400 names the field that is wrong, often a number that is still `[number for …]`.
- Keep the Zap private: the key sits in it.

<!-- steps:end -->

## Check that it works

1. Open **Connections → Coming in → Feeds**. The Feed's row shows the last call and how many values were recorded and refused in the last 24 hours. **Recent calls** lists each call with its result.
2. Press **Check my setup**. Each Metric should say "Ready.".
3. Open the Metric's **History** tab. The value is listed with your Feed under **Submitted by**.

Nobody asks a Feed for a value. Give the Metric's Workflow an **Escalation** step, so the owner hears when the Zap stops sending.

## When a number is missing

Ziffr can call Zapier when the number has not arrived by its Due Date: add a Webhook with the event **A number is missing after its Due Date** (`value.missing`) and see [Run a Feed again](../automations/run-feed-again.md#make-and-zapier).

## Related

- [Feeds](feeds.md)
- [Connect any system to Ziffr](connect-any-system.md)
- [Make](../automations/make-feed.md)
- [Connections in the user guide](../user-guide/06-connecting.md#feeds-numbers-from-other-systems)
