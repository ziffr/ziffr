---
"@ziffr/web": minor
---

Self-hosters: `sh update.sh` updates a Docker Installation in one command. It backs up first, checks the new `compose.yml`, and goes back to the old one if Ziffr does not start on the new version; from this release on an older version also starts on a database a newer one has migrated, unless something it needs was removed. `restore.sh` now saves the current database and restores into an empty one. `docker compose pull` alone never updated Ziffr. The installer puts the script next to `compose.yml`; an existing Installation downloads it once ([Upgrading](https://github.com/ziffr/ziffr/blob/main/docker/README.md#upgrading)).
