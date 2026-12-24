---
"@ziffr/web": minor
---

Self-hosters: one command wires an automation tool on the same server to Ziffr, with no step in the app. `docker compose exec app node docker/automation-setup.mjs --admin <email> --name n8n` makes the Workspace, a Feed and its Feed Key if they are missing, can check that a value arrives (`--check`) and can make a Webhook (`--webhook-url`). See the self-hosting guide.
