# Send numbers from Zapier

A step-by-step guide for a Zap that sends a number from another system to Ziffr, through a [Feed](feeds.md). No code. For other tools, see [Connect any system to Ziffr](connect-any-system.md).

<!-- tried:start zapier/custom-request (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

Not yet tried against a real account. It is tested against recorded answers only.

<!-- tried:end -->

The Ziffr side comes from the API as it is built. The Zapier side comes from Zapier's help pages, read in December 2026, for the editor Zapier calls Classic Zaps. Names and menus there may differ. If you try it, please tell us what does not match.

You need to be an Owner or Admin in Ziffr, and a Zapier plan with **Webhooks by Zapier**, which the free plan does not have. Your Ziffr must be reachable from the internet.

**Let Ziffr fill it in.** On a Metric, under **Who submits**, choose **Fill from Zapier** (also offered after **Use a Pack**). It adds the Feed to the Metric, makes a Feed Key if you ask, and shows the URL, headers and body of [step 3](#3-send-it) with your address and slug in them. Then you only need steps 2, 4 and 5.

## 1. Make the Feed and its key

1. Make the Metric, or pick one you have. Note its **slug**, the last part of its address, such as `pipeline-value`.
2. In Ziffr, open **Connections → Coming in → Feeds**. Make a Feed named after your system, such as "CRM".
3. Make a **Feed Key** for it, with an end date within a year. Copy it: it is shown once.
4. On each Metric, open **Who submits**, pick the Feed and add it.

For a number your system keeps current, set the Metric's **How a period's value is made** to **Last**, so a new number replaces the earlier one.

## 2. Get the number

1. In Zapier, make a new Zap. Choose a **trigger**: an event in your system (a new or changed record), or **Schedule by Zapier** to run each day, week or month.
2. If the trigger does not carry the number itself, add the step that reads it from your system.
3. Test these steps, so that their fields can be picked later.

The number must be plain: `125000` or `-3.5`. No thousands separator, no currency sign, no unit. If your system gives `€125,000`, clean it first, for instance with a **Formatter by Zapier** step.

## 3. Send it

Add the app **Webhooks by Zapier** with the event **Custom Request**, and fill in these fields. Where a block shows `[…]`, pick that field from an earlier step.

**Method**

```text
POST
```

**URL** (put your Ziffr's address in place of `https://your-ziffr.example`)

```text
https://your-ziffr.example/api/v1/feed/observations
```

**Headers**, one row each:

| Name | Value |
|---|---|
| `Authorization` | `Bearer zk_your_feed_key` |
| `Content-Type` | `application/json` |
| `Idempotency-Key` | `zapier-pipeline-value-[record ID]` |

There is one space after `Bearer`. Leave **Basic Auth** empty: Ziffr does not use it.

**Data**, for one value:

```json
{ "items": [{ "metric": "pipeline-value", "value": 125000 }] }
```

Put your field where `125000` stands, **without quotes**.

**Data**, for several values, one entry for each, at most 500:

```json
{ "items": [
  { "metric": "pipeline-value", "value": 125000 },
  { "metric": "deals-won", "value": 4, "period": "2026-11-01" }
] }
```

Each entry takes `metric` and `value`, and optionally `period` and `breakdown` (`[{ "label": "North", "value": 70000 }]`). Any other field refuses the whole call. Every Metric in the list must have the Feed under **Who submits**.

Leave **Data Pass-Through?**, **Unflatten** and **Return Raw Response** as Zapier sets them.

Testing this step sends the number to Ziffr for real. Try it first with a Metric made for testing.

### What to put in Idempotency-Key

The key names one delivery. If Zapier sends the same delivery twice within 24 hours, Ziffr answers as the first time and records nothing. Build it from a fixed word, the Metric and something from the **trigger** that is the same when Zapier tries again and new for new numbers:

| Trigger | Key |
|---|---|
| a new record or event | `zapier-deals-won-[record ID]` |
| a changed record | `zapier-pipeline-value-[record ID]-[last changed time]` |
| a schedule | `zapier-pipeline-value-[date of the run]`; add the hour if it runs more than once a day |

It must be 1 to 200 visible ASCII characters without spaces, so do not use a name or a title. Do not use a random value or a time read at the moment of sending: then a retry is a new delivery. Two Zaps that use the same Feed Key need different keys.

The same key with other numbers is refused with 409 `idempotency_conflict`, and nothing is recorded.

### Which period the value goes to

Leave out `period` and the value goes to the period that is running when Ziffr receives it. To name a period, send its first day as `YYYY-MM-DD`: a week's Monday, or the first of a month. Quarters and years start as your Workspace's year does.

Send `period` when the number belongs to a particular one, or when a run near the end of a period could be sent again after it: a retry hours later would otherwise land in the next period. For a month, a **Formatter by Zapier** date step can turn the trigger's date into `YYYY-MM`, and you write `"period": "[that field]-01"`, with the quotes. A day that is not the first day of a period, or lies in the future, is refused.

## 4. Read the answer

Ziffr answers with one result for each entry, in the order you sent them:

```json
{ "results": [
  { "metric": "pipeline-value", "period": "2026-12-14", "status": "recorded", "imported": false, "detail": "Recorded." },
  { "metric": "deals-won", "period": "2026-11-01", "status": "refused", "code": "not_found", "detail": "This Feed does not submit values to that Metric." }
] }
```

| `status` | Meaning |
|---|---|
| `recorded` | The value is in. |
| `awaiting_approval` | It is in and waits for a person to approve it. Do not send it again. |
| `locked` | The period is closed. The value went to the Metric's owner as a proposed Correction. |
| `refused` | Not taken. `code` and `detail` say why. |

**One refused entry does not stop the others, and the call still answers 200.** Zapier then shows a successful step. So check the results, not only that the step passed. Every `code` is listed in the Feeds guide under [When something goes wrong](feeds.md#when-something-goes-wrong).

A wrong call (a bad key, a value in quotes, a field Ziffr does not know) is different: Ziffr answers with a 4xx, records nothing, and Zapier should mark the step as errored.

### Alert yourself on a refusal

After the Custom Request, add a **Filter** step:

1. Field: the `status` under `results` from the Custom Request step.
2. Condition: text contains.
3. Value: `refused`.

Then add a step that tells you, such as an email or a Slack message with the `metric` and `detail` fields. The Zap goes on only when something was refused. To hear about closed periods too, add an **or** rule with `locked`. With several entries, check on a test run that the filter sees a refusal in the second entry and not only in the first. Use **Paths** instead if the Zap has more to do after a success.

For calls that fail as a whole, Zapier sends its own error email. Check under **Notifications** in Zapier's settings that it is not set to **Never**.

### After a refusal

Ziffr keeps the answer for the key, refusals included, so sending the same call with the same key again only returns the same refusal. Fix the cause first. Then send with a different key, for instance by adding `-2` to it, or type the number into Ziffr.

## 5. When Ziffr cannot be reached

A timeout or an answer 502, 503 or 504 means "not now". The step errors and Zapier can replay it.

- **Turn on replay.** Zapier calls it **Autoreplay** (paid plans). Per its help pages it tries up to 5 more times: after 5 minutes, then 30 minutes, 1 hour, 3 hours and 6 hours, about 10½ hours in all. It sends no error email before the last try fails.
- **The key protects you.** A replay of the errored step carries the same trigger fields, so the same `Idempotency-Key`. If Ziffr had taken the first try and only the answer got lost, nothing is recorded twice.
- **After the last try fails**, replay the run by hand from the Zap history within 24 hours of the first try. Later than that, Ziffr no longer remembers the key, and a number it had taken counts again. To check first, look at the Metric's history.
- **Replaying the whole Zap** reads your system again. If the number has changed, Ziffr answers 409 `idempotency_conflict` and records nothing. Change the key if you do want the new number.

A 429 means too many calls or values, or that an earlier call of this Feed still runs. A replay later is fine. A 409 `in_progress` means the first try with this key still runs: replay a little later. The limits are about 60 calls a minute and 10,000 values a day for each Feed, so send several numbers in one call rather than one call each.

More on each answer: [When Ziffr cannot be reached](connect-any-system.md#when-ziffr-cannot-be-reached).

## 6. Keep the Feed Key safe

- The key sits in the header of the Custom Request step. Treat everyone who can open or copy that Zap, or read its run history, as able to read it.
- Do not share such a Zap, and do not put the key in a template, a guided template, a screenshot or a support request.
- Give each system its own Feed with only the Metrics it needs. A Feed Key can record values for those and see which periods have one. It cannot read a value or see a person.
- If the key may have been seen, revoke it under **Connections → Coming in → Feeds**, make a new one and put it in the Zap. Ziffr remembers delivery keys for each Feed Key on its own, so do not replay old runs with the new key: they would be recorded again.

## The steps in short

The same list the app shows after you fill from Zapier.

<!-- steps:start zapier/custom-request (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once, and it is never in the file.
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

**Connections → Coming in → Feeds** shows the Feed's recent calls and how many values were recorded and refused in the last 24 hours. The Metric's history shows the value under the Feed's name. Nobody asks a Feed for a value, so give the Metric's Workflow an **Escalation** step: that is how the owner hears that the Zap stopped sending.
