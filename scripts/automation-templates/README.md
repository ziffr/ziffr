# Automation Templates generator

`generate.mjs` writes every n8n workflow in `docs/automations/`. The code the workflows run lives in `code/` (shared steps and the Slack ones) and `helpers/` (what differs per task system: how a task is read, created and updated); the nodes every workflow starts from are in `base-nodes.json`. Node ids come from the workflow and node names, so regenerating changes only what you changed.

```
node scripts/automation-templates/generate.mjs          # write docs/automations/*.json
node scripts/automation-templates/generate.mjs --check  # fail when a file differs
```

`packages/core/src/automation-templates.test.ts` runs the same comparison, then runs the Code nodes against the Webhook fixtures. A new system: add its helpers and an entry in `generate.mjs`, a guide in `docs/automations/`, and a spec in the test.

## Adding a Feed template (`*-feed.json`, spec 0043)

A Feed template is a source plus a part that is the same for every source, so that what goes wrong the same way for any source is fixed once. You write only the source:

1. **The read nodes** (`generate.mjs`, a function passed to `feedFlow`): the nodes that read the other system, read only, with its login in an n8n credential.
2. **One Code node, `Figures`** (`code/<source>-figures.js`): turns what was read into plain rows `{ metric, value, period?, row? }` and nothing else. Use `@@SETTINGS@@` (`code/feed-settings.js`) for the Metric slugs in the Settings node and for "the month that has just ended" (UTC), and `none` for the message when there is nothing to send.
3. **A guide** (`docs/automations/<source>-feed.md`), an entry in `FEED_TEMPLATES`, the id in `FEED_TEMPLATE_IDS` (`packages/pack/src/pack.ts`) and the workflow in `feed-template-download.ts`.

Everything else comes from `feedFlow` and is not yours to write: the schedule and its time zone (UTC), the node `What is filled` (asks Ziffr which periods already hold a value), `Shape values` (`code/feed-finish.js`: checks every row, leaves out a past period that is filled, makes the key), and the loop that sends: `Send to Ziffr` (keeps the whole answer), `What now` (`code/feed-retry.js`: done, wait or stop), `Route`, `Wait to try again` (back to `Send to Ziffr` with the same key), `Check the answers` and `Ziffr did not take the values` (`code/feed-gave-up.js`), the one node where a failed delivery ends and the one a person wires to Slack, mail or an Error Trigger. A 409 `in_progress` is waited out (`Retry-After`, else 5 seconds, with `items_done` shown); a 409 `idempotency_conflict` stops at once; when the tries run out, `What Ziffr recorded` asks `GET /api/v1/idempotency/{key}` before the error node, which then says how many items Ziffr has. The key never changes for the same figures.

`automation-templates.test.ts` runs one contract over every template in `feed-templates.json`, with one fixture each (`SOURCES`): the test fails until you add yours, and then checks that your template sends only what Ziffr accepts, never resends a filled past period, keeps one key for the same figures, has the shared node word for word, and reaches Ziffr only through its two nodes. Tests for what is particular to your source (a currency's units, a cancellation's date) go next to the Stripe and HubSpot ones.

## Periods and figures (spec 0130, `helpers/periods.js`)

A flow that fills "the last ended period" of any Metric (day, week, month, quarter, year) uses the shared helper instead of its own date code. `periodNodes` in `generate.mjs` adds `What is filled` (a paged `GET /api/v1/feed`, every page of 100) and `Pick periods` (`code/feed-pick.js`); `reportNode` adds `Run report` (`code/feed-report.js`). The helper text is the same file the tests run (`packages/core/src/automation-periods.test.ts`), so a change reaches every template and its test.

