---
"@ziffr/web": minor
---

A ready n8n workflow that fills Metrics from a Notion database: one row per value (the Metric's slug, a number, optionally the period as a date), read every morning and sent through a Feed. A Pack's `feeds` may name `notion`. Its guide, `docs/automations/notion-feed.md`, says how to share the database with the Notion integration. It can name a database's own properties, map its words to Metric slugs and move each date to the first day of its month, week, quarter or year. Tried against a real n8n and Notion account.
