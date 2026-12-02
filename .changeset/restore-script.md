---
"@ziffr/web": patch
---

Self-hosting: a restore script, `docker/restore.sh`, restores a backup the right way (as the database's own superuser, which a restore as `postgres` silently gets wrong), checks that sign-in data and Metrics are back and says so in plain words. The Docker guide and the self-hosting guide explain it.
