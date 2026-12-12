---
"@ziffr/web": minor
---

Developers and self-hosters: an operator with server access can now make Showcase Partners and Showcase Keys without SQL, with `docker compose exec app node docker/showcase-admin.mjs partner create|list|suspend|restore` and `key make|list|revoke`. A new key's secret is shown once.
