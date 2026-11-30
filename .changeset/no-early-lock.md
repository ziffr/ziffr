---
"@ziffr/web": minor
---

No period locks before it has ended. A value sent early is checked, approved and published as before; where the Workflow's Publish step locks, the first run after the period's end now locks it, and the owner's summary and Send Snapshot follow then. Periods already locked stay locked.
