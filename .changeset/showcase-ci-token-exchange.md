---
"@ziffr/web": minor
"@ziffr/showcase": minor
---

A GitHub Actions workflow can now update a linked Showcase without a stored key: `showcase push <name> <folder> --oidc` exchanges the job's own token for a key of 15 minutes, for that one Showcase, when it matches the Showcase's Trust. Off unless `ZIFFR_SHOWCASE_OIDC` is on.
