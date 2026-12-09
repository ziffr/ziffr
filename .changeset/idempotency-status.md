---
"@ziffr/web": minor
---

Developers: a program that lost its connection can ask `GET /api/v1/idempotency/{key}` whether its call is still running or done, and how many items have a result (also `client.idempotency.status(key)` in the SDK). A 409 now says `in_progress` (with `Retry-After: 5` and `items_done`) or `idempotency_conflict` (the same key with another body) instead of `conflict`.
