---
"@ziffr/web": patch
---

Self-hosters: while the app restarts, for instance during an update, the proxy now answers the API with 503, `Retry-After` and a JSON error instead of a bare 502 or 504, so a system that sends numbers knows to try again. The guide for connecting systems says what a sender should do.
