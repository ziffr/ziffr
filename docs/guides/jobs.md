# Scheduled jobs

Ziffr asks for values, sends messages and cleans up on a clock, and something outside the app has to call these jobs. Read this if you run Ziffr without Docker Compose, or want to know what runs when.

## With Docker Compose

You do nothing. The `clock` container makes the secret and calls every job on time. To see what it did:

```sh skip="needs a running Docker Compose stack"
docker compose logs clock
```

## Call the jobs yourself

Use your platform's scheduler, a cron line, or any service that can make an HTTP request. All jobs take the same secret and are safe to call as often as you like.

1. Make a secret of at least 32 characters and set it for the app. Without it every job is off.

```sh skip="a setting for the server"
ZIFFR_JOB_SECRET=$(openssl rand -hex 32)
```

2. Start the app again.
3. Add the calls to your scheduler. In a crontab, set the secret on a line of its own first:

```sh skip="a crontab line with the job secret, which the test app does not set"
ZIFFR_JOB_SECRET=paste-the-secret-here
0 * * * *    curl -fsS -X POST -H "Authorization: Bearer $ZIFFR_JOB_SECRET" https://ziffr.example.com/api/jobs/workflows
10 * * * *   curl -fsS -X POST -H "Authorization: Bearer $ZIFFR_JOB_SECRET" https://ziffr.example.com/api/jobs/heads-ups
30 * * * *   curl -fsS -X POST -H "Authorization: Bearer $ZIFFR_JOB_SECRET" https://ziffr.example.com/api/jobs/release-reminders
45 7-16 * * * curl -fsS -X POST -H "Authorization: Bearer $ZIFFR_JOB_SECRET" https://ziffr.example.com/api/jobs/tips
*/5 * * * *  curl -fsS -X POST -H "Authorization: Bearer $ZIFFR_JOB_SECRET" https://ziffr.example.com/api/jobs/deliveries
*/5 * * * *  curl -fsS -X POST -H "Authorization: Bearer $ZIFFR_JOB_SECRET" https://ziffr.example.com/api/jobs/exports
* * * * *    curl -fsS -X POST -H "Authorization: Bearer $ZIFFR_JOB_SECRET" https://ziffr.example.com/api/jobs/replies
*/5 * * * *  curl -fsS -X POST -H "Authorization: Bearer $ZIFFR_JOB_SECRET" https://ziffr.example.com/api/jobs/workspace-keys
*/5 * * * *  curl -fsS -X POST -H "Authorization: Bearer $ZIFFR_JOB_SECRET" https://ziffr.example.com/api/jobs/account-deletions
*/5 * * * *  curl -fsS -X POST -H "Authorization: Bearer $ZIFFR_JOB_SECRET" https://ziffr.example.com/api/jobs/calculated
* * * * *    curl -fsS -X POST -H "Authorization: Bearer $ZIFFR_JOB_SECRET" https://ziffr.example.com/api/jobs/hierarchy-sums
*/5 * * * *  curl -fsS -X POST -H "Authorization: Bearer $ZIFFR_JOB_SECRET" https://ziffr.example.com/api/jobs/chat-proposals
*/5 * * * *  curl -fsS -X POST -H "Authorization: Bearer $ZIFFR_JOB_SECRET" https://ziffr.example.com/api/jobs/assistant-proposals
40 2 * * *   curl -fsS -X POST -H "Authorization: Bearer $ZIFFR_JOB_SECRET" https://ziffr.example.com/api/jobs/retention
45 2 * * *   curl -fsS -X POST -H "Authorization: Bearer $ZIFFR_JOB_SECRET" https://ziffr.example.com/api/jobs/ask-log
50 2 * * *   curl -fsS -X POST -H "Authorization: Bearer $ZIFFR_JOB_SECRET" https://ziffr.example.com/api/jobs/raw-records
10 4 * * *   curl -fsS -X POST -H "Authorization: Bearer $ZIFFR_JOB_SECRET" https://ziffr.example.com/api/jobs/unused-workspaces
40 4 * * *   curl -fsS -X POST -H "Authorization: Bearer $ZIFFR_JOB_SECRET" https://ziffr.example.com/api/jobs/usage-rollup
50 4 * * *   curl -fsS -X POST -H "Authorization: Bearer $ZIFFR_JOB_SECRET" https://ziffr.example.com/api/jobs/audit-addresses
10 5 * * *   curl -fsS -X POST -H "Authorization: Bearer $ZIFFR_JOB_SECRET" https://ziffr.example.com/api/jobs/organisation-requests
5 * * * *    curl -fsS -X POST -H "Authorization: Bearer $ZIFFR_JOB_SECRET" https://ziffr.example.com/api/jobs/billing-mails
0 7 * * *    curl -fsS -X POST -H "Authorization: Bearer $ZIFFR_JOB_SECRET" https://ziffr.example.com/api/jobs/usage-digest
```

