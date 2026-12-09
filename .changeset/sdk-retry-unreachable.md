---
"@ziffr/web": patch
---

Developers: the SDK now tries a GET, and a submission that carries an idempotency key, again after a network error or a 500, 502, 503 or 504, waiting 1, 2, 4 and 8 seconds (or what Retry-After says), so a push survives a restart of Ziffr.
