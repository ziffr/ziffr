---
"@ziffr/web": minor
---

Self-hosters: the Docker stack can now run Automation beside Ziffr, set up to work with it (it runs on n8n, under n8n's licence). The installer asks for it, or add `COMPOSE_PROFILES=automation` to your settings file. `ZIFFR_AUTOMATION_OWNER=exists` publishes the editor when Automation already has its owner account (the account itself is only ever made on the server, never through the public address), and `ZIFFR_AUTOMATION_EDITOR_URL` names another address people open it at.