4. Call one job by hand to check. A job answers only counts, for example how many Workspaces ran or failed. Without the secret, with a wrong one, or for a job that is switched off, it answers 404.

## Every job

All are `POST /api/jobs/<name>`. "Every five minutes" and the times are what the Docker clock does, in UTC.

| Name | Call it | What it does |
| --- | --- | --- |
| `workflows` | every hour | Runs each Workspace's Workflows once a day ([the day's run](#the-days-run)): asks for missing values, reminds before the Due Date, escalates after it, reminds people of Tasks due within two days ([spec 0005](../specs/0005-workflows-on-a-clock.md)). Takes the Snapshots of dashboards set to take them by themselves, once their period's Metrics are Locked or their wait is over ([spec 0013](../specs/0013-dashboard-snapshots.md)). Sends the Marketplace's daily message while that connection is on ([spec 0070](../specs/0070-marketplace-connection.md)) |
| `deliveries` | every few minutes | Sends waiting email, Slack and Telegram messages: Prompts, reminders, Escalations, requests for missing values, retries after a failure and messages held back by the sending limits ([email](email.md), [Slack](slack.md)). Also the welcome email (`ZIFFR_WELCOME_MAIL`), the Setup Reminders after 2 and 7 days (same switch), and once a day from 06:00 UTC the summary of new trials to Installation Admins (`ZIFFR_TRIAL_SUMMARY`) |
| `exports` | every five minutes | Writes each due Scheduled Export once, and deletes files past their time (48 hours, or `ZIFFR_EXPORT_KEEP_HOURS`) or that may no longer be given out ([spec 0132](../specs/0132-scheduled-exports.md)). Pushes ready runs to S3-compatible storage or SFTP, a folder per run, `manifest.json` last. On SFTP the login needs to make folders, create files and rename them; a cut-off attempt may leave a `.part-…` file. Nothing is sent before the server's host key is confirmed, and a changed key fails the run. A failed push is retried with growing waits (5 minutes, then three times as long, at most 6 hours) until the files expire; then the Owners get one email. `ZIFFR_EXPORT_PUSH=false` stops all pushing |
| `hierarchy-sums` | every five seconds (every minute if sums may lag) | Recalculates the sums of Hierarchies touched by a value, a Correction, an Approver's decision or a change to the Hierarchy ([spec 0131](../specs/0131-hierarchies.md)). Screens say "Updating" until done |
| `heads-ups` | every hour (clock: at ten past) | Looks for pairs of Metrics that started or stopped moving together, and makes Heads-up messages ([Heads-ups](#heads-ups), [spec 0041](../specs/0041-analysis-in-plain-words.md)) |
| `release-reminders` | every hour (at half past) | Reminds the Owner of each Release List with a reminder (weekly, monthly, quarterly, half-yearly or yearly), once per period, on the working day after the period the Owner chose (3 by default), if Metrics have new values. Sends nothing to Recipients and publishes nothing |
| `demo-reset` | nightly (clock: 03:30), or every 15 minutes where visitors may change the demo | Seeds the demo Workspace again. See [The demo's reset](#the-demos-reset) |
| `trial-cleanup` | every hour, only where trials are offered (`ZIFFR_TRIAL_DAYS`) | Reminds Owners of Trial Workspaces that end within a day, closes ended ones (revokes keys, disconnects Slack and Telegram) and deletes those ended a week ago, with their Owners when it was their only Workspace. 404 where trials are off |
| `replies` | every minute, only with a Mailbox for replies | Reads the Mailbox over IMAP (TLS, at most 50 messages a run) and records replies ([spec 0083](../specs/0083-replies-by-mailbox.md)). A message without a valid code in its address is left alone. Others are deleted once saved; duplicates and too-large or broken ones are deleted (the person gets a short refusal for the latter). A reply waiting for confirmation stays 14 days. If the Mailbox cannot be reached nothing is deleted; after 3 failed runs the Installation Admins are told once, and once more when it works again |
| `account-deletions` | every few minutes | Deletes accounts and Workspaces whose confirmed deletion day has come and sends the reminder a day before. Without it they wait forever |
| `unused-workspaces` | daily (04:10) | Where `ZIFFR_DELETE_UNUSED_AFTER_DAYS` and a default Workspace Limit are set: warns Owners of Workspaces on the default limit that were unused that long, and deletes those still unused 14 days later |
| `workspace-keys` | every five minutes | Gives each Workspace a Workspace Key, re-wraps keys after `ZIFFR_SECRETS_KEY` changed, seals older data and retires old key versions, a few hundred rows at a time. Also finishes erasing a Value Note from Snapshots and View Links, and once gives the Nordwind Workspaces made before Sections the demo's Sections. Answers `waiting: true` without a `ZIFFR_SECRETS_KEY`; progress shows in the Installation settings |
| `calculated` | every five minutes | Stores the values of Metrics calculated over offered numbers, from final values only, and again when a source corrects one. It writes nothing for an Offer that is no longer live |
| `retention` | daily (02:40) | Starts confirmed Retentions and condenses or deletes old values ([Retention](#retention)) |
| `raw-records` | daily (02:50) | A Locked period loses its Raw Records (the figure stays). A period that ended N days ago and was never Locked (35 by default, set per Workspace or Metric) has them folded into one summary |
| `organisation-requests` | daily (05:10) | Reminds Owners and Admins once of an Organisation Request unanswered for 14 days |
| `billing-mails` | hourly (at five past) | Only while `ZIFFR_BILLING_AT_ORGANISATION` is on: tells Organisation Admins when the Billing Owner changed, and sends other one-time billing mails |
| `usage-digest` | daily (07:00) | On days 1 to 7 of a month, queues the monthly usage email to each Owner with something unused (not trials, not the demo, not within 90 days of counting), once per Owner and month. Needs working email and a `ZIFFR_SECRETS_KEY` or `ZIFFR_JOB_SECRET` to sign the unsubscribe link |
| `usage-rollup` | daily (04:40) | Writes yesterday's [Usage](usage.md) figures, fills missed days and forgets view counts older than 400 days. Sends nothing |
| `tips` | hourly in the daytime (45 past, 07:00 to 16:00) | Sends due Tips to people who said yes, at most one each. Needs working email and a signing secret, as above; does nothing while Tips are off |
| `chat-proposals` | every five minutes | Ends changes proposed in a chat app and not confirmed within ten minutes; deletes decided ones after 30 days |
| `assistant-proposals` | every five minutes | The same for changes an assistant prepared; also finishes what a broken-off run left |
| `ask-log` | daily (02:45) | Deletes Ask Ziffr questions older than 30 days; usage counts stay |
| `audit-addresses` | daily (04:50) | Clears the network address from Installation audit lines older than 90 days |
| `telegram-poll` | in a loop, only on a laptop without a public address | Fetches Telegram updates (`ZIFFR_TELEGRAM_POLLING=1`; `pnpm telegram:poll`). Does nothing with a webhook |
| `feedback` | every five minutes, hosted Ziffr only | Files open Feedback on GitHub without naming the person, and posts replies ([spec 0049](../specs/0049-feedback.md)). Needs `ZIFFR_FEEDBACK_GITHUB_TOKEN`, `ZIFFR_FEEDBACK_GITHUB_REPO` and `ZIFFR_FEEDBACK_GITHUB_CATEGORY_ID` (503 if missing) |
| `showcase` | every 15 seconds, where `ZIFFR_SHOWCASES` is on | Runs one step of one Showcase job (apply, verify, reset, delete or cancel) and queues expired Showcases for deletion and the daily reset (after `ZIFFR_SHOWCASE_RESET_HOUR`, default 3, in `ZIFFR_SHOWCASE_TIMEZONE`). At most two jobs run at once. See the [Showcase guide](showcase-self-hosted.md) |
| `showcase-admin` | by hand, never on a clock | Makes Showcase Partners and Keys without SQL: `docker compose exec app node docker/showcase-admin.mjs partner create <slug> <name> --admin <address>` (also `partner list`, `suspend`, `restore`, `key make`, `key list`, `key revoke`). A key's secret is shown once |

## The day's run

Owners and Admins set the Workspace's time zone and the hour its Workflows run under **Workspace → Settings → General** (UTC and 08:00 until they do). The first call after that hour runs the day; later calls that day do nothing, also with two servers. A failed Workspace is marked so and the others continue. The demo is never run by the clock: where visitors may change the demo, **Run workflows** on the Workflows page runs them as of a pretend day.

## The demo's reset

- A reset reseeds the demo in one locked step, then restores pins, Snapshots and examples. There is no reset button in the app. The job answers `{ "reset": false }` when the demo was seeded less than a minute before. Where the demo is not offered (`ZIFFR_DEMO=0`) it still seeds it, closed to visitors, because [Nordwind Workspaces](../specs/0063-practice-workspace.md) are copied from it, so call it nightly there too; only a Showcase-only Ziffr without the demo answers 404.
- Without `ZIFFR_DEMO_CHANGES`, every call resets, and the clock calls nightly.
- With `ZIFFR_DEMO_CHANGES=1` **and** `ZIFFR_DEMO_ONLY=1`, visitors may change the demo. Call the job at 10, 25, 40 and 55 past each hour. It resets only a demo that was changed or is a day old or from an earlier UTC date. With the Docker clock, set both in your settings file.
- Visitors' limits need `ZIFFR_DEMO_ADDRESS_KEY` and `ZIFFR_PROXY_HOPS`.
- Each call applies the setting, so switching it off closes the demo to changes at the next call. A change made after a reset is refused with "The demo was reset; reload."

How to open, measure and close such a demo: [Running a public demo that visitors may change](self-hosting.md#running-a-public-demo-that-visitors-may-change).

## Retention

The job does nothing where no Metric has a Retention in force.

- Each Metric runs once a day, however often you call. A first run over years of daily values takes several days: at most 5,000 original values and one minute per Metric per day.
- It takes no more than the counts an Owner confirmed. If a Metric holds more old values than that, nothing happens until someone confirms again on the Metric's page.
- A failed step is rolled back and tried the next day. After three failures in a row the Metric stops and shows its Owners why.
- Values in your backups remain as long as you keep backups (hosted Ziffr: 30 days). Only deleting a whole Workspace and destroying its key makes data unreadable in backups.
- The demo is never touched.

## Heads-ups

The job compares how the changes of a Workspace's Metrics move together.

- It looks at the 200 most recently updated Metrics in use, never the demo. Two Metrics are compared only if their periods are the same or one step apart (week and month, not week and quarter).
- A Workspace is scanned at most every six hours. A call starts no new scan after eight minutes; the rest wait for the next call.
- Only final values are used: a value waiting for Approval is left out.
- A person sees only Heads-ups about Metrics they may see.
- People who switched on Heads-ups by message get at most 3 in any 7 days, through the same path as an Alert (their Delivery Preference and Quiet hours).
- Work grows with the square of the number of Metrics. A scan of 150 Metrics takes a few seconds on a laptop.

## Related

- [Running Ziffr yourself](self-hosting.md)
- [Usage figures](usage.md)
