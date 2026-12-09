---
"@ziffr/web": minor
---

A daily limit on submitted values for every way of submitting. People's values (web form, form links, replies, API keys, assistants) count against 10,000 a day per Workspace; Feeds and pastes are counted apart against 100,000 a day, so a running Feed never stops someone answering a question. Owners of an Installation can change both on the Installation settings page. An Installation whose API keys together send more than 10,000 values a day should raise the first one.
