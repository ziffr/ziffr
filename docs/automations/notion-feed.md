# Notion to Ziffr (Automation Template for a Feed)

One n8n workflow that reads a Notion database every morning and sends the numbers in it to Ziffr as the values of your Metrics. It is an [Automation Template](../../GLOSSARY.md): a file in this repository that you import into your own n8n. Ziffr never runs it, never reads your Notion and never holds your Notion login; the Feed Key it sends with lives in an n8n credential. It sends through a [Feed](../guides/feeds.md), the same way as the [Google Sheets](google-sheets-feed.md) and [Microsoft Excel](excel-feed.md) templates, and it is built on the same shared steps and tested by the same checks.

**Tried against a real n8n and Notion account:** not tried against a real account yet. Whoever tries it first, please say so in the pull request.

| File | Direction | What it does |
|---|---|---|
| [`notion-feed.json`](notion-feed.json) | Notion to Ziffr | Every day at 9 (UTC): asks Ziffr which periods are filled, reads the database, checks each row, sends the good ones to the Feed endpoint, and fails the run if Ziffr refuses a value. |

## The database

Make a Notion database (a table) with these properties. The order does not matter, other properties are ignored and never leave Notion, and capitals in a property name do not matter:

| Property | Type | What it holds |
|---|---|---|
| `metric` | Title, Text or Select | The Metric's slug, as Ziffr shows it in the Metric's address (`headcount`, `monthly-absence`): lower case letters, digits and hyphens. |
| `value` | Number (or a Formula that gives a number) | A plain number: `42`, `3.5`, `-12`. A property of another type, or an empty one, is refused. |
| `period` | Date | Optional. The first day of the period the value is for, such as `2026-10-01`. Only the day is used; a time or an end date is dropped. Left empty, the value is for the current period. Use it to fill past months. |

A row Ziffr would refuse (a name that is not a slug, a value that is not a number, a period that is not a day, the same Metric and period twice) is skipped, and the run's output says which row and why. At most 500 rows are read and sent in one run.

## Set up

1. In Ziffr, **Connectors → Coming in → Feeds**: make a Feed, and make a Feed Key for it with an end date within a year. Copy the key (shown once).
2. On each Metric the database should fill, open **Who submits** and add the Feed.
3. In Notion, make an internal integration: open [notion.so/profile/integrations](https://www.notion.so/profile/integrations), choose **New integration**, type **Internal**, and give it **Read content** access only. Copy its secret.
4. **Share the database with the integration.** This is the step people miss: an integration sees nothing until a page is shared with it, and asking for a database it cannot see fails as "not found". Open the database in Notion, choose the **...** menu at the top right, then **Connections**, and add your integration. Without this, the workflow stops with an error saying the database cannot be found.
5. Copy the database's id: it is the 32 characters in its address, between the last `/` and the `?` (open the database as a full page first).
6. In n8n, import `notion-feed.json` (**Workflows → Import from file**), or get it from Ziffr with your address already in it (**Fill from n8n** on a Metric or after **Set up from a Pack**).
7. Open the **Settings** node and fill in your Ziffr address and the database id.
8. Add the credential **Notion API** in n8n with the integration's secret and choose it in **Read the database**.
9. Add a credential of the type **Header Auth** named `Ziffr Feed Key`: name `Authorization`, value `Bearer ` followed by your key. Choose it in **What is filled** and **Send to Ziffr**. Keep the key in the credential, never in the workflow, so that you can share the workflow.
10. Press **Execute workflow** once. In Ziffr the Metrics show the values, from "Feed". Then activate the workflow: it runs every day at 9 (UTC).

## What it does with a value

- **A past period that already has a value is not sent again.** The first node asks Ziffr which periods are filled, so rerunning never overwrites or doubles what is there. A past period with no value is an **Import**, recorded without the Unusual Value check. To correct a past value, change it in Ziffr.
- **A value for the current period** is checked as any value is: an Unusual Value waits for Approval. It is sent on every run, so under a Submission Rule that adds (`add`) or keeps both (`keep_both`) a row that stays in the database is counted again each day: keep only new rows there, or use a Metric that takes the latest value.
- **Running twice records nothing twice.** The same rows send the same key, so a retried run replays Ziffr's first answer.
- **A refused value fails the run**, so n8n shows it as failed and whoever watches it looks. The other values of the run were recorded all the same.

## Limits

- **Numbers only.** Text in the `value` property is not read as a number: use a Number property, or a Formula that returns one.
- **One database.** For several, import the workflow again for each.
- **500 rows a run.** Rows after the 500th are not read.
- **Ziffr allows 10,000 values a day** per Feed unless the Installation set another limit, and one batch of at most 500 at a time.
- **The key can write values for its Feed's Metrics and nothing else.** It cannot read a value or see a person. Still, it is a secret: if it leaks, revoke it in Ziffr under **Connectors → Coming in → Feeds** and make another.
- **The database's editors decide what is sent.** Whoever can edit it can change a Metric's value. Share it as you would share the numbers.
- **Notion and n8n can change.** If the Notion node of a newer n8n asks for other settings, import the workflow again from this repository or fix the node; a template that stops working is fixed by a pull request.
