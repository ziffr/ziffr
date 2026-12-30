# NetSuite finance figures to Ziffr (Automation Template for a Feed)

With this n8n workflow, revenue, expenses, sales orders, receivables, payables, cash in bank and new customers arrive in Ziffr from NetSuite without anyone typing them. It runs on your [Feed](../guides/feeds.md)'s schedule (every day at 9 as shipped) and fills the last ended day, week, month, quarter or year of each Metric.

It is an [Automation Template](README.md): a file you import into your own n8n. It asks NetSuite for sums and counts (SuiteQL over REST), read only. No transaction, name or customer is read, and only `{ metric, period, value }` (with a note on a figure read late) reaches Ziffr.

<!-- tried:start n8n/netsuite (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

Not yet tried against a real account. It is tested against recorded answers only.

<!-- tried:end -->

**How far it was checked:** the workflow's code is tested against made-up answers. No query has run against a real NetSuite account, and the names of the tables and fields in the queries are not all confirmed in Oracle's documentation. A wrong name makes the run fail with NetSuite's error; a wrong meaning would give a wrong number. **Compare every figure with your NetSuite reports before you rely on it.**

## Set up

First, in Ziffr, make the Metrics and a [Feed](../guides/feeds.md) (you need to be a Workspace Owner or Admin). In NetSuite you need an administrator. Your n8n needs the **JWT** node (part of a standard n8n; no community node).

<!-- steps:start n8n/netsuite (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In NetSuite switch on **REST Web Services** and **OAuth 2.0** (Setup, Company, Enable Features, SuiteCloud). Make a **role of its own** that may only view: **Log in using OAuth 2.0 Access Tokens**, **REST Web Services**, **SuiteAnalytics Workbook**, and **View** on the reports, lists and transactions your figures need. Give it to a **user used for nothing else**, with access to every subsidiary you report on: one who sees only some gives totals that are too low.
2. Make a certificate on your computer (at most 2 years): `openssl req -x509 -newkey rsa:3072 -sha256 -nodes -days 730 -subj "/CN=ziffr-netsuite" -keyout private.pem -out public.pem`. `private.pem` is the secret; it goes into n8n only.
3. In NetSuite make an **integration record** (Setup, Integration, Manage Integrations, New): tick **Client Credentials (Machine To Machine) Grant** and the scope **REST Web Services**, nothing else. Copy the **client ID** (shown once).
4. Open **Setup, Integration, Manage Authentication, OAuth 2.0 Client Credentials (M2M) Setup**, choose **Create New**, pick the user, the role and the integration, and upload `public.pem`. Copy the **Certificate ID**.
5. In n8n make a **JWT Auth** credential named `NetSuite certificate key`: Key Type **PEM Key**, the whole of `private.pem` as **Private Key**, Algorithm **PS256**. Then delete `private.pem` from your computer, or keep it where you keep secrets.
6. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once. The files in these guides hold no key; an n8n or Make file downloaded in Ziffr with a new key holds it already.
7. In n8n choose **Workflows, Import from file** (some versions call it **Import JSON**) and pick `netsuite-feed.json`.
8. Open the **Settings** node: your NetSuite REST address (`instanceUrl`, such as `https://1234567.suitetalk.api.netsuite.com`, under Setup, Company, Company Information, Company URLs; only a `suitetalk.api.netsuite.com` address is taken, since the sign-in is sent there), the client ID, the Certificate ID, `oneWorld` (`yes` if the account has subsidiaries), the accounting book (`1`) and your time zone.
9. In Ziffr make your Metrics (day, week, month, quarter or year) and give each its **figure text** on the Feed (the optional **Figure** next to the Metric), such as `revenue` or `cash-in-bank`. For one subsidiary add `:subsidiary=` and its internal id. The guide lists the figures.
10. Choose the credential `NetSuite certificate key` in **Sign the claims**.
11. In n8n open a step that talks to Ziffr and press **Connect to Header Auth** (if it shows **Select Credential**, open that and choose **Create new credential**). Name the login `Ziffr Feed Key: your Feed`, put `Authorization` in its **Name** and `Bearer ` followed by your Feed Key in its **Value**; n8n puts it on the other steps that talk to Ziffr. The note **Start here** in the downloaded file says the same. Keep the key in the login, never in the workflow, so that you can share the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the login, choose **Specific Domains** and enter your Ziffr's host name only.
12. Press **Execute workflow** once (it files the last period that has ended and is still empty), compare every figure with your NetSuite report for the same period, and activate the workflow (newer n8n: **Publish**).
13. In Ziffr press **Check my setup** under your Feed, or open https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id. It lists every Metric as ready, and says what to open and change for one that is not (for example to add the Feed under **Who submits**).

On the first run, watch for:

- In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`.
- The run ends green and **Send to Ziffr** shows one result for each figure.
- Compare revenue and expenses with the Income Statement, and the balances with the Balance Sheet, for the same period and subsidiary.
- An error from **Get access token** means the client ID, the Certificate ID, the key or the mapping does not fit, or the certificate has ended. An error from **Read totals** usually means a missing permission. An answer 401 or 403 from Ziffr means the Feed Key is wrong, ended or revoked.

<!-- steps:end -->

## The role

| Needed | Why |
|---|---|
| A user and a role used for nothing else | Their rights are all the workflow can do, and you can remove them alone. |
| **Log in using OAuth 2.0 Access Tokens**, **REST Web Services** | Signing in and calling the REST interface. |
| **SuiteAnalytics Workbook** | Running SuiteQL. |
| **View** (never Create or Edit) on Accounts, Subsidiaries, Customers, the financial reports, Invoices and Sales Orders, and the other transaction types that post to your books | SuiteQL answers only with what the role may see. The exact list is not confirmed: if a figure is missing or too low, this is the first place to look. |
| All subsidiaries you report on | A role limited to some gives totals that are too low, and no error. |

## Sign-in, and what expires when

The workflow signs in with **OAuth 2.0 client credentials** (machine to machine): for each run it signs a request with your certificate's private key and gets an access token. Nobody signs in, and there is no refresh token that could run out. The private key stays in the n8n credential; the workflow file holds only the client ID and Certificate ID, which are not secrets.

| What | How long it lasts | What you do |
|---|---|---|
| Certificate and its mapping | Until the end date you gave it, at most **2 years** | **Put the date in your calendar.** Before it: make a new certificate, make a new mapping (same user, role, integration), then put the new Certificate ID in **Settings** and the new key in the credential. After it, every run fails at **Get access token**. |
| Access token | 60 minutes | Nothing: each run gets one. |
| Signed request | 5 minutes | Nothing. |
| Mapping, integration, user, role | Until revoked or switched off | A **sandbox refresh** does not copy the integration setup: set it up again there. |

Token-based authentication (TBA) is not used: n8n's OAuth1 credential cannot hold what NetSuite needs, and Oracle allows no new TBA integrations for REST from release 2027.1.

n8n saves what each node hands on in its execution history, so whoever may open the workflow's executions can read the signed request (5 minutes of use) and the access token (60 minutes, read only, as the role above). To keep it from being saved, open the workflow's settings and set **Save successful production executions** and **Save failed production executions** to **Do not save**, **Save manual executions** to **No** and **Save execution progress** to **No**. All four matter: a failed or a manual run holds the token too. The run report and the error of a failed run are then not kept either.

## The figures

Each Metric says which figure it is, on its Feed line in Ziffr (the field **Figure**).

| Figure | What NetSuite adds up |
|---|---|
| `revenue` | Posted amounts on **Income** accounts for transactions dated in the period (credits minus debits). Other income is not included. |
| `expenses` | Posted amounts on **Cost of Goods Sold**, **Expense** and **Other Expense** accounts in the period (debits minus credits). |
| `sales-orders` | Sales orders dated in the period, without cancelled ones (status `C` or `SalesOrd:C`). Orders waiting for approval and closed orders are counted. |
| `sales-orders-value` | Their total as on the order (with tax and shipping), in the subsidiary's currency. |
| `receivables-open` | Balance of the **Accounts Receivable** accounts at the end of the period, unapplied credits and payments taken off. |
| `receivables-overdue` | What is still unpaid today on invoices that were due before the period's last day ended. |
| `payables-open` | Balance of the **Accounts Payable** accounts at the end of the period. |
| `cash-in-bank` | Balance of the **Bank** accounts at the end of the period. |
| `new-customers` | Customers whose first sale (**firstsaledate**) lies in the period. |

**One subsidiary:** add `:subsidiary=<internal id>`, such as `revenue:subsidiary=3` (the id is in the list under Setup, Company, Subsidiaries). A figure that is not listed, or an id that is not digits, is skipped with its reason and never reaches a query. A Metric without a figure is not filled.

There is no profit or ratio: send `revenue` and `expenses` and make the difference in Ziffr as a calculated Metric.

**Currencies.** Posted amounts are in each subsidiary's own base currency, at the rate of the transaction. A money figure without a subsidiary is sent only if all subsidiaries in it use the same base currency; otherwise nothing is sent and the run says so. "All" means in any period, not only the one being filled.

With `oneWorld` set to `no`, no currency is looked at, so the workflow first checks that the account has no second subsidiary (it counts the subsidiaries, and the subsidiaries on the lines of transactions; an account that says it has no such record or field counts as one company). If that is not shown, no money figure is sent and the run says so: set `oneWorld` to `yes`. Not confirmed on an account without OneWorld.

It is a plain sum, not a consolidation: intercompany amounts are not eliminated (unless booked in an elimination subsidiary with the same currency) and nothing is revalued. Set the Metric's unit to that currency.

**Dates.** The transaction date counts, not the posting period. An entry dated back into a period after Ziffr filled it does not change the value there.

**Overdue receivables read late.** NetSuite says what is unpaid now, not what was unpaid then. A run within two days after the period ended files it as it stands; a later run does too, with a note that it is approximate (a Feed made with **New Feed** saves no Value Notes: only the run's output says so). The other balances are worked out from the ledger and can be read for any ended period.

**Zero.** A 0 is sent only when the login sees such records at other times. If it sees none at all (a missing permission, a wrong id or accounting book), nothing is sent and the run says so.

## How NetSuite is read

| What | How |
|---|---|
| Sign-in | `POST /services/rest/auth/oauth2/v1/token` with a PS256-signed JWT, scope `rest_webservices`. |
| Figures | `POST /services/rest/query/v1/suiteql`, one `SELECT` with `SUM` or `COUNT` for each different question, and one more without dates for each. |
| Subsidiaries | Two counts before the figures (`Subsidiary`, and the subsidiaries on `TransactionLine`), which only matter with `oneWorld` set to `no`. |
| Ledger | `TransactionAccountingLine` (posting lines of one accounting book), joined to `Transaction`, `Account` and, with subsidiaries, `TransactionLine` and `Subsidiary`. |

| File | Direction | What it does |
|---|---|---|
| [`netsuite-feed.json`](netsuite-feed.json) | NetSuite to Ziffr | Asks Ziffr which periods are empty, picks the figure of each Metric, signs in, asks NetSuite for the sums and counts and sends the values. |

## Limits

- Not yet tried against a real account.
- Only the address `<account id>.suitetalk.api.netsuite.com`.
- With Multi-Book Accounting, one book is read: the one in **Settings**.
- The figures are those the role may see.

## Related

- [Feeds](../guides/feeds.md)
- [Automation Templates](README.md)
