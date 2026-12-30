---
"@ziffr/web": minor
---

An assistant connection is no longer limited to ten Workspaces, so an assistant can create as many as your plan allows. Developers: creating Workspaces through the API is now rate limited to 10 an hour and 30 a day per person. Self-hosters: two new `ZIFFR_LIMIT_PROGRAM_WORKSPACES_PER_PERSON_*` settings change the numbers.
