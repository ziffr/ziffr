---
"@ziffr/web": minor
---

Self-hosters: one command sets up Ziffr operations without a click. `docker compose exec app node docker/usage-setup.mjs --admin <email>` makes the Workspace "Your Ziffr" for that Installation Admin with the operations Metrics and dashboard, filled at once and then every night. See the self-hosting guide.
It also records when a set-up of usage figures was last filled, which was not stored before.
