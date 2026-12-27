---
"@ziffr/web": patch
---

Self-hosters: two fixes for `compose.yml`. With `ZIFFR_PAGE_PROCESSES` set, `docker compose up -d --wait` no longer fails with "has no healthcheck configured". And `docker compose up -d` now starts the proxy again by itself when page processes are switched on or off, or a release changes its settings, so it no longer keeps running with the old ones.
