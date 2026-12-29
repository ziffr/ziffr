---
"@ziffr/web": minor
---

Ziffr no longer asks you to sign in again before deleting, blocking, changing Installation settings, confirming a Feed your assistant proposed, downloading an export or your data, or opening the Server page: your current session is enough. On a managed server, replacing a login no longer asks for a code from the server page. Network addresses are cleared from the Installation audit after 90 days. Self-hosters: update with Docker Compose as usual; the `ZIFFR_ADMIN_MFA` setting is no longer used.
