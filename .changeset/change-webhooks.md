---
"@ziffr/web": minor
---

Automation Templates can run when something changes in the source, not only on a schedule: each Feed template carries a switched-off webhook that asks for a password or signature. A self-install with a domain now serves webhooks and forms publicly, also ones you made earlier that ask for no login: give each a login, or switch this off with `ZIFFR_AUTOMATION_PUBLIC=none`. It also has a hooks-only port for tunnels and proxies (`ZIFFR_AUTOMATION_WEBHOOK_URL`). The stack helper shows the address of each webhook (`webhooks`, or `webhook_addresses` for assistants) and keeps the target's address and switch when it overwrites an automation.
