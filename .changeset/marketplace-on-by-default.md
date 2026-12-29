---
"@ziffr/web": minor
---

Self-hosters: your server now connects to the Marketplace for Starter Kits unless you switch that off, and while it is in use sends it one message a day with a random number for this server (not linked to a License) and the Ziffr version, nothing else; nothing at all before set-up is finished, and any `ZIFFR_MARKETPLACE` value other than on, 1, true, yes or empty means off. Ziffr now ships the public keys of its Marketplace, so no key has to be set to add its Starter Kits. To stay disconnected, set `ZIFFR_MARKETPLACE=off` before you upgrade, or switch it off at set-up or in the Installation settings.