- **Which period:** the last ended period in the Settings `timeZone`, quarters and years counted from the Feed's `year_start_month`, weeks from the weekday of the Metric's `current`. Periods in `filled` are dropped; `lookback` (1 as shipped) also takes earlier empty ones.
- **Figures:** the Metric's `figure` text (`name` or `name:key=value`) is only a lookup key into the template's table `{ name: { kind: 'range' | 'snapshot', keys } }`; an unknown name or a value the table does not allow is skipped with its reason. A Metric without `figure` is looked up in the old slug settings (`fallback`).
- **Range or snapshot:** a range figure is read for the period's `from` to `to`, however late. A snapshot figure inside the closing window (`closingDays`, 2 as shipped) is read as it stands (`mode: now`); after it, it is still filed, as `mode: late` with the note "Approximate: filed N days late, read as it stood on 17 Dec". N counts the days since the period's last day.
- **The run report:** one line for each Metric filed, late or skipped, and a run that sent nothing and skipped no Metric with a reason fails.

`node scripts/automation-templates/generate.mjs` also writes `fixtures/period-test-flow.json` (a flow made only for the test, never a template). Sending the note with a value needs the Feed's batch item to accept one; today it does not, so a template keeps `note` on the row and leaves it out of the batch.

The Pipedrive template (`pipedriveForecast` in `generate.mjs`, `code/pipedrive-figures.js`, `code/pipedrive-questions.js`) follows it with two fixed paged reads instead of one read for each question: Pipedrive cannot group, so `Questions` only says from when to list won deals (two days before the earliest day a `closed` figure needs) and open deals, and `Figures` does the adding up. Its table names only the figures it reads (`closed`, `pipeline`); a figure it does not know stops the run.

The Zoho CRM template (`zohoForecast` in `generate.mjs`, `code/zoho-figures.js`, `code/crm-zoho-questions.js`) is the first on this pattern: `Pick periods`, `Questions` (one COQL query for each distinct question), one `Read totals` request for each, and `Figures`, which works out each Metric's value and ends in `runReport`.

The Attio template (`attioForecast` in `generate.mjs`, `code/attio-figures.js`, `code/attio-period.js`) is State mode and keeps its running-quarter figures: there is no Pick periods and no range or snapshot choice, each run rebuilds the quarter as it stands (so no "Approximate" note). It takes the Feed's schedule (`usesFeedSchedule`), reads every page of the Feed's Metrics and fills a Metric by its figure (`pipeline`, `closedWon:owner=<id>`, ...), the Settings slugs and the Owners table staying as the fallback that wins.

The HubSpot template (`hubspotForecast` in `generate.mjs`, `code/hubspot-forecast-figures.js`, `code/crm-hubspot-questions.js`) is on the same pattern, with `closed`, `pipeline`, `commit` and `best-case`. A search cannot be summed, so `Questions` writes one search for the won deals of all periods and one for the open deals, the two reads run page by page, and `Figures` sorts the deals into periods and owners.

## What a crash looks like

Ziffr dies half way through a batch of 40 values, after taking 34.

1. `Send to Ziffr` gets no answer, or a 502 or 503. `What now` says wait, and the run waits.
2. Ziffr is back. The same batch goes out again with the same key. While the dead call's marks are fresh, Ziffr answers 409 `in_progress` with `Retry-After: 5` and `items_done`. The run waits 5 seconds and the log says how far Ziffr got.
3. After 60 seconds without progress, Ziffr takes the batch over, keeps the 34 results, records the other 6 and answers 200. `Check the answers` counts all 40. Nothing is counted twice.
4. If the run cannot finish (about 24 hours of tries), `What Ziffr recorded` asks for the key's status and `Ziffr did not take the values` fails the run with, for example, "Ziffr has 34 of 40 items recorded. Refused: ... Do not send the recorded ones again." If that lookup fails too, the error shows the plain reason without the counts.
5. If the same key comes with other numbers (409 `idempotency_conflict`), the run stops at once: "The same Idempotency-Key was used for other numbers."

The Salesforce template (`salesforceForecast`, `code/salesforce-questions.js`, `code/salesforce-figures.js`) follows the same pattern with SOQL: figures `closed`, `pipeline`, `commit`, `bestcase` (lowercase, since the shared helper takes lowercase figure text) and `:owner=` with an 18 character User id (in lower case). Beside each figure with won deals in it stands a `-qtd` one (`withToDate`), read quarter to date. `pipeline-qtd` stands beside `pipeline` too: a job of a `-qtd` figure carries `until`, the quarter's last day, and the open deals in it are only those that close by then (in all four CRM templates with periods).
