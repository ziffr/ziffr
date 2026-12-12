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

## What a crash looks like

Ziffr dies half way through a batch of 40 values, after taking 34.

1. `Send to Ziffr` gets no answer, or a 502 or 503. `What now` says wait, and the run waits.
2. Ziffr is back. The same batch goes out again with the same key. While the dead call's marks are fresh, Ziffr answers 409 `in_progress` with `Retry-After: 5` and `items_done`. The run waits 5 seconds and the log says how far Ziffr got.
3. After 60 seconds without progress, Ziffr takes the batch over, keeps the 34 results, records the other 6 and answers 200. `Check the answers` counts all 40. Nothing is counted twice.
4. If the run cannot finish (about 24 hours of tries), `What Ziffr recorded` asks for the key's status and `Ziffr did not take the values` fails the run with, for example, "Ziffr has 34 of 40 items recorded. Refused: ... Do not send the recorded ones again." If that lookup fails too, the error shows the plain reason without the counts.
5. If the same key comes with other numbers (409 `idempotency_conflict`), the run stops at once: "The same Idempotency-Key was used for other numbers."
