---
"@ziffr/web": minor
---

A dashboard's Snapshot is now either interim, taken before the period is closed, or the period's one Closing Snapshot, which lists what was missing on that day. A Workflow's Send Snapshot step can send on a set day, or on a set working day although something is missing, its link can open slides, and the Workflow page shows for each period whether it is waiting, was sent or could not be sent, and why. Steps you already have keep waiting for everything until you change them. Developers: Snapshots in the API and the assistant tools carry `interim` and `missing`, and an Access Key replaces only an interim draft its person took and nobody wrote in or was shown.
