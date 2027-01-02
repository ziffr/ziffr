<!-- part: Numbers -->
<!-- screens: apps/web/src/app/metrics/[slug]/settings-*.tsx, apps/web/src/app/metrics/[slug]/retention-box.tsx, apps/web/src/app/metrics/[slug]/total-panel.tsx, apps/web/src/app/metrics/[slug]/who-submits.tsx, apps/web/src/app/metrics/[slug]/submitter-controls.tsx, apps/web/src/app/metrics/[slug]/sources-editor.tsx, apps/web/src/app/metrics/[slug]/edit-details.tsx, apps/web/src/app/metrics/[slug]/archive-metric.tsx, apps/web/src/app/metrics/[slug]/hide-from-lists*.tsx -->
<!-- covers: packages/core/src/retention-*.ts, packages/core/src/total*.ts, packages/core/src/derived-*.ts, packages/core/src/who-submits.ts, packages/core/src/sharing.ts, packages/core/src/versions.ts, packages/core/src/version-history.ts, packages/core/src/metric-delete*.ts, packages/core/src/archived-metrics.ts; terms: Derived Metric, Total, Retention, Workflow, Share, Version -->
# Managing a Metric

Here you change what a Metric is, who sends its values and who sees it, and you make new Metrics from ones you have. You need this when a definition changes, a person joins or leaves, or a number is no longer wanted.

Each **Metric** page has the buttons **Edit**, **Share** and **⋯**, and the tabs **Overview**, **Targets**, **History**, **Where used** and **Settings**. [Getting values in](11-adding-values.md) and [Metrics](10-metrics.md) cover recording values and reading the page.

## Change a Metric's details

You need to be the Metric's owner or an Editor.

1. Open the Metric and choose **Edit** (on a phone, **⋯** then **Edit**). On **Settings** the fields are split: **Edit** on **About this Metric** has the names, the description and **How it is defined**; **Edit** on **How it is shown and judged** has the format, period, direction and target. **How a period's value is made**, forecasts, **Ask for a note** and **Accepted values** each have their own **Change** or **Set** button under [How this number works](#the-settings-tab).
2. Change the fields.
3. Choose **Save**.

