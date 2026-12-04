---
"@ziffr/web": minor
---

Installation Admins now give a code from an authenticator app before any page of the Installation panel opens, always on Ziffr's hosted service and, for a server you run yourself, when you set `ZIFFR_ADMIN_MFA=required`. Self-hosters: authenticator apps are turned on in the sign-in service; five wrong codes lock an admin for fifteen minutes, and network addresses are cleared from the Installation audit after 90 days.
