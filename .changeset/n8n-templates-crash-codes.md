---
"@ziffr/web": patch
---

The ready n8n Feed templates now tell a batch that is still running (409 `in_progress`, they wait and log how many items Ziffr has) from a key used for other numbers (409 `idempotency_conflict`, they stop at once). When a run gives up, its error says how many items Ziffr recorded and which were refused. Download the templates again to get this.