The page shows the change at once, and it is kept as a new [Version](#versions).

Example: on [Metrics](app:/metrics) open **Revenue**, choose **Edit**, write under **How it is defined** "Shop orders by the day they were placed, after discounts and refunds. VAT and shipping fees are left out." and choose **Save**. Everyone who sees Revenue now reads this under **How it is defined**.

| Field | What to know |
| --- | --- |
| **Name**, **Description**, **How it is defined** | Links to the Metric keep working when you rename it. If a Metric you can see already has the new name, a note says so. You can keep the name. |
| **Other names** | Other words people use for it, one per line, at most 10. Choose **Add other names** to open the field. Empty it to remove them all. |
| **Format**, **Unit**, **Stands**, **Decimals** | **Number**, **Money** or **Percent**. **Stands** puts the unit before or after the number. Decimals go up to 6. |
| **Period** | **Daily**, **Weekly**, **Monthly**, **Quarterly** or **Yearly**. Fixed once the Metric has values; [duplicate it](#duplicating-a-metric) for another period. |
| **Which way is good** | **Higher is better**, **Lower is better** or **Closer to target is better**. |
| **How periods add up** | **Sum**, **Average**, **Last value** or **Does not combine** (for a rate). |
| **Target value**, **From**, **Up to** | The target for every period without its own. Fill **Target value** for one exact number, or **From** and **Up to** for a range. One of the two alone means "at least" or "at most". |
| **Lowest accepted**, **Highest accepted** | Only the owner sees these. A value outside them is not lost: it waits for [approval](14-actions.md#approving-a-value). Widening the range lets waiting values in. If nobody else can approve, the form says so: share the Metric first. |
| **Attainment** | How progress to the target is measured: **As the workspace**, **By ratio** or **By distance**. Snapshots taken earlier keep their method. |
| **How a period's value is made** | What a second value for the same period does: replaces the older, is refused, is added, counts towards the average, lowest or highest, or is kept with the newest showing. Changing it leaves recorded figures as they are. |
| **Ask for a note** | **Always**, **Only when off target or unusual** or **Never**. See [asking for a note](10-metrics.md#asking-for-a-note). |
| **Accepts forecasts for future periods** | People and programs may give a value up to 8 periods ahead. It is marked as a forecast and not judged against the target until the actual value replaces it. |

A calculated Metric has no **Accepted values**, **Ask for a note**, or **How a period's value is made**. The owner and Editors change the formula of a calculated Metric with **Edit formula**, under **Where do the numbers come from?** (not for a Total, or when it uses a Metric you may not see).

### The Settings tab

Links at the top jump to the parts of the tab. **How this number works** answers three questions in order:

1. **Where do the numbers come from?** One of **People type it in**, **Your spreadsheet file**, **Another system** or **Calculated**, with only the settings of that source. **Change source** offers the switches that are possible. A calculated Metric cannot be turned into another kind, and no other Metric into a calculated one. Under a file or a system, **Who else may send a number** is one row; **Change** opens it.
2. **When do they arrive?** For people, **Ask every month** (or week, and so on) with the day, time, next date and **Change day, time or reminders** (the box can be unticked only where the Workflow does no more than ask), then **Values arrive by** and **Ask for a note**. For a file, **Remind me to upload the file** and fetching it by itself. For a system, [when the number is expected](14-actions.md#numbers-your-feeds-send). For a calculated Metric, which inputs it is still waiting for.
3. **What happens when one arrives?** **It is published straight away** or **Someone approves it first** with **Who approves** (see [Workflow](#workflow)), and the **Allowed range**. Where you may enter a number yourself, **Correct a value** is below the three questions.

Below it are **About this Metric** (**Owner** with **Hand over…**, **Description**, **How it is defined**, **Tags**, **Other names**, **Name in Feeds and the API** with a **Copy** button, **In lists**), **How it is shown and judged** (**Period**, **Format**, **Better when**, **Target**, **How progress to the target is measured**), **Offered to others**, and **Keep, archive, delete**. The API name is read only; a Feed or a program uses it, such as `pipeline-value`.

The line under the number at the top of the page names the source and the next step. The first button follows the source: **Record a value**, **Upload a new file** or **See the Feed** (Owners and Admins); a calculated Metric has none.

A formula that reads a Metric you may not see is not named to you. A line says so.

### Choose how values arrive

1. On **Settings**, under **Values arrive by**, tick or untick **Web form**, **Mail**, **Slack**, **Telegram** and **API and Feeds**. **Teams** and **WhatsApp** show where they are set up. At least one way must stay ticked. Without **Web form**, the page has no **Record a value** button.
2. Choose **Save**.

Values sent another way are refused from then on. A request for a value goes only by a ticked way, and each person picks which one they get under **Who gets what, where**.

### Tags

Tags are free words, such as `finance`, that group Metrics. The owner and Editors add them.

1. On **Settings**, in **Tags**, type a word, for example `monthly review`.
2. Press **Enter** or choose **Add**. Several words may be separated by commas.

The tag shows under the Metric's name. Click the **×** on a tag to remove it. A Metric has at most 10 Tags and a Workspace at most 200. Tags never share a Metric. A tag is shown only through a Metric you may see. Adding or removing a tag is a new [Version](#versions). A Guest who is an Editor can only use Tags they already see. Owners and Admins rename, merge and delete Tags under **Workspace**, then **Tags** (see [Tags](27-connections-and-data.md#tags)).

## Hiding a Metric from lists

Hide a Metric that only feeds a calculation, such as a raw count.

1. Open the Metric and choose **Settings**.
2. In **In lists**, tick **Hide from lists**. It applies at once.

The Metric leaves lists and pickers. On the Metrics list the owner finds it under **Hidden**. It can still be used in calculated Metrics. It hides nothing from anyone: whoever may see it still opens it by its address and sees it where it is drawn. Only the owner and Workspace Owners see the switch. It is also on the **New metric** form. A duplicate starts shown. Demo Metrics cannot be hidden, and no API key can set the switch. The API and MCP lists leave hidden Metrics out, count them in `hidden_left_out`, and list them with `include_hidden`. A Workspace Export keeps the setting. So does a Starter Kit: a Metric made from a hidden entry starts hidden.

## Who sends the numbers

The **Submitters** of a Metric are the people and Feeds that send its values. On **Settings**, under **Where do the numbers come from?**, they are listed by source.

- **People** show **Open form link** or the code of their link, and a line such as **Next request: By email**. The owner and Editors see it for everyone; you also see your own line. If none of the Metric's ways reaches a person, it says so, with a link to fix it (**Link Slack**, **Connect Telegram** or **Add an email address**). A request that cannot be delivered waits in the **Outbox** and the owner gets one message.
- A Stand-in who has been asked to step in is listed too.
- A person who was named and is not asked yet is listed for the owner and Editors: **Waiting, not asked yet** (in a [trial](25-workspace-settings.md#on-a-ziffr-that-offers-trials), until the Owner's first value is there) **Invited, asked after accepting** or **Invitation email not sent** (send it again under **Members and Groups**). Nothing is asked for an archived Metric, and a person stays waiting if whoever named them may no longer add people or is blocked. What they [join as](10-metrics.md#who-joins-as-what) depends on their address.
- **Feeds** are programs, such as a CRM or an n8n flow.

### Adding and removing a person

1. In **Add a person**, pick someone and choose **Add…**. A Guest is marked "(Guest)".
2. Read what will happen. Leave **Ask them for the current value now** ticked to send a request at once.
3. Choose **Add as Submitter**.

A message says what was sent, or why the request waits in the **Outbox**. The person now sees the Metric and can send its values, without a separate share. A Contact does not sign in: their personal form link shows the name, the description and the current value. Ziffr sends at most one such first request per person and Metric each day. If you untick it, they are asked when the Workflow next asks. A Metric without a Workflow asks nobody by itself. A Metric whose values come from a spreadsheet, a system or a Feed never asks anyone by itself, so there is no **Ask them for the current value now** box; **Ask me now** and an Update Request still send one. If people fill in a number that was made for a spreadsheet or a system, add one of them as a Submitter: from then on it is asked for on its Workflow's days again (not while a Feed sends it).

Example: open **Revenue**, choose **Settings**, add Ben Okafor, and choose **Add as Submitter**. Ben appears under **People**. In the Nordwind Workspace nothing is sent to him.

| You are | You can add |
| --- | --- |
| The owner | Any member, Guest or Contact of the Workspace |
| An Editor | Only people who already see the Metric. Ask the owner to add anyone else. |

The same holds through the API and assistants. An Editor who removes someone who then no longer sees the Metric cannot add them again.

**Remove** next to a person takes them off after you confirm:

- Their form link for this Metric stops working, and requests waiting for them are not sent. Their values stay.
- Their Stand-in for this Metric ends. If they stand in for someone else here, they keep doing so.
- They no longer see the Metric, unless they own it, it is shared with them, or they see it another way.
- If nobody else submits it, nobody is asked any more.

Open questions, tasks and approval steps naming them stay until someone changes them. Each change is in the [Audit Log](26-members-and-access.md#audit-log). A calculated Metric and a Total have no Submitters.

If nobody is left to add, Owners and Admins see **Invite someone…**, which opens Members and Groups. Add them here after they join. In a Nordwind Workspace, a Showcase Workspace or the demo, nobody can be invited and no Feed can be made.

### Add a Feed

Owners and Admins make Feeds (see [Feeds](06-connecting.md#feeds-numbers-from-other-systems)). In **Values from a Feed**, pick one and choose **Add**. The **API and Feeds** way is switched on for you. With none left, an Owner or Admin can choose **Create a Feed…**: it is added at once, and you make its key under **Connections**, **Coming in**, **Feeds**. A Feed is never sent requests. **Remove** ends its right to send; the values stay.

Under a Feed, the owner and Editors can save a **Figure**: a short text (1 to 80 letters, digits and `: = . _ -`) that the Feed reads with its list of Metrics, so one Feed can tell its figures apart. A figure with a part such as `owner=…` needs an Owner or Admin. Empty it and save to clear it.

Below the Feeds, **Expected within** says how long after a period ends the number should be in (3 days at first; the owner and Editors choose **Change**, 0 to 90 days). Tick **Tell me if it is late** to get one email per period when the number is missing after that day. It is off until you tick it, only for you, and has an unsubscribe link; it waits while you are away. Your [Schedule](14-actions.md#numbers-your-feeds-send) lists these numbers.

For n8n or Zapier, use **Fill from n8n** or **Fill from Zapier** on the page after [Set up](23-starter-kits.md#set-up-with-positions). They make the Feed and its key.

### When someone unsubscribes

A Submitter can stop requests by email, Slack or Telegram. The owner gets one message, at most once a day for one person. It lists the owner's Metrics concerned, who is still asked, and which numbers nobody is asked for, with the button **Choose someone else**.

On the Metric, the owner, Editors and the person see it:

- **Not asked by email (unsubscribed)** under the person.
- If nobody is left: **Nobody is asked for this number, so it will stay empty**, with **Choose someone else**.
- For the person: **You are not asked for this number by email**, with **Get them by email again**.

Under the person, **Copy a link to send** copies their form link (for the owner, Owners and Admins, if the Metric takes values by **Web form**). The owner can also choose **Ask whether they want the emails again**: Ziffr mails them once, at most once in 30 days, and nothing changes unless they confirm. Where Ziffr would ask by email, it says the person unsubscribed.

### Fill from a data warehouse

If your numbers are in BigQuery or Snowflake, you run the query yourself. Ziffr never gets your warehouse login ([ADR 0006](../adr/0006-feeds-run-outside-ziffr.md)).

| You want | Use |
| --- | --- |
| A file in git, run by cron, a container or a scheduled job, with one query per Metric and an optional Breakdown | The SQL Feed, below |
| To run nothing yourself, and you use n8n | **Fill from n8n** with the **BigQuery** or **Snowflake** template ([BigQuery](../automations/bigquery-feed.md), [Snowflake](../automations/snowflake-feed.md)) |

For the SQL Feed:

1. An Owner or Admin makes a Feed and a Feed Key under [Connections, Coming in, Feeds](app:/connectors/coming-in/feeds).
2. Each Metric's owner adds the Feed on its **Settings** tab.
3. Install the warehouse package yourself: `npm install @google-cloud/bigquery` or `npm install snowflake-sdk`.
4. Write the file, one query per Metric's API name. Use `:period_start` (first day of the period) and `:period_end` (the day after its last). The first column of one row is the value; no row or null means no value yet. Only a single `select` (or `with ... select`) is accepted.

For **BigQuery**, save this as `warehouse.yaml`:

```yaml
name: Warehouse
dialect: bigquery
project: my-company-data
max_bytes_billed: 10737418240 # optional; 10 GB is the default
metrics:
  monthly-revenue:
    value: |
      select sum(amount) from `my-company-data.sales.orders`
      where order_date >= :period_start and order_date < :period_end
```

The Feed signs in with Google's application default credentials. Set `GOOGLE_APPLICATION_CREDENTIALS` to a service account key file. The project may also come from `GOOGLE_CLOUD_PROJECT`.

```sh skip="needs a Feed Key and a BigQuery project"
export ZIFFR_URL=https://ziffr.example.com ZIFFR_FEED_KEY=zk_...
export GOOGLE_APPLICATION_CREDENTIALS=/secure/ziffr-feed.json
npx @ziffr/feed-sql run warehouse.yaml --dry-run
npx @ziffr/feed-sql run warehouse.yaml --backfill 24
```

`--dry-run` shows what would be sent and sends nothing. `--backfill 24` also fills the 24 earlier periods that have no value. Then run `npx @ziffr/feed-sql run warehouse.yaml` once a month with a scheduler, using the same variables (see [the Feeds guide](../guides/feeds.md)).

- Give the service account only BigQuery Data Viewer on the datasets and BigQuery Job User on the project.
- Every query is estimated first. Above `max_bytes_billed` the Feed stops and names the estimate and the limit. Filter on the partition column to stay low. It is a safety stop, not your bill.

For **Snowflake**:

```yaml
name: Warehouse
dialect: snowflake
warehouse: FEED_WH
role: ZIFFR_FEED_RO
database: ANALYTICS
metrics:
  monthly-revenue:
    value: select sum(amount) from orders where paid_at >= :period_start and paid_at < :period_end
```

Login is by key pair, from the environment only; the file holds no secret. Create a key with `openssl genrsa 2048 | openssl pkcs8 -topk8 -inform PEM -out ziffr_feed.p8` and set its public half on the user with `alter user ZIFFR_FEED set rsa_public_key=...`.

```sh skip="needs a Feed Key and a Snowflake account"
export ZIFFR_URL=https://ziffr.example.com ZIFFR_FEED_KEY=zk_...
export SNOWFLAKE_ACCOUNT=myorg-myaccount SNOWFLAKE_USER=ZIFFR_FEED
export SNOWFLAKE_PRIVATE_KEY_PATH=/secure/ziffr_feed.p8
npx @ziffr/feed-sql run warehouse.yaml --dry-run
npx @ziffr/feed-sql run warehouse.yaml --backfill 24
```

`SNOWFLAKE_PRIVATE_KEY` takes the key's text instead of a path; `SNOWFLAKE_PRIVATE_KEY_PASSPHRASE` unlocks an encrypted key.

- Give the user a role that may only read. The Feed's own check is a backup, not a replacement.
- Use an X-Small warehouse with auto-suspend.
- A query stops after 30 seconds unless you set `statement_timeout_ms`.

The [Feed's README](../../packages/feed-sql/README.md) lists every setting.

## Workflow

A **Workflow** decides who is asked each period, reminders, who steps in, which values need approval, and when the period locks. If other Metrics share it, the tab says how many; **Use a separate one for this Metric** copies it for this Metric alone (for a Metric Owner who also owns the Workflow). Where the copy leaves something out (webhook calls, which only an Owner or Admin may set) or does something twice (a checklist, a Snapshot), Ziffr says so and waits for **Change it**.

1. On **Settings**, under **What happens when one arrives?**, choose **It is published straight away** or **Someone approves it first** and pick **Who approves**. The **Approver** sees the numbers they approve. **Someone approves it first** means every number. Where the Workflow holds back only unusual ones, the card says **Only unusual numbers wait for approval**, and this stays so until you choose **Someone approves it first**. A Workflow that other Metrics share is never changed by this: the Metric gets its own. Someone else's Workflow is never copied: the Metric moves to a standard one of yours, without their reminders, checklist, messages or locking. Before such a change, before removing more than one Approver and before Ziffr starts asking for a number, the card says what happens and waits for **Change it**. While a number waits for approval, the Approval cannot be changed here and the Metric cannot be left without a Workflow: approve it or send it back first. A number that comes from a spreadsheet, a system or a Feed gets no requests from this.
2. To take an existing Workflow instead, open **Use another Workflow** and pick it, or **None: values publish as they come**.

The card then shows the latest period, its **Due Date** and where its value stands, with a link to the Workflow. Only the owner picks the Workflow and the **Stand-in** for each Submitter (who is asked when they are away or do not answer; a Guest cannot be chosen). The owner can lock the last period on the **History** tab with **Lock** and the period, such as **Lock Nov 26**. **Unlock** asks why, and the reason shows in the history. See [a Metric's Workflow box](13-workflows.md#a-metrics-workflow-box) and [filling in a value for someone](11-adding-values.md#filling-in-a-value-for-someone).

## Sharing a Metric

Only the owner shares a Metric.

1. Open the Metric and choose **Share**.
2. Under **Share with a person**, pick **No access**, **Viewer** or **Editor** next to the name. Use **Find a person** to search. **Share with a Group** works the same way.
3. Choose **Close**.

**Who has access** lists everyone who sees it and why (owns it, submits it, shared directly, through a Group, on a dashboard or deck).

Example: open **Revenue** and choose **Share**. The panel shows Ben Okafor as Viewer on the dashboard **Monthly overview**, and Greta Lund as Viewer, shared directly and on that dashboard.

| Role | What they can do |
| --- | --- |
| **Viewer** | See it, its history and comparisons, use it in their own dashboards and analyses, and assign questions and tasks about it. |
| **Editor** | All of that, plus change its details, ways values arrive, targets and projections, and who submits it (Feeds, and people who already see it). A Guest is never an Editor. |

Only the owner deletes, shares, chooses the Workflow and Stand-ins, locks periods, accepts corrections and restores Versions. Sharing a dashboard also lets its people see the Metrics on it ([Sharing](18-findings-and-sharing.md#sharing)).

**Invite someone new.** Owners and Admins use **Invite and share**: choose **Share** on the Metric and fill in **Email address**, **Their place in the workspace** (**Member** or **Guest**; a Guest only gets a view) and **What they may do with this**. Then choose **Invite and share**. If Ziffr could not send the email, copy the **Invitation link** and send it yourself. The share starts when they accept. Until then they appear under **Invited, not joined yet**, with **Take back**, which withdraws the share but not the invitation. If you lose the right to share before they accept, they join but get nothing.

If your Metric sits on dashboards or decks you cannot see, the panel says how many and offers **Take it off dashboards and decks I can't see**. Each gets a Version saying "1 Metric taken off". Slides that keep a Snapshot's numbers stay.

### Who sees a Metric: all the ways

A person sees a Metric when any one of these is true:

1. They own it.
2. They are its Submitter.
3. A share names them or a Group they are in. **Everyone in the workspace** is every Member, now and later, never a Guest.
4. It is on a dashboard or deck shared with them or owned by them. An Editor who adds it to a dashboard is warned when someone would newly see it.

Being a Member, Owner or Admin of the Workspace gives no Metric by itself. When two shares differ, **Editor** wins over **Viewer**. An invitation gives nothing until accepted. There is no View Link for a single Metric.

| Member: share with them | Everyone in the workspace | Sees it? |
| --- | --- | --- |
| none | No access | No |
| Viewer | No access | Yes |
| none | Viewer | Yes |
| removed | Viewer | Yes |
| Viewer | removed | Yes |
| removed | removed | No |

A Guest sees it through a share that names them or their Group, not through **Everyone in the workspace**. Removing a share leaves the other ways open: submitting it, a dashboard or deck, or owning it.

## Calculated from other Metrics

A **Derived Metric** is worked out from other Metrics, such as a margin. Nobody is asked for it. It has a value for each period in which the Metrics it uses have one.

1. On [Metrics](app:/metrics), choose **New metric**. Enter a **Name** in step 1; in step 2 you can add a **Description**, **How it is defined** and **Other names**.
2. In step 3, choose **Calculated from other Metrics**. Keep **Formula**.
3. Build the **Formula**. Choose **Metrics** and click a Metric to put it in, as its name in curly brackets. Type numbers and signs, or use the **+ − × ÷ ( )** buttons. **Enlarge** gives more room.
4. **Unit**, **How often**, **Which way is good** and the target come from step 1; **Decimals** is under **More options**. Fields you left empty are taken from the Metrics you used.
5. Choose **Create metric**.

The line under the formula says **The formula can be read**, or why not. After saving, the Metric has a **Derived** label.

Example: name it `Revenue less cost`, choose **Metrics**, click Revenue, choose **−**, click Cost and choose **Create metric**. The formula is `{revenue}-{cost}`. November 2026 shows 29,102 €.

| Rule | Detail |
| --- | --- |
| What you can use | Metrics you own or edit, because a calculated Metric shows their values to whoever it is shared with. |
| Characters | `+ - * /`, brackets, numbers such as `12` or `0.5`, other Metrics, and `change( )`, `prev( )`, `target( )`. Not `^`, `%`, `1e3`, `.5`, or two values without a sign. |
| Not allowed | A calculated Metric as input, inputs with different periods, inputs that do not combine (except inside `change` and `prev`). |
| Lost rights | If you lose the right to edit an input, the Metric shows no values until you have it again. An Editor who changes the formula may use only Metrics the owner may share too. |

**A longer period.** You may pick a longer **Period** than the inputs, such as monthly inputs by quarter. Each input is first combined into that period, by its own **How periods add up**. A period counts once at least half of its days or weeks have values, and a period that is not over has no value. A week belongs to the month that holds most of its days. `change` and `prev` do not work then, and the form says so. A shorter period is refused.

**Offered numbers.** Where [Offers](16-offered-metrics.md) are on, a formula may use a number another Workspace of your Organisation offers you, if the Offer allows calculation. See [who in the target can see it](16-offered-metrics.md#who-in-the-target-can-see-it). Ziffr keeps the worked-out values as your own: they stay when the Offer ends, and nothing new is added. The page names the Workspace, then **Source withdrawn** with **Resume** once offered again. Such a Metric cannot be offered on, has no Alert and is left out of a Starter Kit.

**Compare with the period before.**

| Write | Meaning |
| --- | --- |
| `change({revenue})` | This period minus the one before |
| `prev({revenue})` | The value of the period before |

Choose **change( )** or **prev( )**, then the Metric. A missing period before means no value: Ziffr never counts across a gap. A Metric that uses them is shown by its own period only.

### Reading a target

`target({revenue})` is another Metric's target for the period. For example, `target({revenue}) - {revenue}` is what is still missing, and `{revenue} / target({revenue}) * 100` the share reached. Choose **target( )**, then the Metric.

| The Metric has, for the period | `target( )` gives |
| --- | --- |
| A value in its own target list | That value |
| Otherwise, a range with one end, or both ends equal | That number |
| Otherwise, two different ends, or nothing | Nothing |

With nothing, the period stays empty, never 0. The Metric also needs a value in the period. Changing a target range changes past results too, because a formula is worked out each time. For a target that changes, give each period its own value on [the Targets tab](10-metrics.md#the-targets-tab). By month, quarter or year the target is the one the chart shows. If only some periods have one there is nothing; if none has, the range counts for an average or a last value, not for a sum. Periods condensed by [Retention](#retention) have none. You can read only targets of Metrics you own or edit. A Metric whose target a formula reads cannot be deleted. What-if does not follow such a formula.

## Adding up Metrics (a Total)

A **Total** adds up a list of Metrics, such as every salesperson's forecast. You can add and end Metrics later and past totals stay.

1. On [Metrics](app:/metrics), choose **New metric** and enter a **Name**.
2. In step 3, choose **Calculated from other Metrics**, then **Total**.
3. Tick 1 to 50 Metrics under **Which Metrics does it add up?** They must be ones you own or edit, take values and share a period, unit, number format and **How periods add up**. Others grey out.
4. Set **Count them from**. **First period with a value** also counts history added later; the page then reads **Counted from its first value**.
5. Choose **Target**: **Its own target** or **The targets of its Metrics, added up**.
6. Choose **Create metric**.

Example: name it `Money going out` and tick Cost and Marketing spend. The page shows their monthly sum, 134,057 € for November 2026.

A period has a sum only when every Metric counted in it has a value. A missing value is never counted as 0: someone with nothing sends 0. A sum with a value still waiting for approval, or sent back, is marked **Not approved**. A formula may read a Total, its target included. Added-up targets exist only when every counted Metric has one for the period.

### Change what a Total adds up

On the Total's page, under **What it adds up**, the owner and Editors can:

- See each recent period: the sum, or how many values are in, such as "4 of 5 in".
- Add a Metric you own or edit (the Total's owner must too) from a period you choose. Earlier totals stay unless you choose an earlier period.
- End a Metric with **Up to …**, or restore it with **Counts from now on**.
- Remove a Metric, which changes past totals.
- Choose the **Target**.

While a Total is open (see below), only the owner changes the list and confirms what viewers learn. A counted Metric cannot be deleted, and its period, unit, format and way of adding up stay fixed. A Total takes no values and has no Breakdown, Sources, Workflow or Retention. A [Workspace Export](25-workspace-settings.md) carries it when it holds all counted Metrics; imported it is closed. A Starter Kit can bring one ([Set up](23-starter-kits.md#set-up-with-positions)); **Export as Starter Kit** and **Download values** leave it out.

### Who sees its numbers

A part of a total is often one person's number, so a Total is guarded more closely.

- A period is shown only to people who may see every Metric counted in it. Others see name, description and own target, and "Not shown: you do not see every Metric it adds up." A formula reading it shows them nothing for that period.
- Its owner must own or edit every counted Metric, or it shows no values to anyone.
- Each person sees only the counted Metrics they may see.

The owner can open a Total: **Also show this total to people who do not see every Metric…** first lists what it adds up, who will newly see numbers, whether someone could work out a single number, and the View Links, Snapshots and formulas that show it. After **Show it to them**, everyone who sees the Total sees all its sums, past ones too, and reads the [Value Notes](10-metrics.md#value-notes) on it, but no name or value of a Metric they do not see. With added-up targets they also learn the sum of targets, future periods included. A Total counted from the first value includes history added later, also for periods before the Total existed. **Stop showing it to them** closes it at once, but files already made stay. Only the owner can open it, in the app (not an Editor, Admin or program, and not in the demo). Handing it over closes it. The Audit Log records both.

The same rule holds everywhere, at the time of reading:

- A **Snapshot** shows a period only if you may see every counted Metric now, or the Total is open now.
- A **View Link** shows it while open, or where the link shows every counted Metric. It says which numbers would stay empty before you make one.
- An **Alert** works with the numbers you may see and waits until every value is approved. A **Heads-up** on one Metric does the same, in the app only. Heads-ups comparing two Metrics skip Totals. A waiting message quoting a Total that was closed to you is not sent.
- The API and MCP give a program what its key's creator may see. No program makes, changes, opens or closes a Total.

## Duplicating a Metric

1. Open the Metric, choose **⋯**, then **Duplicate**.
2. Change what differs, such as the name (it gets "(copy)").
3. Choose **Create duplicate**.

The new Metric is yours, with the same description, ways values arrive, Submitters and, if ticked, the same **Workflow**. Values, shares, targets, history and Feeds stay behind. It is also how you count a number by another period.

## Archiving a Metric

Archive a Metric you no longer track. Nothing is deleted.

1. Choose **⋯**, then **Archive…** (or **Archive this Metric…** on **Settings**).
2. If a [Total](#adding-up-metrics-a-total) you can change adds it up, choose up to which period it counts.
3. Choose **Archive the Metric**.

The page is marked **Archived** with the date. **Bring back** undoes it. An Archived Metric:

- keeps its description, values, history and Versions;
- asks nobody and takes no values (a value sent by any way is refused; a Feed still works for its other Metrics);
- is listed only under **Archived** on the Metrics list;
- is still drawn in widgets and decks, marked **Archived**;
- does not count towards a Workspace limit on Metrics.

The [Audit Log](26-members-and-access.md#audit-log) records who archived it and who brought it back.

## Deleting a Metric

Only the owner can delete. Deleting is for good: values, history, breakdowns, targets, projections, questions, tasks and form links go. To only stop the requests, [archive it](#archiving-a-metric); the window offers **Archive instead**.

1. Choose **⋯**, then **Delete…**. For several, tick them on the Metrics list and choose **Delete…** (at most 50).
2. Read which can go and which stay, with reasons. Dashboards, decks and Metrics you may not see are counted, never named.
3. Tick the changes Ziffr may make: **Take them off dashboards**, **Take them out of decks**, **Revoke these View Links**.
4. Choose **Download the record**.
5. Type the Metric's name (for several, the words shown, such as `delete 3 Metrics`) and choose **Delete … for good** (the button counts the Metrics).

| A Metric stays when | What to do |
| --- | --- |
| You are not its owner | Ask the owner. |
| Another Metric is calculated from it, or a Total adds it up | Tick that Metric too, or change the formula or Total. |
| It is on a dashboard or deck you cannot change, or in another person's saved widgets | Ask its owner. |
| A working View Link shows it and only someone else can revoke it | Ask them. |

Ticking "Take them off dashboards" keeps the other Metrics in a list widget and removes other widgets that picked it, with their content. A deck Ziffr made loses whole slides that list it; a [deck from the old editor](20-decks-and-themes.md#decks-made-with-the-old-editor) loses what drew it. Versions of dashboards and decks stay but show no numbers of a deleted Metric.

The record is a ZIP file with one folder per Metric: `definition.csv`, `values.csv`, `value-history.csv`, `forecasts.csv`, `breakdowns.csv`, `breakdown-history.csv`, `targets.csv`, `projections.csv`, `questions-and-tasks.csv`, and for calculated Metrics and Totals `calculated-values.csv`. Files are written like [Download values](10-metrics.md#download-values) and cannot be imported back. One record holds at most 500,000 values; delete in parts above that. The download unlocks deleting for 24 hours. If something changed meanwhile, Ziffr deletes nothing and asks you to download again. The Audit Log records the download and each deletion.

Past [Snapshots](18-findings-and-sharing.md#snapshots) keep showing the Metric, marked **(deleted)**, to people who could see it when it was deleted. A View Link made afterwards leaves those widgets out, and says so first. Metrics deleted by older versions of Ziffr are not shown in Snapshots.

A program deleting through the API with its own Access Key is not asked for the record, and is refused while anything uses the Metric. An AI assistant cannot delete: it tells you what would happen and gives you the page.

Demo Metrics cannot be deleted. Where a demo can be changed, visitors can make and change their own Metrics, but not delete or hand them over, and not rename or redescribe the starting Metrics ([demo that can be changed](02-getting-started.md#trying-metrics-questions-and-sharing-in-a-demo-that-can-be-changed)).

## Versions

**⋯**, then **Versions**, lists who changed the Metric's description, when and what, newest first. A change in how it is calculated is always its own Version. One person's changes within ten minutes form one Version.

The owner can:

1. Type a name under **Version name**, such as "Board pack Q4, final", and choose **Save**, or choose **Name** on an older Version.
2. Choose **Restore** on an older Version. It is added as a new Version, so nothing is lost.

Versions keep the description only. Restoring never changes values; replaced values are kept separately. For the Metric Owner and the Workspace Owners, **Who can see this** in the **⋯** menu lists who has access to the Metric.

## Retention

A **Retention** says how long a Metric keeps values and what happens to older ones. Nothing is condensed or deleted unless someone turns it on. The owner, Owners and Admins set it on **Settings**, under **Keep, archive, delete**: choose **Change** on **How long values are kept**.

1. Choose **Then**: **Nothing: keep every value**, **Condense into longer periods** or **Delete**.
2. Choose **Keep values for**: 2, 3, 5, 7 or 10 years, or **Other, in months** (at least 13). For condensing, choose **Condense into** quarters or years, or what fits the period.
3. Choose **Show what it would do**. It counts periods, values, breakdown rows, targets and locked periods, and the Snapshots and frozen View Links that show them. Nothing changes.
4. Choose **Turn on…**. A panel opens beside the page with the same counts. For **Delete**, you can first choose **Download these values** for a CSV, then type the Metric's name. Choose **Confirm**.

It starts on the 8th day, and the card says when, such as "Values before 1 November 2024 will be condensed into months from 28 November 2026." Until then, anyone who may set it can choose **Cancel**. The owner and the person who set it are told when it is scheduled and the day before.

| Choice | Result |
| --- | --- |
| **Condense into longer periods** | Older values become one value per week, month, quarter or year, made the way the Metric adds up. Charts of that period or longer show the same numbers. Quarters and years are fiscal. A Metric that does not combine cannot be condensed. |
| **Delete** | Older values and their history are removed. |

Turning it on, shortening it, another condense period, or moving from condense to delete needs the confirmation. Lengthening it, moving from delete to condense, or turning it off works at once. If the numbers changed since you looked, Ziffr says "The numbers changed; look again."

Once started, a daily job works in small steps (at most 5,000 values per Metric a day), so long histories take several days.

- It takes no more than you confirmed. If more old values arrived, it stops and asks you to look again.
- Before it deletes originals it checks that condensed numbers and targets match; if not, the span stays and the card says which.
- It leaves periods with open questions, tasks, corrections or approvals until the day after they close.
- After three failed runs it stops; confirm again with **Confirm again…** (7 days anew).
- Old projections are deleted in both modes. Condensed periods take no more values. A week across two months is left in days. A span with [made-up values](32-promotions.md) is not condensed until they are removed. A value that arrives late for a deleted period is accepted. The Audit Log records each run, with counts only.

A Metric another is calculated from cannot be set to **Delete**, and condensing cannot go longer than a calculated Metric reads. Snapshots, decks and View Links keep what they showed; delete them first if they must go. A Workspace can set a [default Retention](25-workspace-settings.md#retention) copied into new Metrics, which you can cancel here. The [Usage page](26-members-and-access.md#usage) may suggest one. The API and assistants can only read it (`retention`, `retention_pending`, and `condensed_from` on a condensed value). It is not available in the demo, and calculated Metrics have none.

Related: [Metrics](10-metrics.md), [Getting values in](11-adding-values.md), [Workflows and approvals](13-workflows.md), [Offered Metrics](16-offered-metrics.md), [Hierarchies](15-hierarchies.md).
