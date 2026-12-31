---
"@ziffr/web": patch
---

A Snapshot no longer needs a Workflow to be taken early: it closes once all values are in, also for calculated Metrics and totals. Automatic Snapshots with more days of waiting than the period is long, such as 10 days for a weekly one, are now taken.
