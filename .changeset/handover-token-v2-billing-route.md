---
"@ziffr/web": minor
---

Developers: Ziffr Cloud can now read who holds billing for an Organisation (`GET /api/cloud/v2/organisations/{id}/billing`, and `billingOwner` on each item of the reconcile list), and the handover token has a version 2 that names the Organisation; version 1 keeps working and the app does not issue version 2 yet.
