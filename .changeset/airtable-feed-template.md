---
"@ziffr/web": minor
---

A ready n8n workflow that fills Metrics from an Airtable table: one row per value (the Metric's slug, a number, optionally the period as a date), read every morning and sent through a Feed. A starter kit's `feeds` may name `airtable`. An existing table is read as it is: the Settings node names the fields to read, maps the words in the Metric field to Metric slugs and snaps each date to the first day of its week, month, quarter or year. Its guide, `docs/automations/airtable-feed.md`, says how to make a read-only access token for one base. Not tried against a real account yet.
