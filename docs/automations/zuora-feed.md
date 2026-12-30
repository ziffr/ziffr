# Zuora subscription numbers to Ziffr (Automation Template for a Feed)

With this n8n workflow, MRR, active, new and cancelled subscriptions, the amount invoiced, payments collected and overdue receivables arrive in Ziffr from Zuora without anyone typing them. It runs on your [Feed](../guides/feeds.md)'s schedule (every day at 9 as shipped) and fills the last ended day, week, month, quarter or year of each Metric.

It is an [Automation Template](README.md): a file you import into your own n8n. It asks Zuora Data Query (read-only SQL) for counts and sums. No record, name or customer is read, and only `{ metric, period, value }` (with a note on a figure read late) reaches Ziffr.

<!-- tried:start n8n/zuora (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

Not yet tried against a real account. It is tested against recorded answers only.

<!-- tried:end -->

**How far it was checked:** the workflow's code is tested against made-up answers. No query has run against a real Zuora tenant. The table and column names are taken from Zuora's object reference, not from a tenant's Data Query, and the sign-in through n8n's OAuth2 credential has not been tried. A wrong name makes the run fail with Zuora's error; a wrong meaning would give a wrong number. **Compare every figure with your Zuora reports before you rely on it.**

## Set up

First, in Ziffr, make the Metrics and a [Feed](../guides/feeds.md) (you need to be a Workspace Owner or Admin). In Zuora you need an administrator. Your n8n needs no community node.

<!-- steps:start n8n/zuora (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In Zuora make a **user used for nothing else**, with a role of its own: the platform permissions **Run Data Queries (In UI Or API)** and **Data Query UI Access**, read access to subscriptions, accounts, invoices, credit memos, payments and Charge Metrics, and **no right to create, change or delete anything**. The workflow can do at most what this user can. If you have several entities, the user's default entity is the one read.
2. For that user make an **OAuth client** (Settings, Administration, Manage Users, open the user). Copy the **client ID** and the **client secret** (shown once).
3. Find your **REST address**: the host of your Zuora environment, such as `https://rest.eu.zuora.com` or `https://rest.apisandbox.zuora.com`.
4. In n8n make an **OAuth2 API** credential named `Zuora OAuth2`: Grant Type **Client Credentials**, Access Token URL `<your REST address>/oauth/token`, the client ID and secret, Authentication **Body**. Under **Allowed HTTP Request Domains** choose your Zuora REST host only. n8n fetches new access tokens by itself; no one has to sign in again.
5. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once. The files in these guides hold no key; an n8n or Make file downloaded in Ziffr with a new key holds it already.
6. In n8n choose **Workflows, Import from file** (some versions call it **Import JSON**) and pick `zuora-feed.json`.
7. Open the **Settings** node: your Zuora REST address (`baseUrl`; only one of Zuora's own REST hosts is taken, since the sign-in is sent there), `currencyFrom` (`account`, or `subscription` if you use Multiple Currencies per account), `creditMemos` (`yes`, or `no` without Invoice Settlement) and your time zone.
8. In Ziffr make your Metrics (day, week, month, quarter or year) and give each its **figure text** on the Feed (the optional **Figure** next to the Metric), such as `mrr` or `payments-collected`. For one currency add `:currency=` and its three letters in lower case. The guide lists the figures.
9. Choose the credential `Zuora OAuth2` in **Submit query** and **Check jobs**.
10. In n8n open a step that talks to Ziffr and press **Connect to Header Auth** (if it shows **Select Credential**, open that and choose **Create new credential**). Name the login `Ziffr Feed Key: your Feed`, put `Authorization` in its **Name** and `Bearer ` followed by your Feed Key in its **Value**; n8n puts it on the other steps that talk to Ziffr. The note **Start here** in the downloaded file says the same. Keep the key in the login, never in the workflow, so that you can share the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the login, choose **Specific Domains** and enter your Ziffr's host name only.
11. Press **Execute workflow** once (it files the last period that has ended and is still empty), compare every figure with your Zuora reports for the same period, and activate the workflow (newer n8n: **Publish**).
12. In Ziffr press **Check my setup** under your Feed, or open https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id. It lists every Metric as ready, and says what to open and change for one that is not (for example to add the Feed under **Who submits**).

On the first run, watch for:

- In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`.
- The run ends green and **Send to Ziffr** shows one result for each figure.
- Compare MRR and the subscription counts with your Zuora subscription reports, and the money figures with your invoice and payment lists, for the same period and currency.
- An error from **Submit query** usually means the client ID, secret or REST address does not fit, or a missing permission. **Job status** says when Zuora failed a query. An answer 401 or 403 from Ziffr means the Feed Key is wrong, ended or revoked.

<!-- steps:end -->

## The role

| Needed | Why |
|---|---|
| A user and a role used for nothing else | The login the workflow holds can do whatever this user can, also on Zuora's other APIs. You can remove it alone. |
| **Run Data Queries (In UI Or API)** and **Data Query UI Access** (platform permissions) | Running the queries. |
| Read access to subscriptions, rate plan charges, Charge Metrics, accounts, invoices, credit memos and payments | A query answers only with what the user may see. Which role gives exactly this and nothing more is not confirmed: if a figure is missing or too low, look here first. |
| **No** right to create, change or delete, and no billing, payment or administration rights | Data Query itself only reads. The rest of Zuora does not. |

## Sign-in, and what expires when

The workflow signs in with **OAuth client credentials**. n8n asks Zuora for an access token and asks again when it has run out; nobody signs in, and there is no refresh token. The client secret stays in the n8n credential. The workflow file holds no ID and no secret.

| What | How long it lasts | What you do |
|---|---|---|
| Access token | about 1 hour | Nothing. |
| Client secret | Zuora's documentation names no end date (not confirmed) | Replace it when your own rules say so, or when someone who saw it leaves: make a new client for the same user, put it in the credential, delete the old one. |
| User and role | Until switched off or changed | A deactivated user or a removed permission makes every run fail. |

## The figures

Each Metric says which figure it is, on its Feed line in Ziffr (the field **Figure**).

| Figure | What Zuora counts or adds up | Read late |
|---|---|---|
| `mrr` | The monthly recurring amount **after discounts** of the recurring charges in effect on the period's last day, of subscriptions running that day (Zuora's own net MRR, from Charge Metrics). One-time and usage charges are not in it. | Approximate |
| `active-subscriptions` | Subscriptions whose term started on or before the period's last day and had not ended then. | Approximate |
| `new-subscriptions` | Subscriptions whose original term started in the period. | No note |
| `cancelled-subscriptions` | Subscriptions in status Cancelled whose cancelled date lies in the period. | No note |
| `amount-invoiced` | The total of **posted** invoices dated in the period, **less posted credit memos** dated in it. **Tax is included.** | No note |
| `payments-collected` | The amount of **processed** payments with a payment date in the period, tax included. **Refunds are not subtracted.** | No note |
| `receivables-overdue` | What is still unpaid today on posted invoices that were due before the period's last day, tax included. | Approximate |

Put the same words in each Metric's description (for example "after discounts", "less credit memos, with tax"), so everyone reads the number the same way. The workflow says them on a yellow note too.

**MRR after discounts.** The MRR means the same as in the SaaS metrics Pack. Before it is sent, every recurring charge with a price must have exactly one Charge Metrics row on the period's last day whose amount before discounts equals the charge's. If one is missing, double or different, nothing is sent for MRR and the run says so: a figure before discounts, or one with charges left out, is never filed. Without Charge Metrics in your Data Query the run fails; leave `mrr` out.

**Credit memos.** They exist only with Zuora's Invoice Settlement. Without it, set `creditMemos` to `no` in **Settings** (the amount invoiced is then the posted invoices alone); with `yes` there the run fails.

**Subscription versions.** An amendment makes a new version of a subscription; only the latest version is counted, so a subscription counts once. Drafts and subscriptions waiting for activation or acceptance are not counted. Suspended subscriptions are not in `active-subscriptions` or `mrr`. An ownership transfer makes a new subscription in Zuora and may count as new.

**Posted and draft.** Draft and cancelled invoices are not counted. A **reversed** invoice stays posted and is counted. Posted credit memos are taken off the amount invoiced, not off overdue receivables unless they were applied to the invoice. Voided payments are not counted.

**One currency:** add `:currency=` and the three letters in lower case, such as `mrr:currency=eur`. A money figure without it is sent only if everything of that kind, in any period, has one currency; otherwise nothing is sent and the run says so. A record without a currency makes the figure fail the same way, also when you name one. Nothing is converted. Set the Metric's unit to that currency. For MRR and the subscription counts the currency is the account's; with Multiple Currencies per account, set `currencyFrom` to `subscription`.

**Dates and time zone.** Invoice, payment and subscription dates in Zuora are calendar days, so nothing is converted. The time zone in **Settings** only says which day is today, and so which periods have ended; set it to your Zuora tenant's time zone. An entry dated back into a period after Ziffr filled it does not change the value there.

**Read late.** `mrr` and `active-subscriptions` are worked out from each subscription as it is now, and overdue receivables from the balances as they are now. A run within two days after the period ended files them as they stand; a later run does too, with a note that they are approximate (a Feed made with **New Feed** saves no Value Notes: only the run's output says so).

**Zero.** A 0 is sent only when there are such records at other times. If there are none at all (a missing permission or a wrong currency), nothing is sent and the run says so.

A figure that is not listed, or a currency that is not three letters, is skipped with its reason and never reaches a query. A Metric without a figure is not filled. There is no ratio or difference: send the parts and calculate in Ziffr.

## How Zuora is read

| What | How |
|---|---|
| Sign-in | `POST <REST address>/oauth/token`, grant type client credentials, by n8n's OAuth2 credential. |
| Query | `POST /query/jobs` (Data Query, live data). The questions of a run go into at most five jobs. |
| Waiting | `GET /query/jobs/{id}` every 15 seconds, at most 60 times (about 15 minutes). A failed or cancelled job ends the run. |
| Answer | The job's file (JSON Lines) from the signed `amazonaws.com` address Zuora gives, without the Zuora sign-in. |

n8n saves what each node hands on in its execution history, so whoever may open the workflow's executions sees the counts and sums and the signed address of the answer file, which opens without a sign-in for a limited time.

| File | Direction | What it does |
|---|---|---|
| [`zuora-feed.json`](zuora-feed.json) | Zuora to Ziffr | Asks Ziffr which periods are empty, picks the figure of each Metric, runs the queries and sends the values. |

## Limits

- Not yet tried against a real tenant.
- Not confirmed on a tenant: the column names of Charge Metrics and credit memos in Data Query, whether Charge Metrics has a row for older subscriptions, whether its end date counts, how account-level discounts are spread, and that a credit memo's amount is positive. Compare MRR and the amount invoiced with Zuora's reports.
- A credit memo made by converting a negative invoice is taken off, and that invoice is counted as well, so it may count twice.
- Only Zuora's own REST hosts (`rest.zuora.com`, `rest.na.zuora.com`, `rest.eu.zuora.com`, `rest.ap.zuora.com` and their sandbox and test hosts).
- With several entities, only the user's default entity is read.
- If your Zuora hands out the answer file from another host than `amazonaws.com`, the run stops and says so.
- Data Query runs a limited number of jobs at a time for the whole tenant; a busy tenant can make the run wait or give up, and the next day's run tries again.

## Related

- [Feeds](../guides/feeds.md)
- [Automation Templates](README.md)
